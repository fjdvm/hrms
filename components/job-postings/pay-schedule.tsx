"use client";

import { useState } from "react";
import { PesoInput } from "@/components/ui/peso-input";
import { MAX_SALARY } from "@/lib/salary-limits";
import { Field, Section, controlClass } from "./form-parts";
import { PostingScheduleField } from "./posting-schedule-field";

type Values = { salaryFrom?: number | null; salaryTo?: number | null; workSchedule?: string | null } | undefined;

/** Salary from and to (whole pesos with thousands commas, Salary to never below Salary from) and the shift (a morning start, an afternoon end, exactly 9 hours). */
export function PaySchedule({ errors, invalid, values, salaryFrom: initialFrom }: {
  errors: Record<string, string | undefined>;
  invalid: (name: string, errorKey?: string) => Record<string, unknown>;
  values: Values;
  salaryFrom?: number | null;
}) {
  const [salaryFrom, setSalaryFrom] = useState(String(initialFrom ?? ""));
  return (
    <Section title="Pay & schedule">
      <div className="grid gap-[12px] sm:grid-cols-2">
        <Field name="salaryFrom" label="Salary from" error={errors.salaryFrom}>
          <PesoInput name="salaryFrom" placeholder="Min" controlClass={controlClass} {...invalid("salaryFrom")} limits={{ max: MAX_SALARY }} defaultValue={values?.salaryFrom} onDigits={setSalaryFrom} />
        </Field>
        <Field name="salaryTo" label="Salary to" error={errors.salaryTo}>
          <PesoInput name="salaryTo" placeholder="Max" controlClass={controlClass} {...invalid("salaryTo")} limits={{ max: MAX_SALARY, min: Number(salaryFrom) || 1, minLabel: "the Salary from" }} defaultValue={values?.salaryTo} />
        </Field>
      </div>
      <p className="text-xs text-[#71717a]">Monthly. Leave blank to hide the salary on the careers page.</p>
      <Field name="workSchedule" label="Work schedule" error={errors.workSchedule}>
        <PostingScheduleField saved={values?.workSchedule} />
      </Field>
    </Section>
  );
}
