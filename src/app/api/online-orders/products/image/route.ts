import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/permissions";
import { withTenantContext } from "@/lib/tenant-isolation";
import { getContext, type AppContext } from "@/server/auth";
import { audit } from "@/server/audit";
import { UserError } from "@/server/action-utils";
import { isRestricted } from "@/server/party-scope";
import { MAX_IMAGE_BYTES, productImageData, removeProductImage, saveProductImage } from "@/server/services/online-store";

export const dynamic = "force-dynamic";

// The dashboard side of product pictures (also for products not yet on /shop). Pictures are kept in the
// database, not under public/: a deploy replaces the app folder, and the standalone server does not serve
// files added after the build.

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const productIdOf = (req: Request) => new URL(req.url).searchParams.get("productId") ?? "";

async function handle(req: Request, run: (ctx: AppContext) => Promise<Response>) {
  // the session cookie is SameSite=Lax; this also refuses a write sent from another origin of the same site
  const from = req.headers.get("sec-fetch-site");
  if (req.method !== "GET" && from && from !== "same-origin") return fail("অনুমতি নেই", 403);
  const ctx = await getContext();
  if (!ctx) return fail("আবার লগইন করুন", 401);
  if (!hasPermission(ctx.permissions, "inventory:manage") || isRestricted(ctx)) return fail("এই কাজের অনুমতি আপনার নেই", 403);
  try {
    return await withTenantContext(ctx.business.id, () => run(ctx));
  } catch (e) {
    if (e instanceof UserError) return fail(e.message, 400);
    console.error(e);
    return fail("ছবি সংরক্ষণ করা যায়নি", 500);
  }
}

const log = (ctx: AppContext, productId: string, picture: "saved" | "removed") =>
  audit({ businessId: ctx.business.id, userId: ctx.user.id, action: "UPDATE", entity: "Product", entityId: productId, details: { picture } });

export async function GET(req: Request) {
  return handle(req, async (ctx) => {
    const data = await productImageData(ctx.business.id, productIdOf(req));
    const m = data && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m) return new Response("Not found", { status: 404 });
    return new Response(Buffer.from(m[2], "base64"), { headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  });
}

/** multipart/form-data with `productId` and `file` (JPG, PNG or WEBP). */
export async function POST(req: Request) {
  return handle(req, async (ctx) => {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES + 10_000) return fail("ছবি সর্বোচ্চ ৩ MB", 413);
    const fd = await req.formData().catch(() => null);
    const file = fd?.get("file");
    const productId = String(fd?.get("productId") ?? "");
    if (!(file instanceof Blob) || !productId) return fail("ছবি বাছাই করুন", 400);
    const version = await saveProductImage(ctx.business.id, productId, Buffer.from(await file.arrayBuffer()));
    await log(ctx, productId, "saved");
    return NextResponse.json({ version });
  });
}

export async function DELETE(req: Request) {
  return handle(req, async (ctx) => {
    const productId = productIdOf(req);
    await removeProductImage(ctx.business.id, productId);
    await log(ctx, productId, "removed");
    return NextResponse.json({ ok: true });
  });
}
