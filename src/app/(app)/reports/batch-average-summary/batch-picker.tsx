"use client";

// ব্যাচ নির্বাচন: "সব ব্যাচ" or a ticked set. The ticked voucher numbers are sent as one ?batches=a,b parameter.
import { useState } from "react";

export function BatchPicker({ batches, selected }: { batches: { no: string; date: string }[]; selected: string[] }) {
  const [all, setAll] = useState(selected.length === 0);
  const [ticked, setTicked] = useState<string[]>(selected);
  const toggle = (no: string) => setTicked((list) => (list.includes(no) ? list.filter((x) => x !== no) : [...list, no]));

  return (
    <fieldset className="w-full rounded-lg border border-slate-200 p-3">
      <legend className="px-1 text-sm font-semibold text-slate-600">ব্যাচ নির্বাচন</legend>
      <label className="flex items-center gap-2 text-base font-bold text-ink-900">
        <input type="checkbox" className="h-4 w-4" checked={all} onChange={(e) => setAll(e.target.checked)} />
        সব ব্যাচ
      </label>
      {!all && (
        <div className="mt-2 flex max-h-52 flex-wrap gap-x-5 gap-y-1.5 overflow-y-auto">
          {batches.map((b) => (
            <label key={b.no} className="flex items-center gap-2 text-base">
              <input type="checkbox" className="h-4 w-4" checked={ticked.includes(b.no)} onChange={() => toggle(b.no)} />
              <span className="font-mono font-semibold">{b.no}</span>
              <span className="text-sm text-slate-500">{b.date}</span>
            </label>
          ))}
          {batches.length === 0 && <p className="text-sm text-slate-500">এই সময়ে কোনো ব্যাচ নেই।</p>}
        </div>
      )}
      {!all && ticked.length > 0 && <input type="hidden" name="batches" value={ticked.join(",")} />}
      {!all && ticked.length === 0 && <p className="mt-2 text-sm text-amber-700">কোনো ব্যাচে টিক না দিলে সব ব্যাচ দেখাবে।</p>}
    </fieldset>
  );
}
