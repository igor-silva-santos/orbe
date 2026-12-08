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
import FilterTabs from '@/components/filters/FilterTabs';
import { EmptyResults, LoadMoreButton, ResultsSummary } from '@/components/filters/CatalogResults';
import { CATALOG_PAGE_SIZE, useCatalogPaging } from '@/lib/hooks/useCatalogPaging';
import { MONTH_OPTIONS, capitalize, countActive, orUndefined, toOptions } from '@/lib/filter-options';
import { useMidiaInteraction } from '@/lib/hooks/useMidiaInteraction';
import { useEventosResumo } from '@/lib/hooks/useEventosResumo';
import { useAppStore } from '@/stores/appStore';
import {
  SERIE_DUBLAGEM_FILTERS,
  SERIE_SITUACAO_FILTERS,
  type SerieDublagem,
  type SerieSituacao,
} from '@/lib/serie-view';

interface SeriesClientProps {
  initialData: SeriesPageData;
}

export default function SeriesClient({ initialData }: SeriesClientProps) {
  const handleInteraction = useMidiaInteraction();
  const userInteractions = useAppStore((s) => s.userInteractions);
  const { resumo } = useEventosResumo();
  const { genres, years, platforms } = initialData.filters;

  const [genre, setGenre] = useState('todos');
  const [year, setYear] = useState('todos');
  const [month, setMonth] = useState('todos');
  const [situacao, setSituacao] = useState<SerieSituacao>('todos');
  const [dublagem, setDublagem] = useState<SerieDublagem>('todos');
  const [platform, setPlatform] = useState('todos');

  const fetchPage = useCallback(
    (page: number) =>
      realApi.getSeries({
        genero: orUndefined(genre),
        ano: orUndefined(year),
        mes: orUndefined(month),
        situacao: orUndefined(situacao),
        dublado: dublagem === 'dublado' ? 'true' : undefined,
        plataforma: orUndefined(platform),
        page,
        limit: CATALOG_PAGE_SIZE,
      }),
    [genre, year, month, situacao, dublagem, platform],
  );

  const { items: series, total, isLoading, isLoadingMore, loadMore } = useCatalogPaging<Serie>({
    initialItems: initialData.results,
    initialTotal: initialData.total,
    fetchPage,
  });

  const activeCount = countActive(genre, year, month, situacao, dublagem, platform);
  const clearFilters = () => {
    setGenre('todos');
    setYear('todos');
    setMonth('todos');
    setSituacao('todos');
    setDublagem('todos');
    setPlatform('todos');
  };

  return (
    <div className="container mx-auto px-3 sm:px-4 py-6 md:py-8">
      <PageHeader title="Séries" description="Explore um universo de séries, das mais populares aos clássicos." />

      <FilterPanel
        activeCount={activeCount}
        onClear={clearFilters}
        quickFilters={
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <FilterTabs
                label="Situação"
                size="sm"
                items={SERIE_SITUACAO_FILTERS}
                value={situacao}
                onChange={setSituacao}
                ariaLabel="Situação de exibição"
                testIdPrefix="serie-situacao"
              />
              <FilterTabs
                label="Dublagem"
                size="sm"
                items={SERIE_DUBLAGEM_FILTERS}
                value={dublagem}
                onChange={setDublagem}
                ariaLabel="Dublagem em português"
                testIdPrefix="serie-dublagem"
              />
            </div>
            {dublagem === 'dublado' && (
              <p className="text-xs text-muted-foreground" data-testid="serie-dublagem-nota">
                A dublagem em português é confirmada hoje para séries de animação japonesa (pelo anime correspondente).
                Séries de outros tipos ainda não têm esse dado.
              </p>
            )}
          </>
        }
      >
        <FilterSelect label="Gênero" value={genre} onChange={setGenre} allLabel="Todos os gêneros" options={toOptions(genres, capitalize)} />
        <FilterSelect label="Ano" value={year} onChange={setYear} allLabel="Todos os anos" options={toOptions(years)} />
        <FilterSelect label="Mês" value={month} onChange={setMonth} allLabel="Todos os meses" options={MONTH_OPTIONS} />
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
                <MidiaCard midia={serie} type="serie" userInteractions={userInteractions} onInteraction={handleInteraction} showProgress />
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
