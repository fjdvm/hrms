"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatPesos, pesoDigits, pesoError, type PesoLimits } from "@/lib/money-input";

/**
 * A whole-peso amount with thousands commas as it is typed. The box shows "35,000" and submits that text under `name`; the server removes the commas.
 * It reports the limit it breaks as soon as it is broken, not on save. `onDigits` lets a neighbouring field (Salary to) compare.
 */
export function PesoInput({ name, defaultValue, placeholder, limits, className, controlClass, onDigits, disabled, ...rest }: {
  name: string;
  defaultValue?: number | string | null;
  placeholder?: string;
  limits: PesoLimits;
  className?: string;
  controlClass?: string;
  disabled?: boolean;
  onDigits?: (digits: string) => void;
} & Omit<React.ComponentProps<"input">, "name" | "defaultValue" | "onChange" | "value" | "className" | "placeholder" | "disabled">) {
  const [digits, setDigits] = useState(() => pesoDigits(String(defaultValue ?? "")));
  const error = pesoError(digits, limits);
  return (
    <div className={cn("grid gap-1", className)}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-[12px] flex items-center text-sm text-[#71717a]">₱</span>
        <Input
          {...rest}
          id={rest.id ?? name}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={9}
          disabled={disabled}
          value={formatPesos(digits)}
          onChange={(event) => { const next = pesoDigits(event.target.value); setDigits(next); onDigits?.(next); }}
          placeholder={placeholder}
          aria-invalid={error ? true : rest["aria-invalid"]}
          className={cn(controlClass, "pl-[30px]", error && "border-destructive")}
        />
      </div>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
