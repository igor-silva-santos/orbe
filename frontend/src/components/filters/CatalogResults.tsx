'use client';

import type { ReactNode } from 'react';
import { Filter } from 'lucide-react';

export function ResultsSummary({
  isLoading,
  total,
  singular,
  plural,
}: {
  isLoading: boolean;
  total: number;
  singular: string;
  plural: string;
}) {
  return (
    <p className="mb-6 text-muted-foreground" aria-live="polite" data-testid="results-summary">
      {isLoading ? 'Carregando...' : `${total} ${total === 1 ? singular : plural}`}
    </p>
  );
}

export function LoadMoreButton({
  shown,
  total,
  isLoading,
  onClick,
}: {
  shown: number;
  total: number;
  isLoading: boolean;
  onClick: () => void;
}) {
  if (shown >= total) return null;
  return (
    <div className="mt-8 flex justify-center">
      <button
        type="button"
        onClick={onClick}
        disabled={isLoading}
        data-testid="load-more"
        className="rounded-full border border-border bg-muted px-5 py-2 text-sm font-semibold orbe-text-primary hover:bg-muted/70 disabled:opacity-50"
      >
        {isLoading ? 'Carregando...' : `Carregar mais (${shown} de ${total})`}
      </button>
    </div>
  );
}

export function EmptyResults({
  title,
  children,
  onClear,
}: {
  title: string;
  children?: ReactNode;
  onClear?: () => void;
}) {
  return (
    <div className="py-12 text-center" data-testid="empty-results">
      <div className="mb-4">
        <Filter className="mx-auto h-12 w-12 text-muted-foreground" />
      </div>
      <h3 className="mb-2 text-lg font-semibold orbe-text-primary">{title}</h3>
      <p className="text-muted-foreground">{children ?? 'Tente ajustar os filtros para encontrar mais resultados.'}</p>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          className="mt-4 rounded-full border border-border bg-muted px-4 py-1.5 text-sm font-semibold orbe-text-primary hover:bg-muted/70"
        >
          Limpar filtros
        </button>
      )}
    </div>
  );
}
