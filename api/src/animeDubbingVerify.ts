import { Prisma } from '@prisma/client';
import { anilistApi, prisma } from './clients';
import { logger } from './logger';
import { ANILIST_PT_BR_ONLY_VOICE_ACTORS_FIELDS, edgesHavePtBrDub, ptBrDubRelationWhere } from './animeDubbing';
import { getCurrentAnimeSeason } from './animeSeason';
import { verifySerieDubbing } from './serieDubbing';
import { dubVerificationBatchSize } from './renderEgressConfig';
import { getCacheInvalidationPatterns, invalidateCacheByPatterns } from './cacheInvalidation';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const CHARACTERS_PER_PAGE = 25;
/** Quantos usuários diferentes precisam relatar dublagem pela extensão da Crunchyroll. */
const CRUNCHYROLL_MIN_USERS = 2;
/** Depois de quanto tempo um anime sem dublagem é conferido de novo na AniList. */
const RECHECK_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

const DEEP_SCAN_QUERY = `
  query ($id: Int, $page: Int, $perPage: Int) {
    Media(id: $id) {
      characters(page: $page, perPage: $perPage, sort: [ROLE, RELEVANCE]) {
        pageInfo { hasNextPage }
        edges {
          ${ANILIST_PT_BR_ONLY_VOICE_ACTORS_FIELDS}
        }
      }
    }
  }
`;

type DeepScanOptions = {
  startPage?: number;
  maxPages?: number;
  pauseMs?: number;
};

async function postAniList(variables: Record<string, unknown>, maxAttempts = 4) {
  let attempt = 0;
  for (;;) {
    try {
      return await anilistApi.post('', { query: DEEP_SCAN_QUERY, variables });
    } catch (error: any) {
      const status = error?.response?.status;
      const retryable = status === 429 || status === 403 || (status && status >= 500) || error?.code === 'ECONNRESET';
      attempt += 1;
      if (!retryable || attempt >= maxAttempts) throw error;
      const retryAfter = Number(error?.response?.headers?.['retry-after']);
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt;
      await delay(wait);
    }
  }
}

/**
 * Varre os personagens do anime na AniList (além dos 25 primeiros que o sync grava) atrás
 * de qualquer dublador PT-BR. A AniList lista os dubladores só por personagem, então um
 * anime com poucos créditos de dublagem pode não ter nenhum entre os mais relevantes.
 */
export async function scanAniListForPtBrDub(anilistId: number, options: DeepScanOptions = {}): Promise<boolean> {
  const startPage = options.startPage ?? 1;
  const maxPages = options.maxPages ?? 8;
  const pauseMs = options.pauseMs ?? 800;

  for (let page = startPage; page < startPage + maxPages; page++) {
    const response = await postAniList({ id: anilistId, page, perPage: CHARACTERS_PER_PAGE });
    const characters = response.data?.data?.Media?.characters;
    if (!characters) return false;
    if (edgesHavePtBrDub(characters.edges)) return true;
    if (!characters.pageInfo?.hasNextPage) return false;
    await delay(pauseMs);
  }
  return false;
}

/**
 * Anilist ids (da AniList) dos animes marcados como dublados por pelo menos
 * `CRUNCHYROLL_MIN_USERS` usuários pela extensão da Crunchyroll, que só marca dublagem
 * quando o catálogo traz áudio pt-BR. O mínimo de usuários evita que um único
 * relato errado marque o anime para todo mundo.
 */
export async function findAnimeIdsWithCrunchyrollDub(minUsers = CRUNCHYROLL_MIN_USERS): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ animeId: number }[]>(Prisma.sql`
    SELECT "animeId"
    FROM "WatchlistAnime"
    WHERE "hasDub" = true
      AND "isRemoved" = false
      AND "source" = 'crunchyroll_extension'
      AND "animeId" IS NOT NULL
    GROUP BY "animeId"
    HAVING COUNT(DISTINCT "userId") >= ${minUsers}
  `);
  return rows.map((row) => row.animeId);
}

/**
 * Usada na listagem: devolve os anilistIds dublados entre `rows`, somando à coluna
 * `dublagemPtBr` a verificação pelos dubladores gravados. Quem só passa na segunda
 * verificação tem a coluna corrigida na hora, para as próximas consultas já saírem certas.
 */
export async function resolvePtBrDubIds(
  rows: { anilistId: number; dublagemPtBr?: boolean | null }[],
): Promise<Set<number>> {
  const dubbed = new Set<number>();
  const unflagged: number[] = [];
  for (const row of rows) {
    if (row.dublagemPtBr) dubbed.add(row.anilistId);
    else unflagged.push(row.anilistId);
  }
  if (unflagged.length === 0) return dubbed;

  try {
    const confirmed = await prisma.anime.findMany({
      where: { anilistId: { in: unflagged }, ...ptBrDubRelationWhere },
      select: { anilistId: true },
    });
    if (confirmed.length > 0) {
      const ids = confirmed.map((row) => row.anilistId);
      ids.forEach((id) => dubbed.add(id));
      await prisma.anime.updateMany({ where: { anilistId: { in: ids } }, data: { dublagemPtBr: true } });
    }
  } catch (error) {
    logger.warn(`Segunda verificação de dublagem falhou na listagem: ${error}`);
  }
  return dubbed;
}

export type VerifyAnimeDubbingOptions = {
  /** `recent` = temporada atual + animes em exibição; `all` = todo o catálogo ainda sem dublagem. */
  scope?: 'recent' | 'all';
  /** Máximo de animes consultados na AniList (a parte lenta). */
  limit?: number;
  maxPages?: number;
};

export type VerifyAnimeDubbingResult = {
  fromRelations: number;
  fromCrunchyroll: number;
  fromAniList: number;
  scanned: number;
  scanErrors: number;
};

/**
 * Segunda verificação de dublagem PT-BR, em três camadas — só liga a coluna, nunca desliga:
 * 1. dubladores PT-BR já gravados nos personagens;
 * 2. relatos da extensão da Crunchyroll (vários usuários);
 * 3. varredura profunda dos personagens na AniList, começando por quem nunca foi conferido
 *    e repetindo a conferência dos demais só depois de duas semanas.
 */
export async function verifyAnimeDubbing(options: VerifyAnimeDubbingOptions = {}): Promise<VerifyAnimeDubbingResult> {
  const scope = options.scope ?? 'recent';
  const limit = options.limit ?? 150;
  const result: VerifyAnimeDubbingResult = {
    fromRelations: 0,
    fromCrunchyroll: 0,
    fromAniList: 0,
    scanned: 0,
    scanErrors: 0,
  };

  const relations = await prisma.anime.updateMany({
    where: { dublagemPtBr: false, ...ptBrDubRelationWhere },
    data: { dublagemPtBr: true },
  });
  result.fromRelations = relations.count;

  try {
    const crunchyrollIds = await findAnimeIdsWithCrunchyrollDub();
    if (crunchyrollIds.length > 0) {
      const crunchyroll = await prisma.anime.updateMany({
        where: { id: { in: crunchyrollIds }, dublagemPtBr: false },
        data: { dublagemPtBr: true },
      });
      result.fromCrunchyroll = crunchyroll.count;
    }
  } catch (error) {
    logger.warn(`Verificação de dublagem pela Crunchyroll falhou: ${error}`);
  }

  const current = getCurrentAnimeSeason();
  const staleBefore = new Date(Date.now() - RECHECK_AFTER_MS);
  const candidates = await prisma.anime.findMany({
    where: {
      dublagemPtBr: false,
      isAdult: false,
      AND: [
        { OR: [{ dublagemVerificadaEm: null }, { dublagemVerificadaEm: { lt: staleBefore } }] },
        scope === 'recent'
          ? { OR: [{ season: current.season, seasonYear: current.year }, { status: 'RELEASING' }] }
          : {},
      ],
    },
    select: { anilistId: true, titleRomaji: true },
    orderBy: [{ dublagemVerificadaEm: { sort: 'asc', nulls: 'first' } }, { popularity: 'desc' }],
    take: limit,
  });

  for (const candidate of candidates) {
    try {
      result.scanned += 1;
      const hasDub = await scanAniListForPtBrDub(candidate.anilistId, { maxPages: options.maxPages ?? 4 });
      await prisma.anime.update({
        where: { anilistId: candidate.anilistId },
        data: { dublagemVerificadaEm: new Date(), ...(hasDub ? { dublagemPtBr: true } : {}) },
      });
      if (hasDub) {
        result.fromAniList += 1;
        if (result.fromAniList % 10 === 0) {
          await invalidateCacheByPatterns(getCacheInvalidationPatterns('animes'));
        }
        logger.info(`🎙️ Dublagem PT-BR confirmada na varredura: [${candidate.anilistId}] ${candidate.titleRomaji}`);
      }
    } catch (error: any) {
      result.scanErrors += 1;
      logger.warn(`Varredura de dublagem falhou para o anime ${candidate.anilistId}: ${error?.message ?? error}`);
    }
    await delay(800);
  }

  logger.info(
    `Verificação de dublagem PT-BR (${scope}): +${result.fromRelations} por dubladores gravados, ` +
      `+${result.fromCrunchyroll} pela Crunchyroll, +${result.fromAniList} na varredura da AniList ` +
      `(${result.scanned} consultados, ${result.scanErrors} erros).`,
  );
  return result;
}

let verificationRunning = false;
let lastKickAt = 0;
const KICK_MIN_INTERVAL_MS = 20 * 60 * 1000;

export function isDubVerificationRunning(): boolean {
  return verificationRunning;
}

/**
 * Chamada quando alguém abre um filtro de dublagem: se a verificação não está rodando e
 * não foi disparada há pouco, começa uma rodada em segundo plano. Assim o filtro não depende
 * só do cron (o plano free dorme e o cron pode não rodar).
 */
export function kickDubVerification(): boolean {
  const now = Date.now();
  if (verificationRunning || now - lastKickAt < KICK_MIN_INTERVAL_MS) return false;
  lastKickAt = now;
  void runDubVerificationJob().catch((error) => logger.error(`Verificação de dublagem falhou: ${error}`));
  return true;
}

/**
 * Rodada completa para o agendador: temporada atual primeiro, depois um lote do catálogo.
 * Se algo novo foi marcado como dublado, limpa o cache das listas de animes.
 */
export async function runDubVerificationJob(): Promise<VerifyAnimeDubbingResult | null> {
  if (verificationRunning) {
    logger.info('Verificação de dublagem já em andamento; rodada ignorada.');
    return null;
  }
  verificationRunning = true;
  try {
    const recent = await verifyAnimeDubbing({ scope: 'recent', limit: dubVerificationBatchSize() });
    if (recent.fromRelations + recent.fromCrunchyroll + recent.fromAniList > 0) {
      await invalidateCacheByPatterns(getCacheInvalidationPatterns('animes'));
    }
    const all = await verifyAnimeDubbing({ scope: 'all', limit: dubVerificationBatchSize() });
    const total: VerifyAnimeDubbingResult = {
      fromRelations: recent.fromRelations + all.fromRelations,
      fromCrunchyroll: recent.fromCrunchyroll + all.fromCrunchyroll,
      fromAniList: recent.fromAniList + all.fromAniList,
      scanned: recent.scanned + all.scanned,
      scanErrors: recent.scanErrors + all.scanErrors,
    };
    if (total.fromRelations + total.fromCrunchyroll + total.fromAniList > 0) {
      await invalidateCacheByPatterns(getCacheInvalidationPatterns('animes'));
    }
    try {
      const series = await verifySerieDubbing();
      if (series.newlyDubbed > 0) {
        await invalidateCacheByPatterns(getCacheInvalidationPatterns('series'));
      }
    } catch (error) {
      logger.warn(`Verificação de dublagem das séries falhou: ${error}`);
    }
    return total;
  } finally {
    verificationRunning = false;
  }
}
