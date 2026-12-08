import stringSimilarity from 'string-similarity';
import { Prisma } from '@prisma/client';
import { prisma } from './clients';
import { logger } from './logger';
import { normalizeAnimeTitle } from './animeTitleMatch';
import { ptBrDubRelationWhere } from './animeDubbing';

/** Mais rígido que o casamento de watchlist: aqui um erro marcaria uma série inteira como dublada. */
const SERIE_ANIME_MATCH_THRESHOLD = 0.82;
const RECHECK_UNMATCHED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 300;

const ANIMATION_GENRE_NAMES = ['Animação', 'Animation'];

/** Série que o TMDB classifica como animação e que tem áudio japonês: candidata a existir como anime. */
export const animeLikeSerieWhere: Prisma.SerieWhereInput = {
  OR: [{ adult: false }, { adult: null }],
  genres: { some: { genero: { name: { in: ANIMATION_GENRE_NAMES } } } },
  languages: { some: { language: { iso: 'ja' } } },
};

export type SerieAnimeCandidate = {
  anilistId: number;
  dublagemPtBr: boolean;
  seasonYear: number | null;
  titleRomaji: string;
  titleEnglish: string | null;
  titleNative: string | null;
};

/**
 * Nota de 0 a 1 entre os títulos da série (TMDB) e os do anime (AniList), ou 0 quando o ano de
 * estreia da série e o do anime ficam a mais de 1 ano de distância. Uma série do TMDB cobre todas
 * as temporadas, então o anime certo é o da primeira temporada.
 */
export function scoreSerieAnimeMatch(
  serie: { name: string; originalName: string | null; firstAirYear: number | null },
  anime: SerieAnimeCandidate,
): number {
  if (serie.firstAirYear != null && anime.seasonYear != null && Math.abs(serie.firstAirYear - anime.seasonYear) > 1) {
    return 0;
  }
  const serieTitles = [serie.name, serie.originalName]
    .filter((title): title is string => Boolean(title))
    .map(normalizeAnimeTitle)
    .filter(Boolean);
  const animeTitles = [anime.titleRomaji, anime.titleEnglish, anime.titleNative]
    .filter((title): title is string => Boolean(title))
    .map(normalizeAnimeTitle)
    .filter(Boolean);

  let best = 0;
  for (const serieTitle of serieTitles) {
    for (const animeTitle of animeTitles) {
      best = Math.max(best, stringSimilarity.compareTwoStrings(serieTitle, animeTitle));
    }
  }
  return best;
}

export function pickBestAnimeForSerie(
  serie: { name: string; originalName: string | null; firstAirYear: number | null },
  candidates: SerieAnimeCandidate[],
): SerieAnimeCandidate | null {
  let best: SerieAnimeCandidate | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const score = scoreSerieAnimeMatch(serie, candidate);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best && bestScore >= SERIE_ANIME_MATCH_THRESHOLD ? best : null;
}

async function findAnimeCandidates(titles: (string | null)[]): Promise<SerieAnimeCandidate[]> {
  const probes = new Set<string>();
  for (const title of titles) {
    if (!title) continue;
    const token = normalizeAnimeTitle(title)
      .split(' ')
      .find((part) => part.length >= 3);
    if (token) probes.add(token);
  }
  if (probes.size === 0) return [];

  const ors: Prisma.AnimeWhereInput[] = [];
  for (const probe of probes) {
    ors.push(
      { titleRomaji: { contains: probe, mode: 'insensitive' } },
      { titleEnglish: { contains: probe, mode: 'insensitive' } },
      { titleNative: { contains: probe, mode: 'insensitive' } },
    );
  }

  return prisma.anime.findMany({
    where: { isAdult: false, OR: ors },
    take: 150,
    orderBy: { popularity: 'desc' },
    select: {
      anilistId: true,
      dublagemPtBr: true,
      seasonYear: true,
      titleRomaji: true,
      titleEnglish: true,
      titleNative: true,
    },
  });
}

export type VerifySerieDubbingResult = { checked: number; linked: number; newlyDubbed: number };

/**
 * Séries de animação japonesa herdam a dublagem PT-BR do anime correspondente no banco
 * (sem chamadas externas). Só liga a flag, nunca desliga. Quem já tem anime vinculado é
 * reavaliado a cada rodada, porque a flag do anime pode ter ligado depois; quem não achou
 * anime só é procurado de novo depois de uma semana.
 */
export async function verifySerieDubbing(batchSize = DEFAULT_BATCH_SIZE): Promise<VerifySerieDubbingResult> {
  const result: VerifySerieDubbingResult = { checked: 0, linked: 0, newlyDubbed: 0 };
  const staleBefore = new Date(Date.now() - RECHECK_UNMATCHED_AFTER_MS);

  const series = await prisma.serie.findMany({
    where: {
      AND: [
        animeLikeSerieWhere,
        {
          OR: [
            { anilistId: { not: null }, dublagemPtBr: false },
            { anilistId: null, OR: [{ dublagemVerificadaEm: null }, { dublagemVerificadaEm: { lt: staleBefore } }] },
          ],
        },
      ],
    },
    select: { id: true, name: true, originalName: true, firstAirDate: true, releaseYear: true, anilistId: true },
    orderBy: [{ dublagemVerificadaEm: { sort: 'asc', nulls: 'first' } }, { popularity: 'desc' }],
    take: batchSize,
  });

  for (const serie of series) {
    result.checked += 1;
    try {
      const firstAirYear = serie.firstAirDate?.getUTCFullYear() ?? serie.releaseYear ?? null;
      const candidates = serie.anilistId
        ? await prisma.anime.findMany({
            where: { anilistId: serie.anilistId },
            select: {
              anilistId: true,
              dublagemPtBr: true,
              seasonYear: true,
              titleRomaji: true,
              titleEnglish: true,
              titleNative: true,
            },
          })
        : await findAnimeCandidates([serie.name, serie.originalName]);

      const match = serie.anilistId
        ? candidates[0] ?? null
        : pickBestAnimeForSerie({ name: serie.name, originalName: serie.originalName, firstAirYear }, candidates);

      if (!match) {
        await prisma.serie.update({ where: { id: serie.id }, data: { dublagemVerificadaEm: new Date() } });
        continue;
      }

      const dubbed =
        match.dublagemPtBr || (await prisma.anime.count({ where: { anilistId: match.anilistId, ...ptBrDubRelationWhere } })) > 0;

      await prisma.serie.update({
        where: { id: serie.id },
        data: { anilistId: match.anilistId, dublagemVerificadaEm: new Date(), ...(dubbed ? { dublagemPtBr: true } : {}) },
      });
      if (!serie.anilistId) result.linked += 1;
      if (dubbed) {
        result.newlyDubbed += 1;
        logger.info(`🎙️ Série com dublagem PT-BR pelo anime correspondente: [${serie.id}] ${serie.name} (AniList ${match.anilistId})`);
      }
    } catch (error: any) {
      logger.warn(`Verificação de dublagem da série ${serie.id} falhou: ${error?.message ?? error}`);
    }
  }

  logger.info(
    `Dublagem de séries: ${result.checked} conferidas, ${result.linked} vinculadas a um anime, ${result.newlyDubbed} dubladas.`,
  );
  return result;
}
