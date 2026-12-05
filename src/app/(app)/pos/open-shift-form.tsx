"use client";

import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { NumericField } from "@/components/numeric-field";
import { openPosShiftAction } from "@/server/actions/pos";
import { useState } from "react";

export function OpenShiftForm() {
  const [cash, setCash] = useState<number | "">(0);
  return (
    <ActionForm action={openPosShiftAction} className="space-y-4">
      <Field label="শুরুর ক্যাশ (ড্রয়ারে থাকা নগদ)" name="openingCash">
        <NumericField id="openingCash" value={cash} onValueChange={setCash} className="input w-full text-right text-lg" />
        <input type="hidden" name="openingCash" value={cash === "" ? 0 : cash} />
      </Field>
      <Field label="নোট (ঐচ্ছিক)" name="note">
        <input id="note" name="note" className="input w-full" maxLength={200} />
      </Field>
      <SubmitButton className="btn-primary w-full">শিফট চালু করুন</SubmitButton>
    </ActionForm>
  );
}
