import test from 'node:test';
import assert from 'node:assert/strict';
import { animeSeasonLabel, animeSeasonScopeWhere, getCurrentAnimeSeason, parseAnimeSeasonScope } from './animeSeason';

test('temporada corrente segue as estações da AniList', () => {
  assert.deepEqual(getCurrentAnimeSeason(new Date('2026-01-15T12:00:00Z')), { season: 'WINTER', year: 2026 });
  assert.deepEqual(getCurrentAnimeSeason(new Date('2026-04-10T12:00:00Z')), { season: 'SPRING', year: 2026 });
  assert.deepEqual(getCurrentAnimeSeason(new Date('2026-09-30T12:00:00Z')), { season: 'SUMMER', year: 2026 });
  assert.deepEqual(getCurrentAnimeSeason(new Date('2026-12-08T03:41:00Z')), { season: 'FALL', year: 2026 });
});

test('virada de mês usa o fuso do Brasil', () => {
  // 01/10 02:00 UTC ainda é 30/09 23:00 em Brasília: continua verão.
  assert.deepEqual(getCurrentAnimeSeason(new Date('2026-10-01T02:00:00Z')), { season: 'SUMMER', year: 2026 });
  assert.deepEqual(getCurrentAnimeSeason(new Date('2026-10-01T04:00:00Z')), { season: 'FALL', year: 2026 });
});

test('rótulo em português', () => {
  assert.equal(animeSeasonLabel({ season: 'FALL', year: 2026 }), 'Outono 2026');
});

test('parse do escopo de temporada', () => {
  assert.equal(parseAnimeSeasonScope('atual'), 'atual');
  assert.equal(parseAnimeSeasonScope('outras'), 'outras');
  assert.equal(parseAnimeSeasonScope('todos'), null);
  assert.equal(parseAnimeSeasonScope(undefined), null);
});

test('filtro "outras" inclui animes sem temporada e exclui só a atual', () => {
  const current = { season: 'FALL' as const, year: 2026 };
  assert.deepEqual(animeSeasonScopeWhere('atual', current), { season: 'FALL', seasonYear: 2026 });
  const outras = animeSeasonScopeWhere('outras', current) as { OR: unknown[] };
  assert.deepEqual(outras.OR, [
    { season: null },
    { seasonYear: null },
    { season: { not: 'FALL' } },
    { seasonYear: { not: 2026 } },
  ]);
});
