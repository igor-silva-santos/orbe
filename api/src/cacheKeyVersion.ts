/** Incrementar ao mudar filtros de carrossel/listagem para invalidar Redis sem flush manual. */
export const CACHE_KEY_VERSION = process.env.CACHE_KEY_VERSION || '5';
