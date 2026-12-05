"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { createPosRolesAction } from "@/server/actions/pos";

export function CreateRolesForm() {
  return (
    <ActionForm action={createPosRolesAction} className="space-y-2">
      <SubmitButton>দুটি ভূমিকা তৈরি করুন (যেগুলো নেই)</SubmitButton>
    </ActionForm>
  );
}
