import type { Metadata } from "next";
import { getPublicStore, publicProducts } from "@/server/services/online-store";
import { ShopClient } from "./shop-client";
import { DEFAULT_STORE_NAME } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const store = await getPublicStore();
  // the tab shows the company, not the app's "| বিজয় লেনদেন" suffix
  return { title: { absolute: `${store?.name ?? DEFAULT_STORE_NAME} — অনলাইন স্টোর` }, description: store?.intro ?? undefined, robots: { index: true, follow: true } };
}

/** The public store: no login. */
export default async function ShopPage() {
  const store = await getPublicStore();
  if (!store) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-2xl font-bold text-ink-900">{DEFAULT_STORE_NAME}</h1>
        <p className="mt-4 font-semibold text-slate-700">অনলাইন স্টোর এখনো চালু হয়নি</p>
        <p className="mt-2 text-sm text-slate-500">কিছুদিন পরে আবার আসুন।</p>
      </main>
    );
  }
  const { businessId, ...shown } = store;
  return <ShopClient store={shown} products={await publicProducts(businessId)} />;
}
