'use client';

import { useState, useCallback } from 'react';
import { Sparkles, Mic } from 'lucide-react';
import { realApi } from '@/data/realApi';
import MidiaCard from '@/components/media/MidiaCard';
import type { Anime } from '@/types';
import type { AnimesPageData } from '@/lib/apiServer';

import PageHeader from '@/components/layout/PageHeader';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { HorizontalMediaRow } from '@/components/ui/HorizontalMediaRow';
import FilterPanel from '@/components/filters/FilterPanel';
import FilterSelect from '@/components/filters/FilterSelect';
import FilterTabs, { type FilterTabItem } from '@/components/filters/FilterTabs';
import { EmptyResults, LoadMoreButton, ResultsSummary } from '@/components/filters/CatalogResults';
import { CATALOG_PAGE_SIZE, useCatalogPaging } from '@/lib/hooks/useCatalogPaging';
import { ANIME_SEASON_OPTIONS, countActive, orUndefined, toOptions } from '@/lib/filter-options';
import { useMidiaInteraction } from '@/lib/hooks/useMidiaInteraction';
import { useEventosResumo } from '@/lib/hooks/useEventosResumo';
import { useAppStore } from '@/stores/appStore';
import {
  ANIME_PROGRESS_FILTERS,
  ANIME_VIEW_MODES,
  animeViewLocksSeason,
  animeViewNeedsDub,
  animeViewParams,
  type AnimeProgressFilter,
  type AnimeViewMode,
} from '@/lib/anime-view';

const VIEW_TABS: FilterTabItem<AnimeViewMode>[] = ANIME_VIEW_MODES.map((mode) => ({
  id: mode.id,
  label: mode.label,
  description: mode.description,
  icon: animeViewNeedsDub(mode.id) ? Mic : undefined,
}));

interface AnimesClientProps {
  initialData: AnimesPageData;
}

export default function AnimesClient({ initialData }: AnimesClientProps) {
  const handleInteraction = useMidiaInteraction();
  const userInteractions = useAppStore((s) => s.userInteractions);
  const { resumo } = useEventosResumo();
  const { genres, years, formats, sources, temporadaAtual } = initialData.filters;

  const [view, setView] = useState<AnimeViewMode>('todos');
  const [progress, setProgress] = useState<AnimeProgressFilter>('todos');
  const [genre, setGenre] = useState('todos');
  const [season, setSeason] = useState('todos');
  const [year, setYear] = useState('todos');
  const [format, setFormat] = useState('todos');
  const [source, setSource] = useState('todos');

  const seasonLocked = animeViewLocksSeason(view);

  const fetchPage = useCallback(
    (page: number) =>
      realApi.getAnimes({
        ...animeViewParams(view),
        genero: orUndefined(genre),
        estacao: seasonLocked ? undefined : orUndefined(season),
        ano: seasonLocked ? undefined : orUndefined(year),
        formato: orUndefined(format),
        fonte: orUndefined(source),
        status: orUndefined(progress),
        page,
        limit: CATALOG_PAGE_SIZE,
      }),
    [view, genre, season, year, format, source, progress, seasonLocked],
  );

  const { items: animes, total, isLoading, isLoadingMore, verifying, loadMore } = useCatalogPaging<Anime>({
    initialItems: initialData.results,
    initialTotal: initialData.total,
    fetchPage,
  });

  const activeCount =
    countActive(genre, format, source, progress) + (seasonLocked ? 0 : countActive(season, year));
  const clearFilters = () => {
    setGenre('todos');
    setSeason('todos');
    setYear('todos');
    setFormat('todos');
    setSource('todos');
    setProgress('todos');
  };

  const lockedHint = temporadaAtual ? `Fixo no simulcast: ${temporadaAtual.label}` : 'Fixo na temporada atual';

  return (
    <div className="container mx-auto px-3 sm:px-4 py-6 md:py-8">
      <PageHeader title="Animes" description="Navegue pelo universo dos animes, das últimas temporadas aos clássicos." />

      <FilterPanel
        activeCount={activeCount}
        onClear={clearFilters}
        quickFilters={
          <>
            <FilterTabs
              items={VIEW_TABS}
              value={view}
              onChange={setView}
              ariaLabel="Recorte do catálogo de animes"
              testIdPrefix="anime-mode"
            />
            <FilterTabs
              label="Situação"
              size="sm"
              items={ANIME_PROGRESS_FILTERS}
              value={progress}
              onChange={setProgress}
              ariaLabel="Situação de exibição"
              testIdPrefix="anime-progress"
            />
          </>
        }
      >
        <FilterSelect label="Gênero" value={genre} onChange={setGenre} allLabel="Todos os gêneros" options={toOptions(genres)} />
        <FilterSelect
          label="Temporada"
          value={seasonLocked ? 'todos' : season}
          onChange={setSeason}
          allLabel={seasonLocked ? (temporadaAtual?.label ?? 'Temporada atual') : 'Todas as temporadas'}
          options={ANIME_SEASON_OPTIONS}
          disabled={seasonLocked}
          hint={seasonLocked ? lockedHint : undefined}
          testId="anime-filter-season"
        />
        <FilterSelect
          label="Ano"
          value={seasonLocked ? 'todos' : year}
          onChange={setYear}
          allLabel={seasonLocked ? (temporadaAtual ? String(temporadaAtual.year) : 'Ano atual') : 'Todos os anos'}
          options={toOptions(years)}
          disabled={seasonLocked}
          testId="anime-filter-year"
        />
        <FilterSelect label="Formato" value={format} onChange={setFormat} allLabel="Todos os formatos" options={toOptions(formats)} />
        <FilterSelect label="Fonte" value={source} onChange={setSource} allLabel="Todas as fontes" options={toOptions(sources)} />
      </FilterPanel>

      <ResultsSummary isLoading={isLoading} total={total} singular="anime encontrado" plural="animes encontrados" />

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
          <LoadMoreButton shown={animes.length} total={total} isLoading={isLoadingMore} onClick={loadMore} />
        </>
      ) : (
        <EmptyResults title="Nenhum anime encontrado" onClear={activeCount > 0 ? clearFilters : undefined}>
          {animeViewNeedsDub(view)
            ? verifying
              ? 'Estamos conferindo as dublagens agora. Esta lista se atualiza sozinha conforme os animes dublados forem confirmados.'
              : 'Ainda não há animes dublados confirmados com esses filtros. A conferência de dublagens roda sozinha em lotes; tente de novo mais tarde ou afrouxe os filtros.'
            : 'Tente ajustar os filtros para encontrar mais resultados.'}
        </EmptyResults>
      )}

      {resumo && resumo.proximos.animes.length > 0 && (
        <CollapsibleSection id="animes-o-que-vem-ai" title="O que vem aí" icon={Sparkles} className="mb-8 mt-10">
          <HorizontalMediaRow
            items={resumo.proximos.animes}
            type="anime"
            userInteractions={userInteractions}
            onInteraction={handleInteraction}
          />
        </CollapsibleSection>
      )}
    </div>
  );
}
