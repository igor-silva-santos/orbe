'use client';

import type { LucideIcon } from 'lucide-react';

export type FilterTabItem<T extends string> = {
  id: T;
  label: string;
  description?: string;
  icon?: LucideIcon;
};

type FilterTabsProps<T extends string> = {
  items: FilterTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  /** Rótulo curto à esquerda (ex.: "Situação"). Sem rótulo, as abas ocupam a linha toda. */
  label?: string;
  size?: 'md' | 'sm';
  testIdPrefix?: string;
};

export default function FilterTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  label,
  size = 'md',
  testIdPrefix,
}: FilterTabsProps<T>) {
  const sizing = size === 'md' ? 'px-3.5 py-2 text-xs sm:text-sm' : 'px-3 py-1.5 text-xs';

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={ariaLabel}>
      {label && <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>}
      {items.map((item) => {
        const active = item.id === value;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            title={item.description}
            data-testid={testIdPrefix ? `${testIdPrefix}-${item.id}` : undefined}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border font-semibold transition-colors ${sizing} ${
              active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-muted orbe-text-primary hover:bg-muted/70'
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
