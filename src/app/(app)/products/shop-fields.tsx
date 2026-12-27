"use client";

import { useState } from "react";
import { useT } from "@/components/lang";

/** Shrinks a chosen picture to at most 700px JPEG, so it is small enough to keep in the database. */
export async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 700 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

/** The public-store part of the product form. */
export function ShopFields({ isPublic, publicPrice, publicStock, image }: { isPublic?: boolean; publicPrice?: number | null; publicStock?: number | null; image?: string | null }) {
  const t = useT();
  const [picture, setPicture] = useState(""); // "" unchanged, "remove", or a new data URL
  const [error, setError] = useState<string | null>(null);
  const preview = picture === "remove" ? null : picture || image;
  return (
    <fieldset className="grid gap-4 border-t border-rule pt-4 sm:grid-cols-3">
      <legend className="mb-2 text-sm font-semibold text-ink-800">{t("অনলাইন স্টোর")}</legend>
      <input type="hidden" name="shopFields" value="1" />
      <input type="hidden" name="shopImage" value={picture} />
      <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-3">
        <input type="checkbox" name="isPublic" defaultChecked={isPublic} />
        {t("পাবলিক পেজে দেখান")}
      </label>
      <label className="text-sm">
        {t("পাবলিক রেট")}
        <input name="publicPrice" type="text" inputMode="decimal" data-numeric defaultValue={publicPrice ?? ""} className="input-num mt-1" />
        <span className="block text-xs text-slate-500">{t("অনলাইন কাস্টমার এই দাম দেখবেন")}</span>
      </label>
      <label className="text-sm">
        {t("পাবলিক স্টক / পরিমাণ")}
        <input name="publicStock" type="text" inputMode="decimal" data-numeric defaultValue={publicStock ?? 0} className="input-num mt-1" />
        <input type="hidden" name="publicStockWas" value={publicStock ?? 0} />
        <span className="block text-xs text-slate-500">{t("অনলাইনে সর্বোচ্চ কত বিক্রি হবে; ০ হলে \"স্টক শেষ\"")}</span>
      </label>
      <div className="text-sm">
        {t("পণ্যের ছবি")}
        <div className="mt-1 flex items-center gap-3">
          {preview && <img src={preview} alt="" className="h-20 w-20 rounded-lg border border-rule object-cover" />}
          <input
            type="file"
            accept="image/*"
            aria-label={t("পণ্যের ছবি")}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setError(null);
              try {
                setPicture(await shrink(file));
              } catch {
                setError("এই ফাইলটি ছবি হিসেবে খোলা যায়নি");
              }
            }}
          />
          {preview && <button type="button" className="btn-secondary btn-sm" onClick={() => setPicture("remove")}>{t("ছবি সরান")}</button>}
        </div>
        {error && <p className="text-xs text-red-600">{t(error)}</p>}
      </div>
    </fieldset>
  );
}
