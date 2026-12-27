"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { shrink } from "../products/shop-fields";
import { saveListingAction } from "@/server/actions/online-orders";
import { PUBLIC_UNITS } from "@/lib/store";

export interface Listing {
  id: string;
  name: string;
  unit: string;
  publicUnit: string | null;
  isPublic: boolean;
  price: number | null;
  stock: number;
  /** the picture's version; null = no picture */
  image: number | null;
}

const IMAGE_API = "/api/online-orders/products/image";

/** Thumbnail with upload / remove; saved at once, separately from the rate and stock form. */
function Picture({ p }: { p: Listing }) {
  const router = useRouter();
  const [version, setVersion] = useState(p.image);
  const [preview, setPreview] = useState<string | null>(null); // shown while the upload is on its way
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = preview ?? (version ? `${IMAGE_API}?productId=${p.id}&v=${version}` : null);

  async function send(run: () => Promise<Response>) {
    setBusy(true);
    setError(null);
    try {
      const res = await run();
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "ছবি সংরক্ষণ করা যায়নি");
      setVersion(body.version ?? null);
      router.refresh();
    } catch (e) {
      setError(e instanceof TypeError ? "সংযোগ পাওয়া যায়নি — আবার চেষ্টা করুন" : (e as Error).message);
    } finally {
      setPreview(null);
      setBusy(false);
    }
  }

  async function upload(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("শুধু JPG, PNG বা WEBP ছবি দিন");
    if (file.size > 3 * 1024 * 1024) return setError("ছবি সর্বোচ্চ ৩ MB");
    let small: string;
    try {
      small = await shrink(file);
    } catch {
      return setError("ছবিটি পড়া যায়নি — অন্য ছবি দিন");
    }
    setPreview(small);
    const fd = new FormData();
    fd.set("productId", p.id);
    // decoded by hand: the site's security policy does not let fetch() read a data: URL
    const bytes = Uint8Array.from(atob(small.slice(small.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    fd.set("file", new Blob([bytes], { type: "image/jpeg" }), "product.jpg");
    await send(() => fetch(IMAGE_API, { method: "POST", body: fd }));
  }

  return (
    <div className="flex items-center gap-2">
      {src ? (
        <img src={src} alt={p.name} className="h-14 w-14 rounded-lg border border-rule object-cover" />
      ) : (
        <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-rule bg-slate-100 text-xl" aria-hidden>📦</div>
      )}
      <div className="flex flex-col items-start gap-1">
        <label className={`btn-secondary h-7 cursor-pointer px-2 text-xs ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {busy ? "অপেক্ষা করুন…" : src ? "ছবি পরিবর্তন করুন" : "ছবি যোগ করুন"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            aria-label={`${p.name} — ছবি`}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload(file);
            }}
          />
        </label>
        {version && (
          <button type="button" className="text-xs font-semibold text-red-600 disabled:opacity-50" disabled={busy} onClick={() => send(() => fetch(`${IMAGE_API}?productId=${p.id}`, { method: "DELETE" }))}>
            মুছুন
          </button>
        )}
        {error && <p role="alert" className="max-w-[12rem] text-xs text-red-600">{error}</p>}
      </div>
    </div>
  );
}

/** A preset or any typed text; empty = the product's own unit. */
function UnitField({ p }: { p: Listing }) {
  const preset = !p.publicUnit || (PUBLIC_UNITS as readonly string[]).includes(p.publicUnit);
  const [choice, setChoice] = useState(preset ? (p.publicUnit ?? "") : "__custom");
  return (
    <>
      <label className="text-xs">
        পাবলিক একক
        <select name="publicUnitChoice" className="input mt-1 w-40" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">ডিফল্ট ({p.unit})</option>
          {PUBLIC_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          <option value="__custom">অন্যান্য (লিখুন)</option>
        </select>
      </label>
      {choice === "__custom" && (
        <label className="text-xs">
          একক লিখুন
          <input name="publicUnitCustom" type="text" maxLength={40} required placeholder="যেমন: ৫ কেজি প্যাক" defaultValue={preset ? "" : (p.publicUnit ?? "")} className="input mt-1 w-40" />
        </label>
      )}
    </>
  );
}

function Row({ p }: { p: Listing }) {
  return (
    // the key makes the inputs take the saved values after each save
    <ActionForm key={`${p.isPublic}-${p.price}-${p.stock}-${p.publicUnit}`} action={saveListingAction} className="flex flex-wrap items-end gap-3 py-2">
      <input type="hidden" name="productId" value={p.id} />
      <input type="hidden" name="publicStockWas" value={p.stock} />
      <Picture p={p} />
      <div className="min-w-[10rem] flex-1">
        <p className="text-sm font-semibold">{p.name}</p>
        <p className="text-xs text-slate-500">{p.unit}{p.isPublic && p.stock <= 0 ? <b className="text-red-600"> · স্টক শেষ</b> : null}</p>
      </div>
      <label className="flex h-10 items-center gap-1.5 text-xs">
        <input type="checkbox" name="isPublic" defaultChecked={p.isPublic} />
        পাবলিক পেজে দেখান
      </label>
      <UnitField p={p} />
      <label className="text-xs">
        পাবলিক রেট
        <input name="publicPrice" type="text" inputMode="decimal" data-numeric defaultValue={p.price ?? ""} className="input-num mt-1 w-28" />
      </label>
      <label className="text-xs">
        পাবলিক স্টক
        <input name="publicStock" type="text" inputMode="decimal" data-numeric defaultValue={p.stock} className="input-num mt-1 w-28" />
      </label>
      <SubmitButton>সংরক্ষণ</SubmitButton>
    </ActionForm>
  );
}

/** Online rate and quantity of the store's products, editable in place; any other product can be added. */
export function StoreListings({ products }: { products: Listing[] }) {
  const [adding, setAdding] = useState("");
  const listed = products.filter((p) => p.isPublic);
  const others = products.filter((p) => !p.isPublic);
  const picked = others.find((p) => p.id === adding);
  return (
    <section className="panel mt-4 p-4">
      <h2 className="text-sm font-semibold text-ink-800">অনলাইন স্টোরের পণ্য ({listed.length})</h2>
      <p className="mb-2 text-xs text-slate-500">রেট ও স্টক পাবলিক একক অনুযায়ী (যেমন বস্তা দিলে প্রতি বস্তার দাম, কয় বস্তা)। এগুলো শুধু পাবলিক পেজের জন্য — মূল হিসাবের দর বা গুদামের স্টক বদলায় না।</p>
      <div className="divide-y divide-rule">
        {listed.map((p) => <Row key={p.id} p={p} />)}
      </div>
      {others.length > 0 && (
        <div className="mt-3 border-t border-rule pt-3">
          <label className="text-sm">
            পণ্য যোগ করুন
            <select className="input mt-1 w-full max-w-sm" value={adding} onChange={(e) => setAdding(e.target.value)}>
              <option value="">— পণ্য বাছাই করুন —</option>
              {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {picked && <Row key={picked.id} p={{ ...picked, isPublic: true }} />}
        </div>
      )}
    </section>
  );
}
