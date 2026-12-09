import test from 'node:test';
import assert from 'node:assert/strict';
import {
  edgesHavePtBrDub,
  flattenEdgeVoiceActors,
  isPortugueseVoiceActorLanguage,
  normalizeVoiceActorLanguage,
  ptBrAliasUntrusted,
} from './animeDubbing';

test('normaliza idioma da AniList em qualquer caixa', () => {
  assert.equal(normalizeVoiceActorLanguage('Portuguese'), 'PORTUGUESE');
  assert.ok(isPortugueseVoiceActorLanguage('Portuguese'));
  assert.ok(isPortugueseVoiceActorLanguage('PORTUGUESE'));
  assert.ok(isPortugueseVoiceActorLanguage(' portuguese (brazil) '));
  assert.ok(!isPortugueseVoiceActorLanguage('Japanese'));
  assert.ok(!isPortugueseVoiceActorLanguage(null));
});

test('detecta dublagem PT-BR nos campos separados por idioma', () => {
  const edges = [
    { voiceActorsJapanese: [{ id: 1 }], voiceActorsPtBr: null },
    { voiceActorsJapanese: [{ id: 2 }], voiceActorsPtBr: [{ id: 3, name: { full: 'Dublador' } }] },
  ];
  assert.equal(edgesHavePtBrDub(edges), true);
});

test('anime só com japonês continua legendado', () => {
  const edges = [{ voiceActorsJapanese: [{ id: 1 }], voiceActorsPtBr: [] }, { voiceActorsJapanese: null }];
  assert.equal(edgesHavePtBrDub(edges), false);
  assert.equal(edgesHavePtBrDub([]), false);
  assert.equal(edgesHavePtBrDub(undefined), false);
});

test('aceita o formato antigo com `language` no dublador (texto corrido ou enum)', () => {
  assert.equal(edgesHavePtBrDub([{ voiceActors: [{ id: 1, language: 'Portuguese' }] }]), true);
  assert.equal(edgesHavePtBrDub([{ voiceActors: [{ id: 1, language: 'PORTUGUESE' }] }]), true);
  assert.equal(edgesHavePtBrDub([{ voiceActors: [{ id: 1, language: 'Japanese' }] }]), false);
});

test('languageV2 japonês no alias de português não conta como dublagem', () => {
  const edges = [{
    voiceActorsJapanese: [{ id: 1, languageV2: 'Japanese' }],
    voiceActorsPtBr: [{ id: 1, languageV2: 'Japanese' }],
  }];
  assert.equal(edgesHavePtBrDub(edges), false);
  assert.equal(ptBrAliasUntrusted(edges), true);
});

test('languageV2 Portuguese no alias conta como dublagem e o alias é confiável', () => {
  const edges = [{
    voiceActorsJapanese: [{ id: 1, languageV2: 'Japanese' }],
    voiceActorsPtBr: [{ id: 2, languageV2: 'Portuguese' }],
  }];
  assert.equal(edgesHavePtBrDub(edges), true);
  assert.equal(ptBrAliasUntrusted(edges), false);
});

test('alias de português ausente ou só com lista vazia', () => {
  assert.equal(ptBrAliasUntrusted([{ voiceActorsJapanese: [{ id: 1 }], voiceActorsPtBr: null }]), true);
  assert.equal(ptBrAliasUntrusted([{ voiceActorsPtBr: [] }]), false);
  assert.equal(ptBrAliasUntrusted(undefined), true);
});

test('consulta sem alias usa languageV2', () => {
  assert.equal(edgesHavePtBrDub([{ voiceActors: [{ id: 9, languageV2: 'Portuguese' }] }]), true);
  assert.equal(edgesHavePtBrDub([{ voiceActors: [{ id: 9, languageV2: 'Japanese' }] }]), false);
});

test('flatten marca idioma, ignora nulos e remove duplicados', () => {
  const flat = flattenEdgeVoiceActors({
    voiceActorsJapanese: [{ id: 1, name: { full: 'A' } }, { id: 1, name: { full: 'A' } }],
    voiceActorsPtBr: [{ id: 2, name: { full: 'B' } }, {}],
  });
  assert.deepEqual(
    flat.map((va) => [va.id, va.language]),
    [
      [1, 'JAPANESE'],
      [2, 'PORTUGUESE'],
    ],
  );
});
