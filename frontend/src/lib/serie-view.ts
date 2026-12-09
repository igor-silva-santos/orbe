import type { AnimeProgress } from './anime-view';

export type SerieSituacao = 'todos' | 'finalizada' | 'andamento';

export const SERIE_SITUACAO_FILTERS: { id: SerieSituacao; label: string }[] = [
  { id: 'todos', label: 'Todas' },
  { id: 'finalizada', label: 'Finalizadas' },
  { id: 'andamento', label: 'Em andamento' },
];

export type SerieDublagem = 'todos' | 'dublado';

export const SERIE_DUBLAGEM_FILTERS: { id: SerieDublagem; label: string }[] = [
  { id: 'todos', label: 'Todas' },
  { id: 'dublado', label: 'Dubladas' },
];

/** Situação de exibição da série (status do TMDB) para o selo do card. */
export function resolveSerieProgress(status: string | null | undefined): AnimeProgress | null {
  switch (status) {
    case 'Ended':
      return { label: 'Finalizada', variant: 'finalizado' };
    case 'Returning Series':
      return { label: 'Em andamento', variant: 'andamento' };
    case 'Canceled':
    case 'Cancelled':
      return { label: 'Cancelada', variant: 'cancelado' };
    default:
      return null;
  }
}
