'use client';

import { useId } from 'react';

export type FilterOption = { value: string; label: string };

type FilterSelectProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  /** Texto da opção que remove o filtro (valor "todos"). */
  allLabel: string;
  disabled?: boolean;
  /** Explica por que o campo está travado ou o que ele faz. */
  hint?: string;
  testId?: string;
};

export const ALL_VALUE = 'todos';

export default function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
  disabled,
  hint,
  testId,
}: FilterSelectProps) {
  const id = useId();
  const active = value !== ALL_VALUE;

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-lg border bg-muted px-3 py-2 text-sm orbe-text-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
          active ? 'border-primary' : 'border-border'
        }`}
      >
        <option value={ALL_VALUE}>{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint && <p className="text-[11px] leading-tight text-muted-foreground">{hint}</p>}
    </div>
  );
}
