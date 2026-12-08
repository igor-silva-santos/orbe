import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { animeViewParams, resolveAnimeProgress } from './anime-view';

describe('animeViewParams', () => {
  it('não filtra nada em "todos"', () => {
    assert.deepEqual(animeViewParams('todos'), {});
  });

  it('simulcast = temporada atual', () => {
    assert.deepEqual(animeViewParams('simulcast'), { temporada: 'atual', filtro: 'populares' });
  });

  it('simulcast dublado = temporada atual + dublado', () => {
    assert.deepEqual(animeViewParams('simulcast_dublado'), {
      temporada: 'atual',
      dublado: 'true',
      filtro: 'populares',
    });
  });

  it('dublados de outras temporadas = fora da atual + dublado', () => {
    assert.deepEqual(animeViewParams('dublados_outras'), {
      temporada: 'outras',
      dublado: 'true',
      filtro: 'populares',
    });
  });
});

describe('resolveAnimeProgress', () => {
  it('traduz a situação de exibição', () => {
    assert.equal(resolveAnimeProgress('FINISHED')?.label, 'Finalizado');
    assert.equal(resolveAnimeProgress('releasing')?.label, 'Em andamento');
    assert.equal(resolveAnimeProgress('HIATUS')?.label, 'Em hiato');
    assert.equal(resolveAnimeProgress('CANCELLED')?.label, 'Cancelado');
  });

  it('não mostra selo para anime ainda não lançado ou sem status', () => {
    assert.equal(resolveAnimeProgress('NOT_YET_RELEASED'), null);
    assert.equal(resolveAnimeProgress(undefined), null);
  });
});

describe('recortes de temporada', () => {
  it('trava temporada e ano só nos recortes de simulcast', async () => {
    const { animeViewLocksSeason, animeViewNeedsDub } = await import('./anime-view');
    assert.equal(animeViewLocksSeason('simulcast'), true);
    assert.equal(animeViewLocksSeason('simulcast_dublado'), true);
    assert.equal(animeViewLocksSeason('dublados_outras'), false);
    assert.equal(animeViewLocksSeason('todos'), false);
    assert.equal(animeViewNeedsDub('dublados_outras'), true);
    assert.equal(animeViewNeedsDub('simulcast'), false);
  });
});
