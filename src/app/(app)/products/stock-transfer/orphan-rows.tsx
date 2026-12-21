"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { removeOrphanTransferRowsAction } from "@/server/actions/stock-transfer";

export interface OrphanRow {
  id: string;
  date: string;
  product: string;
  warehouse: string;
  out: boolean;
  quantity: string;
}

/** Ledger rows left behind by deleted transfers, with a confirmed clean-up (owner / super admin only). */
export function OrphanRows({ rows }: { rows: OrphanRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const remove = () => {
    if (!confirm(`মুছে ফেলা চালানের ${rows.length}টি লেজার এন্ট্রি স্থায়ীভাবে সরাবেন?\nদুই গুদামের স্টক সেই অনুযায়ী নতুন করে হিসাব হবে।`)) return;
    setError(null);
    startTransition(async () => {
      const res = await removeOrphanTransferRowsAction(rows.length);
      if (!res?.ok) setError(res?.message || "পরিষ্কার করতে ব্যর্থ হয়েছে।");
      else router.refresh();
    });
  };

  return (
    <section className="panel border-amber-300 bg-amber-50 p-4 no-print">
      <h2 className="text-sm font-bold text-amber-900">মুছে ফেলা চালানের {rows.length}টি লেজার এন্ট্রি থেকে গেছে</h2>
      <p className="mt-1 text-xs text-amber-800">এই চালানগুলো আর নেই, কিন্তু পণ্যের খতিয়ান ও গুদামের স্টকে এগুলোর হিসাব রয়ে গেছে। তালিকাটি দেখে নিয়ে পরিষ্কার করুন।</p>
      <div className="mt-2 max-h-64 overflow-auto rounded border border-amber-200 bg-white">
        <table className="table">
          <thead>
            <tr><th>তারিখ</th><th>পণ্য</th><th>গুদাম</th><th>ধরন</th><th className="num">পরিমাণ</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{r.date}</td>
                <td>{r.product}</td>
                <td>{r.warehouse}</td>
                <td>{r.out ? "হস্তান্তর (প্রেরণ)" : "হস্তান্তর (আগমন)"}</td>
                <td className="num">{r.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
      <button type="button" className="btn-danger mt-3" disabled={pending} onClick={remove}>
        {pending ? "পরিষ্কার হচ্ছে..." : "এন্ট্রিগুলো পরিষ্কার করুন"}
      </button>
    </section>
  );
}
