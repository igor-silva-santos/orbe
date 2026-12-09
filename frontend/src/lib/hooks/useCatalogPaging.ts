'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useOrbeDataRefresh } from '@/lib/hooks/useOrbeDataRefresh';

export const CATALOG_PAGE_SIZE = 48;

type PageResponse<T> = {
  results: T[];
  total_results: number;
  /** A API ainda está conferindo dublagens: lista vazia pode ser só questão de tempo. */
  verificando?: boolean;
};

const VERIFY_POLL_MS = 20_000;
const VERIFY_POLL_MAX = 12;

type Options<T> = {
  initialItems: T[];
  initialTotal: number;
  /** Deve mudar de identidade sempre que um filtro mudar (useCallback com os filtros nas deps). */
  fetchPage: (page: number) => Promise<PageResponse<T>>;
};

/**
 * Lista paginada das abas de catálogo: recarrega do zero quando os filtros mudam,
 * acrescenta páginas em "Carregar mais" e descarta respostas de pedidos que já foram
 * superados por um filtro mais novo.
 */
export function useCatalogPaging<T extends { id: number | string }>({
  initialItems,
  initialTotal,
  fetchPage,
}: Options<T>) {
  const [items, setItems] = useState<T[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const requestIdRef = useRef(0);
  const skipInitialFetch = useRef(true);

  const reload = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const response = await fetchPage(1);
      if (requestId !== requestIdRef.current) return;
      setItems(response.results);
      setTotal(response.total_results);
      setVerifying(response.verificando === true);
      setPage(1);
    } catch (error) {
      console.error('Erro ao carregar lista:', error);
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    const requestId = requestIdRef.current;
    setIsLoadingMore(true);
    try {
      const response = await fetchPage(page + 1);
      if (requestId !== requestIdRef.current) return;
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...response.results.filter((item) => !seen.has(item.id))];
      });
      setPage((current) => current + 1);
    } catch (error) {
      console.error('Erro ao carregar mais itens:', error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [fetchPage, page]);

  useOrbeDataRefresh(reload);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      // Se o servidor entregou a lista vazia (API fria ou falha no SSR), tenta de novo no navegador.
      if (initialItems.length === 0 && initialTotal === 0) void reload();
      return;
    }
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o primeiro render usa os valores iniciais
  }, [reload]);

  // Enquanto a API confere as dublagens e a lista está vazia, volta a perguntar de tempos em tempos.
  const pollCount = useRef(0);
  const [pollTick, setPollTick] = useState(0);
  useEffect(() => {
    if (!verifying || items.length > 0 || isLoading) {
      pollCount.current = 0;
      return;
    }
    if (pollCount.current >= VERIFY_POLL_MAX) return;
    const timer = setTimeout(() => {
      pollCount.current += 1;
      void fetchPage(1)
        .then((response) => {
          setItems(response.results);
          setTotal(response.total_results);
          setVerifying(response.verificando === true);
        })
        .catch(() => undefined)
        .finally(() => setPollTick((tick) => tick + 1));
    }, VERIFY_POLL_MS);
    return () => clearTimeout(timer);
  }, [verifying, items.length, isLoading, fetchPage, pollTick]);

  return { items, total, isLoading, isLoadingMore, verifying, loadMore, reload };
}
