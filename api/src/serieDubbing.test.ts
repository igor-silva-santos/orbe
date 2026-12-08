import test from 'node:test';
import assert from 'node:assert/strict';
import { pickBestAnimeForSerie, scoreSerieAnimeMatch, type SerieAnimeCandidate } from './serieDubbing';
import { parseSerieSituacao } from './serieSituacao';

const anime = (overrides: Partial<SerieAnimeCandidate>): SerieAnimeCandidate => ({
  anilistId: 1,
  dublagemPtBr: false,
  seasonYear: 2023,
  titleRomaji: 'Sousou no Frieren',
  titleEnglish: "Frieren: Beyond Journey's End",
  titleNative: '葬送のフリーレン',
  ...overrides,
});

const frieren = { name: 'Frieren: Além da Jornada', originalName: '葬送のフリーレン', firstAirYear: 2023 };

test('casa a série com o anime pelo título original, mesmo com nome em português', () => {
  assert.equal(pickBestAnimeForSerie(frieren, [anime({})])?.anilistId, 1);
});

test('descarta anime de outro ano de estreia', () => {
  assert.equal(pickBestAnimeForSerie(frieren, [anime({ seasonYear: 2019 })]), null);
  assert.equal(scoreSerieAnimeMatch(frieren, anime({ seasonYear: 2019 })), 0);
});

test('aceita diferença de 1 ano entre estreia do TMDB e temporada da AniList', () => {
  assert.equal(pickBestAnimeForSerie(frieren, [anime({ seasonYear: 2024 })])?.anilistId, 1);
});

test('título parecido, mas diferente, não vira vínculo', () => {
  const serie = { name: 'Fantasma', originalName: 'Ghost', firstAirYear: 2023 };
  const outro = anime({ titleRomaji: 'Ghost in the Shell', titleEnglish: null, titleNative: null });
  assert.equal(pickBestAnimeForSerie(serie, [outro]), null);
});

test('escolhe o melhor entre vários candidatos', () => {
  const certo = anime({ anilistId: 10 });
  const errado = anime({ anilistId: 11, titleRomaji: 'Frieren Parody', titleEnglish: null, titleNative: null });
  assert.equal(pickBestAnimeForSerie(frieren, [errado, certo])?.anilistId, 10);
});

test('situação das séries', () => {
  assert.deepEqual(parseSerieSituacao('andamento'), { status: 'Returning Series' });
  assert.deepEqual(parseSerieSituacao('finalizada'), { status: { in: ['Ended', 'Canceled', 'Cancelled'] } });
  assert.equal(parseSerieSituacao('todos'), null);
  assert.equal(parseSerieSituacao(undefined), null);
});
