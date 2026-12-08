'use client';

import { useState, useCallback } from 'react';
import { Sparkles } from 'lucide-react';
import { realApi } from '@/data/realApi';
import MidiaCard from '@/components/media/MidiaCard';
import type { Serie } from '@/types';
import type { SeriesPageData } from '@/lib/apiServer';

import PageHeader from '@/components/layout/PageHeader';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { HorizontalMediaRow } from '@/components/ui/HorizontalMediaRow';
import FilterPanel from '@/components/filters/FilterPanel';
import FilterSelect from '@/components/filters/FilterSelect';
import { EmptyResults, LoadMoreButton, ResultsSummary } from '@/components/filters/CatalogResults';
import { CATALOG_PAGE_SIZE, useCatalogPaging } from '@/lib/hooks/useCatalogPaging';
import { MONTH_OPTIONS, capitalize, countActive, orUndefined, toOptions } from '@/lib/filter-options';
import { useMidiaInteraction } from '@/lib/hooks/useMidiaInteraction';
import { useEventosResumo } from '@/lib/hooks/useEventosResumo';
import { useAppStore } from '@/stores/appStore';

interface SeriesClientProps {
  initialData: SeriesPageData;
}

export default function SeriesClient({ initialData }: SeriesClientProps) {
  const handleInteraction = useMidiaInteraction();
  const userInteractions = useAppStore((s) => s.userInteractions);
  const { resumo } = useEventosResumo();
  const { genres, years, statuses, platforms } = initialData.filters;

  const [genre, setGenre] = useState('todos');
  const [year, setYear] = useState('todos');
  const [month, setMonth] = useState('todos');
  const [status, setStatus] = useState('todos');
  const [platform, setPlatform] = useState('todos');

  const fetchPage = useCallback(
    (page: number) =>
      realApi.getSeries({
        genero: orUndefined(genre),
        ano: orUndefined(year),
        mes: orUndefined(month),
        status: orUndefined(status),
        plataforma: orUndefined(platform),
        page,
        limit: CATALOG_PAGE_SIZE,
      }),
    [genre, year, month, status, platform],
  );

  const { items: series, total, isLoading, isLoadingMore, loadMore } = useCatalogPaging<Serie>({
    initialItems: initialData.results,
    initialTotal: initialData.total,
    fetchPage,
  });

  const activeCount = countActive(genre, year, month, status, platform);
  const clearFilters = () => {
    setGenre('todos');
    setYear('todos');
    setMonth('todos');
    setStatus('todos');
    setPlatform('todos');
  };

  return (
    <div className="container mx-auto px-3 sm:px-4 py-6 md:py-8">
      <PageHeader title="Séries" description="Explore um universo de séries, das mais populares aos clássicos." />

      <FilterPanel activeCount={activeCount} onClear={clearFilters}>
        <FilterSelect label="Gênero" value={genre} onChange={setGenre} allLabel="Todos os gêneros" options={toOptions(genres, capitalize)} />
        <FilterSelect label="Ano" value={year} onChange={setYear} allLabel="Todos os anos" options={toOptions(years)} />
        <FilterSelect label="Mês" value={month} onChange={setMonth} allLabel="Todos os meses" options={MONTH_OPTIONS} />
        <FilterSelect label="Situação" value={status} onChange={setStatus} allLabel="Todas" options={statuses} />
        <FilterSelect label="Plataforma" value={platform} onChange={setPlatform} allLabel="Todas as plataformas" options={toOptions(platforms)} />
      </FilterPanel>

      <ResultsSummary isLoading={isLoading} total={total} singular="série encontrada" plural="séries encontradas" />

      {isLoading ? (
        <div className="flex items-center justify-center py-12"><div className="loading-spinner h-8 w-8"></div></div>
      ) : series.length > 0 ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 md:gap-6 items-stretch">
            {series.map((serie) => (
              <div key={serie.id} className="h-full w-full max-w-[210px] mx-auto">
                <MidiaCard midia={serie} type="serie" userInteractions={userInteractions} onInteraction={handleInteraction} />
              </div>
            ))}
          </div>
          <LoadMoreButton shown={series.length} total={total} isLoading={isLoadingMore} onClick={loadMore} />
        </>
      ) : (
        <EmptyResults title="Nenhuma série encontrada" onClear={activeCount > 0 ? clearFilters : undefined} />
      )}

      {resumo && resumo.proximos.series.length > 0 && (
        <CollapsibleSection id="series-o-que-vem-ai" title="O que vem aí" icon={Sparkles} className="mb-8 mt-10">
          <HorizontalMediaRow
            items={resumo.proximos.series}
            type="serie"
            userInteractions={userInteractions}
            onInteraction={handleInteraction}
          />
        </CollapsibleSection>
      )}
    </div>
  );
}
