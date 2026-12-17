"use client";

import type { InputHTMLAttributes } from "react";
import { caretAfter, groupMoney, rawMoney } from "@/lib/money-input";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string | number;
  /** receives the number without commas */
  onValueChange: (raw: string) => void;
};

/** A money field that shows commas while typing. It is a text field, so the mouse wheel cannot change it. */
export function MoneyInput({ value, onValueChange, onKeyDown, ...rest }: Props) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      data-numeric
      value={groupMoney(String(value ?? ""))}
      onChange={(e) => {
        const el = e.target;
        const before = rawMoney(el.value.slice(0, el.selectionStart ?? el.value.length)).length;
        const raw = rawMoney(el.value);
        const shown = groupMoney(raw);
        el.value = shown; // set here so the cursor can be put back where the user was
        const caret = caretAfter(shown, before);
        el.setSelectionRange(caret, caret);
        onValueChange(raw);
      }}
      onKeyDown={(e) => {
        // Backspace / Delete next to a comma removes the digit beyond it, not the comma
        const el = e.currentTarget;
        const at = el.selectionStart;
        if (at !== null && at === el.selectionEnd) {
          if (e.key === "Backspace" && el.value[at - 1] === ",") el.setSelectionRange(at - 1, at - 1);
          if (e.key === "Delete" && el.value[at] === ",") el.setSelectionRange(at + 1, at + 1);
        }
        onKeyDown?.(e);
      }}
    />
  );
}
