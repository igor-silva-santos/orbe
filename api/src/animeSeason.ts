import { Prisma } from '@prisma/client';
import { getBrazilDateParts } from './brazilTimezone';

export type AnimeSeasonName = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';

export type AnimeSeasonRef = { season: AnimeSeasonName; year: number };

const SEASON_LABELS_PT: Record<AnimeSeasonName, string> = {
  WINTER: 'Inverno',
  SPRING: 'Primavera',
  SUMMER: 'Verão',
  FALL: 'Outono',
};

/**
 * Temporada corrente do calendário de animes (a mesma divisão da AniList:
 * inverno jan–mar, primavera abr–jun, verão jul–set, outono out–dez),
 * calculada no fuso do Brasil para não virar a temporada antes da hora no servidor (UTC).
 */
export function getCurrentAnimeSeason(now: Date = new Date()): AnimeSeasonRef {
  const { year, month } = getBrazilDateParts(now);
  if (month <= 3) return { season: 'WINTER', year };
  if (month <= 6) return { season: 'SPRING', year };
  if (month <= 9) return { season: 'SUMMER', year };
  return { season: 'FALL', year };
}

export function animeSeasonLabel(ref: AnimeSeasonRef): string {
  return `${SEASON_LABELS_PT[ref.season]} ${ref.year}`;
}

export type AnimeSeasonScope = 'atual' | 'outras';

export function parseAnimeSeasonScope(raw: unknown): AnimeSeasonScope | null {
  return raw === 'atual' || raw === 'outras' ? raw : null;
}

/**
 * `atual` = simulcast (estreias da temporada em curso).
 * `outras` = todo o resto, incluindo animes sem temporada definida.
 * Os `not` do Prisma descartam linhas NULL, então os casos nulos entram explícitos.
 */
export function animeSeasonScopeWhere(
  scope: AnimeSeasonScope,
  current: AnimeSeasonRef = getCurrentAnimeSeason(),
): Prisma.AnimeWhereInput {
  if (scope === 'atual') {
    return { season: current.season, seasonYear: current.year };
  }
  return {
    OR: [
      { season: null },
      { seasonYear: null },
      { season: { not: current.season } },
      { seasonYear: { not: current.year } },
    ],
  };
}
