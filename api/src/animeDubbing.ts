import { Prisma } from '@prisma/client';

/**
 * `languageV2` vem em texto corrido ("Portuguese", "Japanese"), não no enum.
 * Pedimos japonês e português em campos separados para gravar os dois elencos.
 *
 * A AniList tem um bug conhecido: o mesmo campo `voiceActors` com alias e
 * `language` diferente pode voltar vazio, `null`, ou a lista do outro idioma.
 * `languageV2` desfaz esse empate. Quando o alias de português não é confiável,
 * o sync confirma com uma consulta só de PORTUGUESE (sem alias).
 */
export const ANILIST_EDGE_VOICE_ACTORS_FIELDS = `
  voiceActorsJapanese: voiceActors(language: JAPANESE, sort: RELEVANCE) {
    id
    name { full }
    image { large }
    languageV2
  }
  voiceActorsPtBr: voiceActors(language: PORTUGUESE, sort: RELEVANCE) {
    id
    name { full }
    image { large }
    languageV2
  }
`;

/** Consulta sem alias — usada quando o par de aliases acima não é confiável. */
export const ANILIST_PT_BR_ONLY_VOICE_ACTORS_FIELDS = `
  voiceActors(language: PORTUGUESE, sort: RELEVANCE) {
    id
    name { full }
    image { large }
    languageV2
  }
`;

export type NormalizedVoiceActor = {
  id: number;
  name: { full?: string | null };
  image?: { large?: string | null } | null;
  language: 'JAPANESE' | 'PORTUGUESE' | string;
};

export function normalizeVoiceActorLanguage(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

export function isPortugueseVoiceActorLanguage(raw: unknown): boolean {
  return normalizeVoiceActorLanguage(raw).includes('PORTUGUESE');
}

type RawVoiceActor = {
  id?: number;
  name?: { full?: string | null } | null;
  image?: { large?: string | null } | null;
  language?: string | null;
  languageV2?: string | null;
};

/** Prefere `languageV2` (o que a AniList realmente devolve) e cai no enum antigo. */
function resolvedVoiceActorLanguage(va: RawVoiceActor, fallback: string): string {
  const fromV2 = normalizeVoiceActorLanguage(va.languageV2);
  if (fromV2) return fromV2;
  const fromLegacy = normalizeVoiceActorLanguage(va.language);
  if (fromLegacy) return fromLegacy;
  return fallback;
}

type VoiceActorEdge = {
  voiceActorsJapanese?: RawVoiceActor[] | null;
  voiceActorsPtBr?: RawVoiceActor[] | null;
  voiceActors?: RawVoiceActor[] | null;
};

/**
 * Junta os dubladores de uma edge de personagem da AniList. Aceita tanto o formato novo
 * (campos separados por idioma) quanto o antigo (`voiceActors` com `language`).
 */
export function flattenEdgeVoiceActors(edge: VoiceActorEdge | null | undefined): NormalizedVoiceActor[] {
  if (!edge) return [];
  const tag = (list: RawVoiceActor[] | null | undefined, language: string) =>
    (list ?? [])
      .filter((va): va is RawVoiceActor & { id: number } => typeof va?.id === 'number')
      .map((va) => ({
        id: va.id,
        name: { full: va.name?.full ?? null },
        image: va.image ?? null,
        language: resolvedVoiceActorLanguage(va, language),
      }));

  const legacy = (edge.voiceActors ?? [])
    .filter((va): va is RawVoiceActor & { id: number } => typeof va?.id === 'number')
    .map((va) => ({
      id: va.id,
      name: { full: va.name?.full ?? null },
      image: va.image ?? null,
      language: resolvedVoiceActorLanguage(va, ''),
    }));

  const merged = [
    ...tag(edge.voiceActorsJapanese, 'JAPANESE'),
    ...tag(edge.voiceActorsPtBr, 'PORTUGUESE'),
    ...legacy,
  ];
  const seen = new Set<string>();
  return merged.filter((va) => {
    const key = `${va.id}-${va.language}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function edgesHavePtBrDub(edges: VoiceActorEdge[] | null | undefined): boolean {
  return (edges ?? []).some((edge) =>
    flattenEdgeVoiceActors(edge).some((va) => isPortugueseVoiceActorLanguage(va.language)),
  );
}

/**
 * O alias `voiceActorsPtBr` não serve para concluir que o anime é só legendado quando:
 * - a AniList omitiu o campo (`null` em todo o elenco), ou
 * - devolveu gente, mas o `languageV2` delas não é português (o alias repetiu o japonês).
 * Lista vazia (`[]`) é resposta válida: aquele personagem não tem dublagem creditada.
 */
export function ptBrAliasUntrusted(edges: VoiceActorEdge[] | null | undefined): boolean {
  const list = edges ?? [];
  if (list.length === 0) return true;
  if (list.every((edge) => edge.voiceActorsPtBr == null)) return true;

  const aliased = list.flatMap((edge) => edge.voiceActorsPtBr ?? []);
  const languages = aliased
    .map((va) => normalizeVoiceActorLanguage(va.languageV2))
    .filter((language) => language.length > 0);
  return aliased.length > 0 && languages.length > 0 && !languages.some((language) => language.includes('PORTUGUESE'));
}

/**
 * Segunda verificação, independente da coluna `dublagemPtBr`: olha os dubladores já
 * gravados nos personagens do anime. Cobre anime sincronizado antes da coluna existir
 * (ou com a coluna desatualizada).
 */
export const ptBrDubRelationWhere: Prisma.AnimeWhereInput = {
  characters: {
    some: {
      voiceActors: {
        some: {
          dublador: { language: { contains: 'PORTUGUESE', mode: 'insensitive' } },
        },
      },
    },
  },
};

/** Anime dublado em PT-BR: coluna pré-calculada OU a verificação pelos dubladores gravados. */
export const ptBrDubWhere: Prisma.AnimeWhereInput = {
  OR: [{ dublagemPtBr: true }, ptBrDubRelationWhere],
};
