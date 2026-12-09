import type { Filme, Serie, Anime, Jogo, EventoResumo } from '@/types';
import { normalizeHomeLayout, type HomeCarouselId } from './home-layout';
import type { DealsOverview, DealsGratisResponse, DealsPromocoesResponse } from '@/types/deals';
import { API_BASE } from './apiBase';
import { ANIME_CATALOG_CACHE_REV } from './anime-view';
import { clearBrowserSession } from './session';

const API_BASE_URL = API_BASE;

// Timeout padrao para chamadas via apiClient. Evita requisicao pendurada
// deixando a UI presa em "carregando" pra sempre quando a API nao responde.
// 30s cobre a imensa maioria das rotas; endpoints que legitimamente precisam
// de mais tempo (ex.: sync/detalhes ao vivo) ja documentam seus proprios
// timeouts nos arquivos correspondentes da API e devem tratar isso lá, nao aqui.
const DEFAULT_TIMEOUT_MS = 30000;
export const DETAILS_TIMEOUT_MS = 90_000;

// NOTA (duplicacao intencional do token — cookie httpOnly + localStorage):
// O login/registro grava o JWT tanto no cookie httpOnly de sessao
// (ver lib/session.ts, usado só pelo middleware pra gate de UX em /perfil,
// /minha-lista e /configuracoes) quanto aqui no localStorage, de onde o apiClient le pra
// montar o header Authorization em toda chamada à API.
// Por que a duplicacao existe: o cookie httpOnly nao pode ser lido por
// JavaScript (é o ponto dele), entao o cliente HTTP nao teria como montar o
// header Authorization a partir dele sem passar as chamadas por um proxy
// server-side. Como isso ainda nao foi implementado, o token tambem fica no
// localStorage, que É legível por JS.
// Risco real: qualquer XSS no app consegue ler o token direto do
// localStorage e se passar pelo usuário nas chamadas à API — a protecao do
// cookie httpOnly nao ajuda nesse cenário, porque o vazamento acontece por
// um caminho que nunca toca o cookie.
// Correcao completa (fora de escopo aqui — mudanca de arquitetura maior):
// fazer o proxy /api/* do Next (ver rewrites em next.config.mjs) repassar o
// cookie de sessao como header Authorization nas rotas que passam por ele,
// e parar de gravar/ler o JWT no localStorage. Isso exige decidir como
// tratar chamadas que hoje vao direto pra API_BASE_URL sem passar pelo
// proxy, entao foi deixado como decisao consciente pra quando houver
// contexto de produto pra isso, e nao um descuido.
// Função para obter o token do localStorage
const getToken = (): string | null => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('token');
  }
  return null;
};

// Função para salvar o token no localStorage
export const saveToken = (token: string): void => {
  if (typeof window !== 'undefined') {
    localStorage.setItem('token', token);
  }
};

// Função para remover o token do localStorage
export const removeToken = (): void => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    clearBrowserSession();
  }
};

// Extrai a mensagem de erro do corpo da resposta (`{ error: '...' }`), com fallback genérico
const throwHttpError = async (response: Response): Promise<never> => {
  const body = await response.json().catch(() => null);
  throw new Error(body?.error || `HTTP error! status: ${response.status}`);
};

const buildUrl = (
  endpoint: string,
  params?: Record<string, string | number | boolean | undefined | null>
): string => {
  let urlString = `${API_BASE_URL}${endpoint}`;

  if (params) {
    const searchParams = new URLSearchParams();
    Object.keys(params).forEach(key => {
      if (params[key] !== undefined && params[key] !== null) {
        searchParams.append(key, params[key]!.toString());
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      urlString += `?${queryString}`;
    }
  }

  return urlString;
};

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

// Núcleo único do cliente HTTP: monta headers, aplica timeout e trata 401
// de forma consistente pra todos os métodos (get/post/patch/put/delete).
// Os cinco métodos exportados abaixo são apenas invólucros de uma linha
// em cima dessa função — preserva assinatura pública de cada um.
const request = async (
  method: HttpMethod,
  endpoint: string,
  options?: {
    params?: Record<string, string | number | boolean | undefined | null>;
    body?: any;
    timeoutMs?: number;
  }
): Promise<any> => {
  const urlString = buildUrl(endpoint, options?.params);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const token = getToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(urlString, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(options?.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });

  if (response.status === 401) {
    const isAuthAttempt =
      urlString.includes('/auth/login') ||
      urlString.includes('/auth/register') ||
      urlString.includes('/login') ||
      urlString.includes('/register');
    if (!isAuthAttempt) {
      removeToken();
      if (typeof window !== 'undefined') {
        window.location.href = '/login?error=session_expired';
      }
      throw new Error('Sessão expirada. Por favor, faça login novamente.');
    }
  }

  if (!response.ok) {
    await throwHttpError(response);
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
};

// Cliente HTTP centralizado
export const apiClient = {
  get: async (
    endpoint: string,
    params?: Record<string, string | number | boolean | undefined | null>,
    options?: { timeoutMs?: number },
  ) => {
    return request('GET', endpoint, { params, timeoutMs: options?.timeoutMs });
  },

  post: async (endpoint: string, data: Record<string, unknown>) => {
    return request('POST', endpoint, { body: data });
  },

  patch: async (endpoint: string, data: any) => {
    return request('PATCH', endpoint, { body: data });
  },

  put: async (endpoint: string, data: any) => {
    return request('PUT', endpoint, { body: data });
  },

  delete: async (endpoint: string, data?: Record<string, unknown>) => {
    return request('DELETE', endpoint, { body: data });
  },
};

// API específica para o Orbe Nerd
export const orbeNerdApi = {
  // Filmes
  getFilmes: async (params?: { page?: number; limit?: number; filtro?: string; genero?: string; ano?: string; mes?: string; status?: string; plataforma?: string }) => {
    return apiClient.get('/filmes', params);
  },

  getFilmeDetails: async (id: number) => {
    return apiClient.get(`/filmes/${id}/details`);
  },

  getFilmeFilters: async () => {
    return apiClient.get('/filmes/filtros');
  },

  // Séries
  getSeries: async (params?: { page?: number; limit?: number; filtro?: string; genero?: string; ano?: string; mes?: string; status?: string; plataforma?: string; situacao?: string; dublado?: string }) => {
    return apiClient.get('/series', params);
  },

  getSerieDetails: async (id: number) => {
    return apiClient.get(`/series/${id}/details`);
  },

  getSerieSeasonEpisodes: async (id: number, seasonNumber: number) => {
    return apiClient.get(`/series/${id}/season/${seasonNumber}/episodes`);
  },

  getSerieFilters: async () => {
    return apiClient.get('/series/filtros');
  },

  // Animes
  getAnimes: async (params?: { page?: number; limit?: number; filtro?: string; genero?: string; ano?: string; formato?: string; fonte?: string; status?: string; temporada?: string; dublado?: string; estacao?: string }) => {
    return apiClient.get('/animes', { ...params, rev: ANIME_CATALOG_CACHE_REV });
  },

  getAnimeDetails: async (id: number) => {
    return apiClient.get(`/animes/${id}/details`);
  },

  getAnimeFilters: async () => {
    return apiClient.get('/animes/filtros');
  },

  getAnimeNextEpisode: async (id: number) => {
    return apiClient.get(`/animes/${id}/next-episode`);
  },

  getAnimeWeeklyPins: async () => apiClient.get('/animes/weekly-pins'),

  pinAnimeWeekly: async (anilistId: number) =>
    apiClient.put(`/animes/weekly-pins/${anilistId}`, {}),

  unpinAnimeWeekly: async (anilistId: number) =>
    apiClient.delete(`/animes/weekly-pins/${anilistId}`),

  // Jogos
  getJogos: async (params?: { page?: number; limit?: number; filtro?: string; genero?: string; plataforma?: string; modo?: string; ano?: string; mes?: string }) => {
    return apiClient.get('/jogos', params);
  },

  getJogoDetails: async (id: number) => {
    return apiClient.get(`/jogos/${id}/details`);
  },

  getDeveloperGames: async (companyId: number, page = 1, limit = 24) => {
    return apiClient.get(`/jogos/desenvolvedoras/${companyId}/jogos`, { page, limit });
  },

  getJogoFilters: async () => {
    return apiClient.get('/jogos/filtros');
  },

  // Updates (Admin)
  updateFilme: async (id: number, data: Filme) => {
    return apiClient.put(`/filmes/${id}`, data);
  },
  updateSerie: async (id: number, data: Serie) => {
    return apiClient.put(`/series/${id}`, data);
  },
  updateAnime: async (id: number, data: Anime) => {
    return apiClient.put(`/animes/${id}`, data);
  },
  updateJogo: async (id: number, data: Jogo) => {
    return apiClient.put(`/jogos/${id}`, data);
  },

  // Premiações
  getAwards: async (params?: {
    awardName?: string;
    year?: number;
    mediaType?: 'filme' | 'serie' | 'anime' | 'jogo';
    page?: number;
    limit?: number;
  }) => {
    return apiClient.get('/premios', params);
  },

  getAwardFilters: async () => {
    return apiClient.get('/premios/filtros');
  },

  getAwardHighlights: async () => {
    return apiClient.get('/premios/destaques');
  },

  getAwardEvents: async (params?: {
    awardName?: string;
    year?: number;
    mediaType?: 'filme' | 'serie' | 'anime' | 'jogo';
  }) => {
    return apiClient.get('/premios/eventos', params);
  },

  getEventos: async (status?: 'upcoming' | 'ongoing' | 'past' | 'all') => {
    return apiClient.get('/eventos', status && status !== 'all' ? { status } : undefined);
  },

  getEventosResumo: async (year?: number): Promise<EventoResumo> => {
    return apiClient.get('/eventos/resumo', year ? { year } : undefined);
  },

  // Pesquisa
  search: async (query: string, category?: string, page?: number) => {
    return apiClient.get('/pesquisa', { q: query, category, page });
  },

  // Conteúdo em alta
  getTrending: async (type?: string, limit?: number) => {
    return apiClient.get('/trending', { type, limit });
  },

  getJogosEmAlta: async () => {
    return apiClient.get('/jogos/em-alta');
  },

  getGameRecommendations: async () => {
    return apiClient.get('/jogos/recomendacoes');
  },

  getHoje: async () => {
    return apiClient.get('/hoje');
  },

  getHomepage: async () => {
    return apiClient.get('/homepage');
  },

  // Autenticação
  register: async (userData: { nome: string; email: string; password: string }) => {
    return apiClient.post('/auth/register', userData);
  },

  login: async (credentials: { email: string; password: string }) => {
    return apiClient.post('/auth/login', credentials);
  },

  getCurrentUser: async () => {
    return apiClient.get('/auth/me');
  },

  // Perfil e Configurações
  getUserProfile: async () => {
    return apiClient.get('/users/me');
  },

  /**
   * Ordem da home para quem está logado. Não redireciona em 401: a home pública
   * continua no layout padrão se a sessão não servir.
   * `null` = sem sessão ou falha. Lista vazia = a pessoa ocultou todos os carrosséis.
   */
  getHomeLayout: async (): Promise<HomeCarouselId[] | null> => {
    const token = getToken();
    if (!token) return null;
    try {
      const response = await fetch(`${API_BASE_URL}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const profile = await response.json().catch(() => null);
      return normalizeHomeLayout(profile?.homeLayout);
    } catch {
      return null;
    }
  },

  updateUserProfile: async (data: {
    nome?: string;
    bio?: string;
    avatar?: string;
    perfil_publico?: boolean;
    homeLayout?: HomeCarouselId[];
  }) => {
    return apiClient.patch('/users/me', data);
  },

  deleteAccount: async (password: string) => {
    return apiClient.delete('/users/me', { password });
  },

  uploadAvatar: async (blob: Blob, contentType: string) => {
    const headers: Record<string, string> = { 'Content-Type': contentType };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}/users/me/avatar`, {
      method: 'POST',
      headers,
      body: blob,
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    if (response.status === 401) {
      removeToken();
      if (typeof window !== 'undefined') {
        window.location.href = '/login?error=session_expired';
      }
      throw new Error('Sessão expirada. Por favor, faça login novamente.');
    }

    if (!response.ok) {
      await throwHttpError(response);
    }

    return response.json();
  },

  deleteAvatar: async () => {
    return apiClient.delete('/users/me/avatar');
  },

  // Interações do Usuário
  getInteractions: async () => {
    return apiClient.get('/me/interactions');
  },

  getMinhaLista: async (params?: { status?: string; tipo?: string }) => {
    const search = new URLSearchParams();
    if (params?.status) search.set('status', params.status);
    if (params?.tipo) search.set('tipo', params.tipo);
    const qs = search.toString();
    return apiClient.get(`/me/lista${qs ? `?${qs}` : ''}`);
  },

  getFilaAnimes: async () => apiClient.get('/watchlist/fila-animes'),

  upsertInteraction: async (data: { midia_id: number; tipo_midia: string; status: string }) => {
    return apiClient.post('/me/interactions', data);
  },

  deleteInteraction: async (midiaId: number, tipoMidia: string) => {
    const params = new URLSearchParams({
      midia_id: String(midiaId),
      tipo_midia: tipoMidia,
    });
    return apiClient.delete(`/me/interactions?${params.toString()}`);
  },

  // Notificações
  getNotifications: async () => {
    return apiClient.get('/notifications');
  },

  markNotificationAsRead: async (id: number) => {
    return apiClient.put(`/notifications/${id}/read`, {});
  },

  markAllNotificationsAsRead: async () => {
    return apiClient.put('/notifications/read-all', {});
  },

  deleteNotification: async (id: number) => {
    return apiClient.delete(`/notifications/${id}`);
  },

  // Calendário
  getCalendarEvents: async () => {
    return apiClient.get('/calendar-events');
  },

  addCalendarEvents: async (events: Array<{
    title: string;
    date: string;
    type: 'release' | 'episode' | 'cinema';
    midiaId: number;
    mediaType: string;
    time?: string;
    location?: string;
  }>) => {
    return apiClient.post('/calendar-events', { events });
  },

  deleteCalendarEvent: async (id: number) => {
    return apiClient.delete(`/calendar-events/${id}`);
  },

  // Contato
  sendContactMessage: async (data: { nome: string; email: string; assunto: string; mensagem: string }) => {
    return apiClient.post('/contato', data);
  },

  // Promoções e jogos grátis (Epic, GamerPower, CheapShark)
  getDeals: async (params?: { sections?: string }): Promise<DealsOverview> => {
    const query = params?.sections ? `?sections=${encodeURIComponent(params.sections)}` : '';
    return apiClient.get(`/deals${query}`);
  },
  getFreeDeals: async (): Promise<DealsGratisResponse> => apiClient.get('/deals/gratis'),
  getSaleDeals: async (params?: { page?: number; limit?: number }): Promise<DealsPromocoesResponse> => {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return apiClient.get(`/deals/promocoes${suffix}`);
  },
  getEpicFreeGames: async () => apiClient.get('/deals/epic'),
  getGamerPowerGiveaways: async (params?: { platform?: string; type?: string }) => {
    const query = new URLSearchParams();
    if (params?.platform) query.set('platform', params.platform);
    if (params?.type) query.set('type', params.type);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return apiClient.get(`/deals/gamerpower${suffix}`);
  },
  getCheapSharkDeals: async (params?: { storeId?: string; freeOnly?: boolean; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.storeId) query.set('storeId', params.storeId);
    if (params?.freeOnly) query.set('freeOnly', '1');
    if (params?.limit) query.set('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return apiClient.get(`/deals/cheapshark${suffix}`);
  },

  // Trilogias, sagas e continuações
  listSagas: async () => apiClient.get('/continuacoes/sagas'),
  getSaga: async (collectionId: number) => apiClient.get(`/continuacoes/sagas/${collectionId}`),
  listUniversos: async () => apiClient.get('/continuacoes/universos'),
  getUniverso: async (universeId: string) => apiClient.get(`/continuacoes/universos/${universeId}`),
  getContinuacoesFilme: async (tmdbId: number) => apiClient.get(`/continuacoes/filmes/${tmdbId}`),
  getContinuacoesSerie: async (tmdbId: number) => apiClient.get(`/continuacoes/series/${tmdbId}`),

  getMatch: async (params: {
    tipo: 'filme' | 'serie' | 'anime' | 'jogo';
    modo: 'solo' | 'dupla';
    ids?: string;
    base?: 1;
    jogo?: 'multiplayer' | 'single';
  }) => apiClient.get('/match', params),

  // Minha Lista (watchlist de animes)
  getWatchlistAnimes: () => apiClient.get('/minha-lista/animes'),
  getContinuarAnimes: () => apiClient.get('/minha-lista/animes/continuar'),
  importWatchlistAnime: (payload: Record<string, unknown>) =>
    apiClient.post('/minha-lista/animes/import', payload),
  syncWatchlistAnimes: (items: Record<string, unknown>[]) =>
    apiClient.post('/minha-lista/animes/sync', { items }),
  updateWatchlistAnime: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/minha-lista/animes/${id}`, payload),
  deleteWatchlistAnime: (id: string) => apiClient.delete(`/minha-lista/animes/${id}`),
  addAnimeFromCatalog: (payload: { animeId?: number; anilistId?: number; status?: string }) =>
    apiClient.post('/minha-lista/animes/from-catalog', payload),

  // Push notifications
  getVapidPublicKey: () => apiClient.get('/notifications/vapid-public-key'),
  subscribePush: (subscription: PushSubscriptionJSON) =>
    apiClient.post('/notifications/subscribe', subscription as Record<string, unknown>),
  unsubscribePush: (endpoint: string) =>
    apiClient.post('/notifications/unsubscribe', { endpoint }),
  sendTestPush: () => apiClient.post('/notifications/test-push', {}),
};

export interface WatchlistSyncResponse {
  success: boolean;
  imported: number;
  updated: number;
  skipped: number;
}

export default orbeNerdApi;

