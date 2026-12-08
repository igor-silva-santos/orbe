'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';

type FilterPanelProps = {
  children: ReactNode;
  /** Quantos filtros do painel estão ativos (mostrado no botão e usado para "Limpar"). */
  activeCount: number;
  onClear: () => void;
  /** Linha com abas rápidas, mostrada acima dos campos. */
  quickFilters?: ReactNode;
};

/**
 * Casca única dos filtros das abas do site: abas rápidas no topo, campos em grade
 * uniforme e um botão de limpar. No celular os campos ficam recolhidos atrás de
 * "Filtros"; a partir de `md` aparecem sempre.
 */
export default function FilterPanel({ children, activeCount, onClear, quickFilters }: FilterPanelProps) {
  const [open, setOpen] = useState(false);

  return (
    <section className="mb-6 space-y-4 md:mb-8" aria-label="Filtros" data-testid="filter-panel">
      {quickFilters && <div className="space-y-3">{quickFilters}</div>}

      <div className="orbe-block rounded-[20px] bg-card p-3 sm:p-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            className="inline-flex items-center gap-2 text-sm font-semibold orbe-text-primary md:pointer-events-none"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filtros
            {activeCount > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold leading-none text-primary-foreground">
                {activeCount}
              </span>
            )}
            <ChevronDown className={`h-4 w-4 transition-transform md:hidden ${open ? 'rotate-180' : ''}`} />
          </button>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onClear}
              data-testid="filter-clear"
              className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted"
            >
              <X className="h-3.5 w-3.5" />
              Limpar filtros
            </button>
          )}
        </div>

        <div
          className={`mt-3 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 ${open ? 'grid' : 'hidden'} md:grid`}
        >
          {children}
        </div>
      </div>
    </section>
  );
}
