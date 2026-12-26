import { publicImage } from "@/server/services/online-store";

export const dynamic = "force-dynamic";

/** Public: the picture of a product shown on /shop (nothing else is served). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const data = await publicImage((await params).id);
  const m = data && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), { headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
