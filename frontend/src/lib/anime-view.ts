/**
 * Entra na query da listagem para a CDN não reaproveitar um JSON antigo.
 * Suba quando o selo de dublagem (ou outro campo do card) mudar de significado.
 */
export const ANIME_CATALOG_CACHE_REV = '6';

export type AnimeViewMode = 'todos' | 'simulcast' | 'simulcast_dublado' | 'dublados_outras';

export type AnimeViewParams = {
  temporada?: 'atual' | 'outras';
  dublado?: 'true';
  filtro?: 'populares';
};

export const ANIME_VIEW_MODES: { id: AnimeViewMode; label: string; description: string }[] = [
  { id: 'todos', label: 'Todos', description: 'Todo o catálogo de animes' },
  { id: 'simulcast', label: 'Simulcast', description: 'Estreias da temporada atual' },
  { id: 'simulcast_dublado', label: 'Simulcast dublado', description: 'Estreias da temporada atual com dublagem em português' },
  { id: 'dublados_outras', label: 'Dublados de outras temporadas', description: 'Animes dublados que não são da temporada atual' },
];

export function animeViewParams(mode: AnimeViewMode): AnimeViewParams {
  switch (mode) {
    case 'simulcast':
      return { temporada: 'atual', filtro: 'populares' };
    case 'simulcast_dublado':
      return { temporada: 'atual', dublado: 'true', filtro: 'populares' };
    case 'dublados_outras':
      return { temporada: 'outras', dublado: 'true', filtro: 'populares' };
    default:
      return {};
  }
}

export type AnimeProgressVariant = 'andamento' | 'finalizado' | 'hiato' | 'cancelado';

export type AnimeProgress = { label: string; variant: AnimeProgressVariant };

/** Situação de exibição do anime para o selo do card: finalizado ou em andamento. */
export function resolveAnimeProgress(statusRaw: string | null | undefined): AnimeProgress | null {
  switch ((statusRaw ?? '').toUpperCase()) {
    case 'FINISHED':
      return { label: 'Finalizado', variant: 'finalizado' };
    case 'RELEASING':
      return { label: 'Em andamento', variant: 'andamento' };
    case 'HIATUS':
      return { label: 'Em hiato', variant: 'hiato' };
    case 'CANCELLED':
      return { label: 'Cancelado', variant: 'cancelado' };
    default:
      return null;
  }
}

const PROGRESS_STYLES: Record<AnimeProgressVariant, string> = {
  andamento: 'border-sky-500/70 bg-sky-600/90 text-white',
  finalizado: 'border-emerald-600 bg-emerald-600 text-white',
  hiato: 'border-amber-500/70 bg-amber-500/90 text-white',
  cancelado: 'border-rose-600 bg-rose-600 text-white',
};

export function animeProgressClassName(variant: AnimeProgressVariant): string {
  return PROGRESS_STYLES[variant];
}

export type AnimeProgressFilter = 'todos' | 'FINISHED' | 'RELEASING';

export const ANIME_PROGRESS_FILTERS: { id: AnimeProgressFilter; label: string }[] = [
  { id: 'todos', label: 'Todas' },
  { id: 'FINISHED', label: 'Finalizados' },
  { id: 'RELEASING', label: 'Em andamento' },
];

/** Nos recortes de simulcast a temporada e o ano já estão definidos (temporada atual). */
export function animeViewLocksSeason(mode: AnimeViewMode): boolean {
  return mode === 'simulcast' || mode === 'simulcast_dublado';
}

export function animeViewNeedsDub(mode: AnimeViewMode): boolean {
  return mode === 'simulcast_dublado' || mode === 'dublados_outras';
}
