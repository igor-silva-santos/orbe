'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Filter, Calendar, Star, BookOpen, Layers, Sparkles, Mic } from 'lucide-react';
import { realApi } from '@/data/realApi';
import MidiaCard from '@/components/media/MidiaCard';
import type { Anime } from '@/types';
import type { AnimesPageData } from '@/lib/apiServer';

import PageHeader from '@/components/layout/PageHeader';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { HorizontalMediaRow } from '@/components/ui/HorizontalMediaRow';
import { useOrbeDataRefresh } from '@/lib/hooks/useOrbeDataRefresh';
import { useMidiaInteraction } from '@/lib/hooks/useMidiaInteraction';
import { useEventosResumo } from '@/lib/hooks/useEventosResumo';
import { useAppStore } from '@/stores/appStore';
import {
  ANIME_PROGRESS_FILTERS,
  ANIME_VIEW_MODES,
  animeViewParams,
  type AnimeViewMode,
} from '@/lib/anime-view';

const PAGE_SIZE = 48;

interface AnimesClientProps {
  initialData: AnimesPageData;
}

export default function AnimesClient({ initialData }: AnimesClientProps) {
  const handleInteraction = useMidiaInteraction();
  const userInteractions = useAppStore((s) => s.userInteractions);
  const { resumo } = useEventosResumo();
  const [animes, setAnimes] = useState<Anime[]>(initialData.results);
  const [totalAnimes, setTotalAnimes] = useState(initialData.total);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const requestIdRef = useRef(0);
  const [isLoadingFilters, setIsLoadingFilters] = useState(false);

  const [availableGenres, setAvailableGenres] = useState<string[]>(initialData.filters.genres);
  const [availableYears, setAvailableYears] = useState<number[]>(initialData.filters.years);
  const [availableFormats, setAvailableFormats] = useState<string[]>(initialData.filters.formats);
  const [availableSources, setAvailableSources] = useState<string[]>(initialData.filters.sources);
  const [availableStatuses, setAvailableStatuses] = useState(initialData.filters.statuses);

  // Estados para os filtros selecionados
  const [selectedGenre, setSelectedGenre] = useState<string>('todos');
  const [selectedYear, setSelectedYear] = useState<string>('todos');
  const [selectedFormat, setSelectedFormat] = useState<string>('todos');
  const [selectedSource, setSelectedSource] = useState<string>('todos');
  const [selectedStatus, setSelectedStatus] = useState<string>('todos');
  const [viewMode, setViewMode] = useState<AnimeViewMode>('todos');

  const temporadaAtualLabel = initialData.filters.temporadaAtual?.label;

  const buildParams = useCallback(
    (pageNumber: number) => ({
      ...animeViewParams(viewMode),
      genero: selectedGenre === 'todos' ? undefined : selectedGenre,
      ano: selectedYear === 'todos' ? undefined : selectedYear,
      formato: selectedFormat === 'todos' ? undefined : selectedFormat,
      fonte: selectedSource === 'todos' ? undefined : selectedSource,
      status: selectedStatus === 'todos' ? undefined : selectedStatus,
      page: pageNumber,
      limit: PAGE_SIZE,
    }),
    [selectedFormat, selectedGenre, selectedSource, selectedStatus, selectedYear, viewMode],
  );

  const loadAnimes = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const response = await realApi.getAnimes(buildParams(1));
      if (requestId !== requestIdRef.current) return;
      setAnimes(response.results);
      setTotalAnimes(response.total_results);
      setPage(1);
    } catch (error) {
      console.error('Erro ao carregar animes:', error);
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, [buildParams]);

  const loadMoreAnimes = useCallback(async () => {
    const requestId = requestIdRef.current;
    setIsLoadingMore(true);
    try {
      const response = await realApi.getAnimes(buildParams(page + 1));
      if (requestId !== requestIdRef.current) return;
      setAnimes((current) => {
        const seen = new Set(current.map((anime) => anime.id));
        return [...current, ...response.results.filter((anime) => !seen.has(anime.id))];
      });
      setPage((current) => current + 1);
    } catch (error) {
      console.error('Erro ao carregar mais animes:', error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [buildParams, page]);

  useOrbeDataRefresh(loadAnimes);

  useEffect(() => {
    loadAnimes();
  }, [loadAnimes]);

  return (
    <div className="container mx-auto px-3 sm:px-4 py-6 md:py-8">
      <PageHeader title="Animes" description="Navegue pelo universo dos animes, das últimas temporadas aos clássicos." />

      {resumo && resumo.proximos.animes.length > 0 && (
        <CollapsibleSection id="animes-o-que-vem-ai" title="O que vem aí" icon={Sparkles} className="mb-8">
          <HorizontalMediaRow
            items={resumo.proximos.animes}
            type="anime"
            userInteractions={userInteractions}
            onInteraction={handleInteraction}
          />
        </CollapsibleSection>
      )}

      <div className="mb-6 md:mb-8 space-y-4">
        <div className="space-y-3" data-testid="anime-view-filters">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Recorte do catálogo de animes">
            {ANIME_VIEW_MODES.map((mode) => {
              const active = viewMode === mode.id;
              const showsDub = mode.id === 'simulcast_dublado' || mode.id === 'dublados_outras';
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={mode.description}
                  data-testid={`anime-mode-${mode.id}`}
                  onClick={() => setViewMode(mode.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted orbe-text-primary hover:bg-muted/70'
                  }`}
                >
                  {showsDub && <Mic className="h-3.5 w-3.5" />}
                  {mode.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Situação de exibição">
            <span className="text-xs text-muted-foreground">Situação:</span>
            {ANIME_PROGRESS_FILTERS.map((option) => {
              const active = selectedStatus === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  data-testid={`anime-progress-${option.value}`}
                  onClick={() => setSelectedStatus(option.value)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-transparent text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
            {(viewMode === 'simulcast' || viewMode === 'simulcast_dublado') && temporadaAtualLabel && (
              <span className="text-xs text-muted-foreground ml-auto">Temporada atual: {temporadaAtualLabel}</span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Gênero */}
          <div className="flex items-center gap-2 w-full">
            <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
            <select value={selectedGenre} onChange={(e) => setSelectedGenre(e.target.value)} disabled={isLoadingFilters} className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm orbe-text-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50">
              <option value="todos">Todos os Gêneros</option>
              {availableGenres.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          {/* Ano */}
          <div className="flex items-center gap-2 w-full">
            <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
            <select value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} disabled={isLoadingFilters} className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm orbe-text-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50">
              <option value="todos">Todos os Anos</option>
              {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          {/* Formato */}
          <div className="flex items-center gap-2 w-full">
            <Layers className="h-4 w-4 text-muted-foreground shrink-0" />
            <select value={selectedFormat} onChange={(e) => setSelectedFormat(e.target.value)} disabled={isLoadingFilters} className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm orbe-text-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50">
              <option value="todos">Todos os Formatos</option>
              {availableFormats.map(f => <option key={f} value={f!}>{f}</option>)}
            </select>
          </div>
          {/* Fonte */}
          <div className="flex items-center gap-2 w-full">
            <BookOpen className="h-4 w-4 text-muted-foreground shrink-0" />
            <select value={selectedSource} onChange={(e) => setSelectedSource(e.target.value)} disabled={isLoadingFilters} className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm orbe-text-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50">
              <option value="todos">Todas as Fontes</option>
              {availableSources.map(s => <option key={s} value={s!}>{s}</option>)}
            </select>
          </div>
          {/* Status */}
          <div className="flex items-center gap-2 w-full">
            <Star className="h-4 w-4 text-muted-foreground shrink-0" />
            <select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)} disabled={isLoadingFilters} className="w-full bg-muted border border-border rounded-lg px-3 py-2 text-sm orbe-text-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50">
              <option value="todos">Todos os Status</option>
              {availableStatuses.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="mb-6">
        <p className="text-muted-foreground">
          {isLoading ? 'Carregando...' : `${totalAnimes} ${totalAnimes === 1 ? 'anime encontrado' : 'animes encontrados'}`}
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12"><div className="loading-spinner h-8 w-8"></div></div>
      ) : animes.length > 0 ? (
        <>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 md:gap-6 items-stretch">
          {animes.map((anime) => (
            <div key={anime.id} className="h-full w-full max-w-[210px] mx-auto">
              <MidiaCard midia={anime} type="anime" userInteractions={userInteractions} onInteraction={handleInteraction} showAnimeProgress />
            </div>
          ))}
        </div>
        {animes.length < totalAnimes && (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={loadMoreAnimes}
              disabled={isLoadingMore}
              data-testid="anime-load-more"
              className="rounded-full border border-border bg-muted px-5 py-2 text-sm font-semibold orbe-text-primary hover:bg-muted/70 disabled:opacity-50"
            >
              {isLoadingMore ? 'Carregando...' : `Carregar mais (${animes.length} de ${totalAnimes})`}
            </button>
          </div>
        )}
        </>
      ) : (
        <div className="text-center py-12">
          <div className="mb-4"><Filter className="h-12 w-12 text-muted-foreground mx-auto" /></div>
          <h3 className="text-lg font-semibold orbe-text-primary mb-2">Nenhum anime encontrado</h3>
          <p className="text-muted-foreground">Tente ajustar os filtros para encontrar mais resultados</p>
        </div>
      )}
    </div>
  );
}