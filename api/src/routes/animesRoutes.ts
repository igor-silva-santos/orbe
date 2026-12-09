import { Router } from 'express';
import { prisma } from '../clients';
import { Prisma } from '@prisma/client';
import { mapAnimeToMidia, mapAnimeToCarouselCard } from '../mappers';
import { fetchAnimeDetailsLive, fetchVoiceActorCreditsLive } from '../externalDetails';
import { animeQualityFilter, animeSeasonQualityFilter } from '../qualityFilters';
import { logger } from '../logger';
import cacheMiddleware from '../cacheMiddleware';
import adminMiddleware from '../adminMiddleware';
import { invalidateMediaCaches } from '../cacheInvalidation';
import { translateAnimeStatusLabel } from '../statusLabels';
import { detailsRateLimiter } from '../securityMiddleware';
import { mapAnimeAdminUpdate } from '../adminUpdateMappers';
import { ptBrDubWhere } from '../animeDubbing';
import { isDubVerificationRunning, kickDubVerification, resolvePtBrDubIds } from '../animeDubbingVerify';
import {
  animeSeasonLabel,
  animeSeasonScopeWhere,
  getCurrentAnimeSeason,
  parseAnimeSeasonScope,
} from '../animeSeason';
import {
  TWELVE_HOURS,
  TWENTY_FOUR_HOURS,
  DETAILS_CACHE_SECONDS,
  CAROUSEL_ITEM_LIMIT,
  parsePagination,
  parsePositiveIntId,
  animeCarouselInclude,
  getAnimeCarouselInclude,
} from './mediaRoutesHelpers';

const router = Router();

const blockedTags = ["Hentai", "Ecchi", "Yaoi", "Yuri", "Adult"];

// Rota para Animes
// Redis segue em 12h (e é invalidado no sync). A CDN em 2 min: o selo de dublagem
// mudava no banco e o edge continuava servindo "Legendado" por meio dia.
router.get('/animes', cacheMiddleware(TWELVE_HOURS, { cdnMaxAge: 120 }), async (req, res) => {
  const { filtro, genero, ano, formato, fonte, status, safeSearch, includeAdult, temporada, dublado, estacao } = req.query;
  const { page, limit, skip } = parsePagination(req.query as { page?: string; limit?: string });
  try {
    const where: Prisma.AnimeWhereInput = {};
    const showAdultContent = includeAdult === 'true';

    if (!showAdultContent) {
      where.isAdult = false;
    }

    if (genero && genero !== 'todos') {
      where.genres = {
        some: { genero: { name: genero as string } },
      };
    }
    if (formato && formato !== 'todos') {
      where.format = formato as string;
    }
    if (fonte && fonte !== 'todos') {
      where.source = fonte as string;
    }
    if (status && status !== 'todos') {
      where.status = status as string;
    }
    if (ano && ano !== 'todos') {
      where.seasonYear = parseInt(ano as string);
    }

    if (safeSearch === 'true' || !showAdultContent) {
      where.tags = {
        none: {
          tag: {
            name: {
              in: blockedTags,
            },
          },
        },
      };
    }

    const andFilters: Prisma.AnimeWhereInput[] = [];
    const seasonScope = parseAnimeSeasonScope(temporada);
    if (seasonScope) {
      andFilters.push(animeSeasonScopeWhere(seasonScope));
    }
    const seasonName = typeof estacao === 'string' ? estacao.toUpperCase() : '';
    if (['WINTER', 'SPRING', 'SUMMER', 'FALL'].includes(seasonName)) {
      andFilters.push({ season: seasonName });
    }
    if (dublado === 'true') {
      andFilters.push(ptBrDubWhere);
    }
    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    const orderBy: Prisma.AnimeOrderByWithRelationInput = filtro === 'populares' ? { popularity: 'desc' } : { titleRomaji: 'asc' };

    const [animes, total] = await Promise.all([
      prisma.anime.findMany({
        where,
        include: animeCarouselInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.anime.count({ where }),
    ]);
    const dubbedIds = await resolvePtBrDubIds(animes);
    const results = animes.map((anime) => ({
      ...mapAnimeToMidia(anime),
      dublagem_info: dubbedIds.has(anime.anilistId),
    }));
    if (dublado === 'true') {
      kickDubVerification();
      const verificando = isDubVerificationRunning();
      // Lista dublada vazia ou ainda sendo preenchida não pode ficar presa no cache (Redis nem CDN).
      if (total === 0 || verificando) res.locals.noCache = true;
      return res.json({ results, total, page, limit, verificando });
    }
    res.json({ results, total, page, limit });
  } catch (error) {
    logger.error(`Erro ao buscar animes: ${error}`);
    res.status(500).json({ error: 'Erro ao buscar animes.' });
  }
});

// Rota de Detalhes do Anime (dados ao vivo do AniList)
router.get('/animes/:id/details', detailsRateLimiter, cacheMiddleware(DETAILS_CACHE_SECONDS), async (req, res) => {
  const anilistId = parsePositiveIntId(req.params.id);
  if (!anilistId) {
    return res.status(400).json({ error: 'ID de anime inválido.' });
  }
  try {
    const anime = await fetchAnimeDetailsLive(anilistId);
    if (!anime) {
      return res.status(404).json({ error: 'Anime não encontrado.' });
    }
    res.json(anime);
  } catch (error) {
    logger.error(`Erro ao buscar detalhes do anime: ${error}`);
    res.status(500).json({ error: 'Erro ao buscar detalhes do anime.' });
  }
});

// Rota de Edição do Anime (Admin)
router.put('/animes/:id', adminMiddleware, async (req, res) => {
  const anilistId = parsePositiveIntId(req.params.id);
  if (!anilistId) {
    return res.status(400).json({ error: 'ID de anime inválido.' });
  }

  const data = mapAnimeAdminUpdate(req.body as Record<string, unknown>);
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ error: 'Nenhum campo editável fornecido.' });
  }

  try {
    const updatedAnime = await prisma.anime.update({
      where: { anilistId },
      data,
    });

    await invalidateMediaCaches('animes', String(anilistId));
    res.json(mapAnimeToMidia(updatedAnime));
  } catch (error) {
    logger.error(`Erro ao editar o anime ID ${anilistId}: ${error}`);
    res.status(500).json({ error: 'Erro ao editar o anime.' });
  }
});

// Rota para buscar opções de filtros de Animes
// Nota F-07: aqui `seasonYear` ja e o ano em si (coluna Int), nao uma data —
// diferente de filme/serie/jogo, o distinct abaixo ja retorna uma linha por ano
// (nao uma por data), entao nao ha necessidade de EXTRACT(YEAR FROM ...) via SQL raw.
router.get('/animes/filtros', cacheMiddleware(TWENTY_FOUR_HOURS), async (req, res) => {
  try {
    const genres = await prisma.animeGenero.findMany({ orderBy: { name: 'asc' } });
    const years = await prisma.anime.findMany({ where: { seasonYear: { not: null } }, distinct: ['seasonYear'], select: { seasonYear: true }, orderBy: { seasonYear: 'desc' } });
    const formats = await prisma.anime.findMany({ where: { format: { not: null } }, distinct: ['format'], select: { format: true } });
    const sources = await prisma.anime.findMany({ where: { source: { not: null } }, distinct: ['source'], select: { source: true } });
    const statuses = await prisma.anime.findMany({ where: { status: { not: null } }, distinct: ['status'], select: { status: true } });

    const currentSeason = getCurrentAnimeSeason();

    res.json({
      temporadaAtual: {
        season: currentSeason.season,
        year: currentSeason.year,
        label: animeSeasonLabel(currentSeason),
      },
      genres: genres.map(g => g.name),
      years: years.map(y => y.seasonYear).filter(Boolean),
      formats: formats.map(f => f.format).filter(Boolean),
      sources: sources.map(s => s.source).filter(Boolean),
      statuses: statuses.map(s => ({
        value: s.status!,
        label: translateAnimeStatusLabel(s.status) ?? s.status!,
      })),
    });

  } catch (error) {
    logger.error('Erro ao buscar filtros de animes:', error);
    res.status(500).json({ error: 'Erro ao buscar opções de filtros.' });
  }
});

// Rota para o próximo episódio de um anime (não cacheada)
router.get('/animes/:id/next-episode', async (req, res) => {
  const { id } = req.params;
  const anilistId = parsePositiveIntId(id);
  if (!anilistId) {
    return res.status(400).json({ error: 'ID de anime inválido.' });
  }
  try {
    const nextAiring = await prisma.airingSchedule.findFirst({
      where: {
        anime: { anilistId },
        airingAt: { gte: new Date() },
      },
      // F-13: ordenar por `episode` pega o menor numero de episodio entre os
      // futuros, nao o mais proximo no tempo — com reexibicao/episodio especial
      // fora de ordem isso mostra o episodio errado. `airingAt` e o campo certo
      // pra "proximo episodio" de fato.
      orderBy: {
        airingAt: 'asc',
      },
    });
    res.json(nextAiring);
  } catch (error) {
    logger.error(`Erro ao buscar próximo episódio para o anime ID ${id}: ${error}`);
    res.status(500).json({ error: 'Erro ao buscar informações do próximo episódio.' });
  }
});

// Rota para Animes da Semana
router.get('/animes/weekly-schedule', async (req, res) => {
  try {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 (Dom) - 6 (Sáb)
    const startDate = new Date(now);
    startDate.setDate(now.getDate() - dayOfWeek);
    startDate.setHours(0, 0, 0, 0);

    const endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + 6);
    endDate.setHours(23, 59, 59, 999);

    const schedule = await prisma.airingSchedule.findMany({
      where: {
        airingAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        anime: true,
      },
      orderBy: {
        airingAt: 'asc',
      },
    });

    const groupedByDay = schedule.reduce((acc, item) => {
      const day = item.airingAt.getDay();
      if (!acc[day]) {
        acc[day] = [];
      }
      acc[day].push(mapAnimeToMidia(item.anime));
      return acc;
    }, {} as Record<number, any[]>);

    res.json(groupedByDay);
  } catch (error) {
    logger.error(`Erro ao buscar cronograma semanal de animes: ${error}`);
    res.status(500).json({ error: 'Erro ao buscar cronograma semanal de animes.' });
  }
});

// Helper function to get date range for a season
const getSeasonDateRange = (year: number, season: string): { startDate: Date, endDate: Date } => {
  let startDate: Date;
  let endDate: Date;

  switch (season.toUpperCase()) {
    case 'WINTER':
      startDate = new Date(Date.UTC(year, 0, 1)); // Jan 1
      endDate = new Date(Date.UTC(year, 2, 31, 23, 59, 59, 999)); // Mar 31
      break;
    case 'SPRING':
      startDate = new Date(Date.UTC(year, 3, 1)); // Apr 1
      endDate = new Date(Date.UTC(year, 5, 30, 23, 59, 59, 999)); // Jun 30
      break;
    case 'SUMMER':
      startDate = new Date(Date.UTC(year, 6, 1)); // Jul 1
      endDate = new Date(Date.UTC(year, 8, 30, 23, 59, 59, 999)); // Sep 30
      break;
    case 'FALL':
      startDate = new Date(Date.UTC(year, 9, 1)); // Oct 1
      endDate = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)); // Dec 31
      break;
    default:
      // Return a range that will yield no results for invalid seasons
      startDate = new Date(0);
      endDate = new Date(0);
      break;
  }
  return { startDate, endDate };
};

// Rota para Animes por Ano (paridade com filmes/séries/jogos)
router.get('/animes/by-year', cacheMiddleware(TWELVE_HOURS), async (req, res) => {
  const { year } = req.query;
  if (!year || isNaN(parseInt(year as string))) {
    return res.status(400).json({ error: 'Ano inválido fornecido.' });
  }
  const parsedYear = parseInt(year as string);
  const startDate = new Date(parsedYear, 0, 1);
  const endDate = new Date(parsedYear, 11, 31, 23, 59, 59);

  try {
    const animes = await prisma.anime.findMany({
      where: {
        AND: [
          animeQualityFilter,
          {
            startDate: {
              gte: startDate,
              lte: endDate,
            },
          },
        ],
      },
      orderBy: { startDate: 'asc' },
      take: CAROUSEL_ITEM_LIMIT,
      include: animeCarouselInclude,
    });
    res.json(animes.map(mapAnimeToCarouselCard));
  } catch (error) {
    logger.error(`Erro ao buscar animes por ano: ${error}`);
    res.status(500).json({ error: 'Erro ao buscar animes por ano.' });
  }
});

// Rota para Animes por Temporada e Ano
router.get('/animes/by-season', cacheMiddleware(TWELVE_HOURS), async (req, res) => {
  const { year, season } = req.query;

  if (!year || !season || typeof year !== 'string' || typeof season !== 'string') {
    return res.status(400).json({ error: "Os parâmetros 'year' e 'season' são obrigatórios." });
  }

  try {
    const parsedYear = parseInt(year, 10);
    if (isNaN(parsedYear)) {
      return res.status(400).json({ error: "O parâmetro 'year' deve ser um número." });
    }

    const animes = await prisma.anime.findMany({
      where: {
        ...animeSeasonQualityFilter,
        seasonYear: parsedYear,
        season: season as 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL',
        format: { in: ['TV', 'TV_SHORT', 'MOVIE', 'ONA', 'SPECIAL'] },
      },
      orderBy: { startDate: 'asc' },
      take: CAROUSEL_ITEM_LIMIT,
      include: getAnimeCarouselInclude(new Date()),
    });

    res.status(200).json(animes.map(mapAnimeToCarouselCard));
  } catch (error) {
    logger.error(`Erro ao buscar animes por temporada: ${error}`);
    res.status(500).json({ error: 'Erro ao buscar animes por temporada.' });
  }
});

router.get('/dubladores/:id/creditos', cacheMiddleware(TWELVE_HOURS), async (req, res) => {
  const anilistId = parsePositiveIntId(req.params.id);
  if (!anilistId) {
    return res.status(400).json({ error: 'ID de dublador inválido.' });
  }

  try {
    const dublador = await prisma.dublador.findUnique({
      where: { anilistId },
      include: {
        personagens_dublados: {
          include: {
            animeCharacter: {
              include: {
                character: true,
                anime: {
                  select: {
                    anilistId: true,
                    titleRomaji: true,
                    titleEnglish: true,
                    coverImage: true,
                    startDate: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!dublador) {
      const live = await fetchVoiceActorCreditsLive(anilistId);
      if (!live) {
        return res.status(404).json({ error: 'Dublador não encontrado.' });
      }
      return res.status(200).json(live);
    }

    const seenAnime = new Set<string>();
    const animeCredits = dublador.personagens_dublados
      .map((credit) => {
        const anime = credit.animeCharacter.anime;
        const character = credit.animeCharacter.character;
        return {
          id: anime.anilistId,
          mediaType: 'anime' as const,
          title: anime.titleEnglish || anime.titleRomaji,
          character: character.name || null,
          posterPath: anime.coverImage || null,
          releaseDate: anime.startDate ? anime.startDate.toISOString().slice(0, 10) : null,
        };
      })
      .filter((credit) => {
        const key = `${credit.id}-${credit.character ?? ''}`;
        if (seenAnime.has(key)) return false;
        seenAnime.add(key);
        return true;
      });

    const pessoas = await prisma.pessoa.findMany({
      where: { name: { equals: dublador.name, mode: 'insensitive' } },
      include: {
        filmeCast: {
          include: {
            filme: { select: { tmdbId: true, title: true, posterPath: true, releaseDate: true } },
          },
          take: 40,
        },
        serieCast: {
          include: {
            serie: { select: { tmdbId: true, name: true, posterPath: true, firstAirDate: true } },
          },
          take: 40,
        },
      },
      take: 5,
    });

    const seenOther = new Set<string>();
    const otherCredits = (pessoas.length === 1 ? pessoas : []).flatMap((pessoa) => [
      ...pessoa.filmeCast.map((credit) => ({
        id: credit.filme.tmdbId,
        mediaType: 'filme' as const,
        title: credit.filme.title,
        character: credit.character || null,
        posterPath: credit.filme.posterPath || null,
        releaseDate: credit.filme.releaseDate ? credit.filme.releaseDate.toISOString().slice(0, 10) : null,
      })),
      ...pessoa.serieCast.map((credit) => ({
        id: credit.serie.tmdbId,
        mediaType: 'serie' as const,
        title: credit.serie.name,
        character: credit.character || null,
        posterPath: credit.serie.posterPath || null,
        releaseDate: credit.serie.firstAirDate ? credit.serie.firstAirDate.toISOString().slice(0, 10) : null,
      })),
    ]).filter((credit) => {
      const key = `${credit.mediaType}-${credit.id}`;
      if (seenOther.has(key)) return false;
      seenOther.add(key);
      return true;
    });

    const filmography = [...animeCredits, ...otherCredits].sort((a, b) => {
      const dateA = a.releaseDate ? new Date(a.releaseDate).getTime() : 0;
      const dateB = b.releaseDate ? new Date(b.releaseDate).getTime() : 0;
      return dateB - dateA;
    });

    res.json({
      id: dublador.anilistId,
      name: dublador.name,
      language: dublador.language,
      profilePath: dublador.image ?? null,
      filmography,
    });
  } catch (error) {
    logger.error(`Erro ao buscar créditos do dublador ${anilistId}: ${error}`);
    res.status(500).json({ error: 'Erro ao buscar créditos do dublador.' });
  }
});

export default router;
