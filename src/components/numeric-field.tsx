"use client";

// A controlled number field that accepts Bangla digits.
// A type="number" input silently drops Bangla digits (typing "২৫" shows nothing), so this renders
// <input type="text" inputMode="decimal" data-numeric>: the global DigitInputs listener turns Bangla digits into
// English as they are typed, and this component keeps the typed text ("25." / "0.") while the parent only sees
// a number or "".
import { useEffect, useState, type InputHTMLAttributes } from "react";
import { sanitizeNumber } from "@/lib/digits";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "defaultValue"> & {
  value: number | "" | null | undefined;
  onValueChange: (v: number | "") => void;
};

const toText = (v: Props["value"]) => (v === "" || v == null || Number.isNaN(v) ? "" : String(v));
const parse = (s: string): number | "" => {
  if (s === "" || s === "." || s === "-" || s === "-.") return "";
  const n = parseFloat(s);
  return Number.isNaN(n) ? "" : n;
};

export function NumericField({ value, onValueChange, ...rest }: Props) {
  const [text, setText] = useState(toText(value));

  // Parent changed the value (form reset, edit modal opening): follow it, unless it is what we just typed.
  useEffect(() => {
    setText((cur) => (parse(cur) === (value == null || Number.isNaN(value) ? "" : value) ? cur : toText(value)));
  }, [value]);

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      data-numeric
      value={text}
      onChange={(e) => {
        const s = sanitizeNumber(e.target.value);
        setText(s);
        onValueChange(parse(s));
      }}
    />
  );
}
