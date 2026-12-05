"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { NumericField } from "@/components/numeric-field";
import { formatMoney } from "@/lib/format";
import { closePosShiftAction } from "@/server/actions/pos";

export function CloseShiftForm({ shiftId, expected, currency }: { shiftId: string; expected: number; currency: string }) {
  const [counted, setCounted] = useState<number | "">("");
  const diff = counted === "" ? null : Math.round((counted - expected) * 100) / 100;
  return (
    <ActionForm action={closePosShiftAction.bind(null, shiftId)} className="space-y-3">
      <Field label={`ড্রয়ারে গণনা করা নগদ (থাকার কথা ${formatMoney(expected, currency)})`} name="countedCash">
        <NumericField id="countedCash" value={counted} onValueChange={setCounted} className="input w-full text-right text-lg" />
        <input type="hidden" name="countedCash" value={counted === "" ? "" : counted} />
      </Field>
      {diff !== null && (
        <p className={`text-sm font-semibold ${diff === 0 ? "text-emerald-700" : diff > 0 ? "text-amber-700" : "text-red-600"}`}>
          {diff === 0 ? "ক্যাশ মিলেছে" : diff > 0 ? `বেশি আছে ${formatMoney(diff, currency)}` : `কম আছে ${formatMoney(-diff, currency)}`}
        </p>
      )}
      <Field label="নোট (ঐচ্ছিক)" name="note">
        <input id="note" name="note" className="input w-full" maxLength={200} />
      </Field>
      <SubmitButton className="btn-danger" disabled={counted === ""}>শিফট বন্ধ করুন</SubmitButton>
    </ActionForm>
  );
}
