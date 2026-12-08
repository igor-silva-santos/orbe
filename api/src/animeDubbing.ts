import { Prisma } from '@prisma/client';

/**
 * A AniList só devolve dubladores de um personagem quando a consulta pede o idioma
 * (`voiceActors` sem `language` volta `null`), e `languageV2` vem em texto corrido
 * ("Portuguese", "Japanese"), não no enum ("PORTUGUESE"). Por isso pedimos japonês e
 * português separados e normalizamos o idioma aqui, em um único lugar.
 *
 * Os dois campos precisam ir juntos na mesma consulta: pedido sozinho, `voiceActors`
 * também volta `null` na AniList (comportamento observado em produção da API).
 */
export const ANILIST_EDGE_VOICE_ACTORS_FIELDS = `
  voiceActorsJapanese: voiceActors(language: JAPANESE, sort: RELEVANCE) {
    id
    name { full }
    image { large }
  }
  voiceActorsPtBr: voiceActors(language: PORTUGUESE, sort: RELEVANCE) {
    id
    name { full }
    image { large }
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
};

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
        language,
      }));

  const legacy = (edge.voiceActors ?? [])
    .filter((va): va is RawVoiceActor & { id: number } => typeof va?.id === 'number')
    .map((va) => ({
      id: va.id,
      name: { full: va.name?.full ?? null },
      image: va.image ?? null,
      language: normalizeVoiceActorLanguage(va.language),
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
