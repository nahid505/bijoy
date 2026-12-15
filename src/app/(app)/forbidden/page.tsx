import Link from "next/link";
import { featureDef, isFeatureKey } from "@/lib/features";
import { can, requireContext } from "@/server/auth";
import { readParams, type SearchParams } from "@/server/params";

export default async function ForbiddenPage({ searchParams }: { searchParams: SearchParams }) {
  const { feature, module } = await readParams(searchParams);
  if (module === "SUPERSHOP") {
    const c = await requireContext();
    return (
      <div className="card mx-auto mt-16 max-w-lg p-10 text-center">
        <p className="text-5xl">🛒</p>
        <h1 className="mt-4 text-xl font-bold text-slate-800">&ldquo;সুপারশপ POS&rdquo; মডিউল নিষ্ক্রিয় আছে</h1>
        <p className="mt-2 text-sm text-slate-500">এই ব্যবসার জন্য &ldquo;মুদি / সুপারশপ&rdquo; ধরন চালু নেই। সংরক্ষিত POS ডেটা মুছে যায়নি — ধরনটি আবার টিক দিয়ে সেভ করলে সব ফিরে আসবে।</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link prefetch={false} href="/dashboard" className="btn-primary">ড্যাশবোর্ডে ফিরুন</Link>
          {can(c, "business:manage") && <Link prefetch={false} href="/business" className="btn-secondary">ব্যবসার ধরন পরিবর্তন</Link>}
        </div>
      </div>
    );
  }
  if (module === "RENTED_MILL") {
    const c = await requireContext();
    return (
      <div className="card mx-auto mt-16 max-w-lg p-10 text-center">
        <p className="text-5xl">🌾</p>
        <h1 className="mt-4 text-xl font-bold text-slate-800">&ldquo;ভাড়া অটো মিল ব্যবস্থাপনা&rdquo; মডিউল নিষ্ক্রিয় আছে</h1>
        <p className="mt-2 text-sm text-slate-500">এই ব্যবসার জন্য &ldquo;ভাড়া অটো মিল ব্যবস্থাপনা&rdquo; ধরন চালু নেই। সংরক্ষিত ডেটা মুছে যায়নি — ধরনটি আবার টিক দিয়ে সেভ করলে সব ফিরে আসবে।</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link prefetch={false} href="/dashboard" className="btn-primary">ড্যাশবোর্ডে ফিরুন</Link>
          {can(c, "business:manage") && <Link prefetch={false} href="/business" className="btn-secondary">ব্যবসার ধরন পরিবর্তন</Link>}
        </div>
      </div>
    );
  }
  if (module === "COMPANY_DEPOT") {
    const c = await requireContext();
    return (
      <div className="card mx-auto mt-16 max-w-lg p-10 text-center">
        <p className="text-5xl">🧮</p>
        <h1 className="mt-4 text-xl font-bold text-slate-800">&ldquo;ডিপো কমিশন ও ব্যয় হিসাব&rdquo; মডিউল নিষ্ক্রিয় আছে</h1>
        <p className="mt-2 text-sm text-slate-500">এই ব্যবসার জন্য &ldquo;ডিপো কমিশন ও ব্যয় হিসাব&rdquo; ধরন চালু নেই। সংরক্ষিত ডেটা মুছে যায়নি — ধরনটি আবার টিক দিয়ে সেভ করলে সব ফিরে আসবে।</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link prefetch={false} href="/dashboard" className="btn-primary">ড্যাশবোর্ডে ফিরুন</Link>
          {can(c, "business:manage") && <Link prefetch={false} href="/business" className="btn-secondary">ব্যবসার ধরন পরিবর্তন</Link>}
        </div>
      </div>
    );
  }
  const f = feature && isFeatureKey(feature) ? featureDef(feature) : null;
  const ctx = f ? await requireContext() : null;
  return (
    <div className="card mx-auto mt-16 max-w-lg p-10 text-center">
      <p className="text-5xl">{f ? f.icon : "🔒"}</p>
      {!f && <p className="mt-3 font-mono text-sm font-bold tracking-wide text-credit" id="forbidden-code">403 — Forbidden</p>}
      <h1 className="mt-4 text-xl font-bold text-slate-800">{f ? `"${f.nameBn}" ফিচারটি বন্ধ আছে` : "প্রবেশাধিকার নেই"}</h1>
      <p className="mt-2 text-sm text-slate-500">
        {f
          ? "এই ফিচারটি আপনার বর্তমান প্ল্যানে নেই। সংরক্ষিত তথ্য মুছে যায়নি — প্ল্যান আপগ্রেড করলে আবার দেখা যাবে।"
          : "এই পৃষ্ঠা দেখার অনুমতি আপনার রোলে নেই। প্রয়োজনে অ্যাডমিনের সাথে যোগাযোগ করুন।"}
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <Link prefetch={false} href="/dashboard" className="btn-primary">ড্যাশবোর্ডে ফিরুন</Link>
        {f && ctx && can(ctx, "billing:view") && <Link prefetch={false} href="/billing" className="btn-secondary">প্ল্যান ও সাবস্ক্রিপশন</Link>}
      </div>
    </div>
  );
}
