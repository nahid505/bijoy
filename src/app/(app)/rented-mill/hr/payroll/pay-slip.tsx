import { CYCLE_LABEL, type PayCycle } from "@/lib/rented-mill-hr-calc";
import { toBn } from "@/lib/format";

export interface SlipData {
  payrollNo: string;
  name: string;
  designation: string | null;
  phone: string | null;
  cycle: string;
  from: string;
  to: string;
  paidDays: number;
  otHours: number;
  gross: number;
  advance: number;
  net: number;
  paidDate: string;
  status: string;
  notes: string | null;
}

const money = (n: number) => `৳${toBn(Math.round(n * 100) / 100)}`;

export function PaySlip({ s, millName, millAddress }: { s: SlipData; millName: string; millAddress: string }) {
  return (
    <section className="break-inside-avoid rounded-lg border border-black p-4 text-black print:mb-6 print:rounded-none">
      <div className="border-b border-black pb-2 text-center">
        <div className="text-xl font-black">{millName}</div>
        <div className="text-xs font-bold">{millAddress}</div>
        <div className="mt-1 inline-block border-y border-black px-3 py-0.5 text-sm font-bold">পে-স্লিপ / মজুরি রশিদ</div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <div>স্লিপ নং: <b>{s.payrollNo}</b></div>
        <div>পরিশোধের তারিখ: <b>{s.paidDate}</b></div>
        <div>নাম: <b>{s.name}</b></div>
        <div>পদবি: <b>{s.designation || "—"}</b></div>
        <div>পে-সাইকেল: <b>{CYCLE_LABEL[s.cycle as PayCycle] ?? s.cycle}</b></div>
        <div>সময়কাল: <b>{s.from === s.to ? s.from : `${s.from} → ${s.to}`}</b></div>
      </div>
      <table className="mt-3 w-full border-collapse text-sm">
        <tbody>
          <tr className="border border-black"><td className="p-1.5">পেইড দিন (উপস্থিত + ছুটি + ½ অর্ধদিবস)</td><td className="p-1.5 text-right">{toBn(s.paidDays)}</td></tr>
          <tr className="border border-black"><td className="p-1.5">ওভারটাইম ঘণ্টা</td><td className="p-1.5 text-right">{toBn(s.otHours)}</td></tr>
          <tr className="border border-black"><td className="p-1.5 font-bold">মোট বেতন / মজুরি</td><td className="p-1.5 text-right font-bold">{money(s.gross)}</td></tr>
          <tr className="border border-black"><td className="p-1.5">বাদ: অগ্রিম / দাদন কর্তন</td><td className="p-1.5 text-right">{money(s.advance)}</td></tr>
          <tr className="border-2 border-black bg-slate-100 print:bg-slate-200"><td className="p-1.5 text-base font-black">নিট প্রদত্ত টাকা</td><td className="p-1.5 text-right text-base font-black">{money(s.net)}</td></tr>
        </tbody>
      </table>
      {s.notes && <p className="mt-2 text-xs">মন্তব্য: {s.notes}</p>}
      {s.status === "PENDING" && <p className="mt-2 text-xs font-bold">* মালিকের অনুমোদনের অপেক্ষায়</p>}
      <div className="mt-10 grid grid-cols-3 gap-8 text-center text-xs">
        <div className="border-t border-black pt-1 font-semibold">প্রাপকের স্বাক্ষর</div>
        <div className="border-t border-black pt-1 font-semibold">হিসাবরক্ষকের স্বাক্ষর</div>
        <div className="border-t border-black pt-1 font-semibold">মালিকের স্বাক্ষর</div>
      </div>
    </section>
  );
}
