import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSerieProgress } from './serie-view';

describe('resolveSerieProgress', () => {
  it('mapeia o status do TMDB para o selo do card', () => {
    assert.deepEqual(resolveSerieProgress('Ended'), { label: 'Finalizada', variant: 'finalizado' });
    assert.deepEqual(resolveSerieProgress('Returning Series'), { label: 'Em andamento', variant: 'andamento' });
    assert.deepEqual(resolveSerieProgress('Canceled'), { label: 'Cancelada', variant: 'cancelado' });
  });

  it('não mostra selo para status sem exibição definida', () => {
    assert.equal(resolveSerieProgress('Planned'), null);
    assert.equal(resolveSerieProgress('In Production'), null);
    assert.equal(resolveSerieProgress(undefined), null);
  });
});
