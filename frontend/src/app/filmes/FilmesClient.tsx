'use client';

import { useState, useCallback } from 'react';
import { Grid, Calendar, Star, TrendingUp, Sparkles, Clapperboard } from 'lucide-react';
import { realApi } from '@/data/realApi';
import MidiaCard from '@/components/media/MidiaCard';
import type { Filme } from '@/types';
import type { FilmesPageData } from '@/lib/apiServer';

import PageHeader from '@/components/layout/PageHeader';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { HorizontalMediaRow } from '@/components/ui/HorizontalMediaRow';
import FilterPanel from '@/components/filters/FilterPanel';
import FilterSelect from '@/components/filters/FilterSelect';
import FilterTabs, { type FilterTabItem } from '@/components/filters/FilterTabs';
import { EmptyResults, LoadMoreButton, ResultsSummary } from '@/components/filters/CatalogResults';
import { CATALOG_PAGE_SIZE, useCatalogPaging } from '@/lib/hooks/useCatalogPaging';
import { MONTH_OPTIONS, capitalize, countActive, orUndefined, toOptions } from '@/lib/filter-options';
import { useMidiaInteraction } from '@/lib/hooks/useMidiaInteraction';
import { useEventosResumo } from '@/lib/hooks/useEventosResumo';
import { useAppStore } from '@/stores/appStore';

type FilmeView = 'todos' | 'em_cartaz' | 'em_breve' | 'populares';

const VIEW_TABS: FilterTabItem<FilmeView>[] = [
  { id: 'todos', label: 'Todos os filmes', icon: Grid },
  { id: 'em_cartaz', label: 'Em cartaz', icon: Calendar, description: 'Filmes em exibição nos cinemas' },
  { id: 'em_breve', label: 'Em breve', icon: TrendingUp, description: 'Filmes que ainda vão estrear' },
  { id: 'populares', label: 'Populares', icon: Star },
];

interface FilmesClientProps {
  initialData: FilmesPageData;
}

export default function FilmesClient({ initialData }: FilmesClientProps) {
  const handleInteraction = useMidiaInteraction();
  const userInteractions = useAppStore((s) => s.userInteractions);
  const { resumo } = useEventosResumo();
  const { genres, years, statuses, platforms } = initialData.filters;

  const [view, setView] = useState<FilmeView>('todos');
  const [genre, setGenre] = useState('todos');
  const [year, setYear] = useState('todos');
  const [month, setMonth] = useState('todos');
  const [status, setStatus] = useState('todos');
  const [platform, setPlatform] = useState('todos');

  const fetchPage = useCallback(
    (page: number) =>
      realApi.getFilmes({
        filtro: view === 'todos' ? undefined : view,
        genero: orUndefined(genre),
        ano: orUndefined(year),
        mes: orUndefined(month),
        status: orUndefined(status),
        plataforma: orUndefined(platform),
        page,
        limit: CATALOG_PAGE_SIZE,
      }),
    [view, genre, year, month, status, platform],
  );

  const { items: filmes, total, isLoading, isLoadingMore, loadMore } = useCatalogPaging<Filme>({
    initialItems: initialData.results,
    initialTotal: initialData.total,
    fetchPage,
  });

  const clearFilters = () => {
    setGenre('todos');
    setYear('todos');
    setMonth('todos');
    setStatus('todos');
    setPlatform('todos');
  };

  return (
    <div className="container mx-auto px-3 sm:px-4 py-6 md:py-8">
      <PageHeader
        title="Filmes"
        description="Descubra os melhores filmes em cartaz, lançamentos e clássicos do cinema"
      />

      <FilterPanel
        activeCount={countActive(genre, year, month, status, platform)}
        onClear={clearFilters}
        quickFilters={<FilterTabs items={VIEW_TABS} value={view} onChange={setView} ariaLabel="Recorte de filmes" />}
      >
        <FilterSelect label="Gênero" value={genre} onChange={setGenre} allLabel="Todos os gêneros" options={toOptions(genres, capitalize)} />
        <FilterSelect label="Ano" value={year} onChange={setYear} allLabel="Todos os anos" options={toOptions(years)} />
        <FilterSelect label="Mês" value={month} onChange={setMonth} allLabel="Todos os meses" options={MONTH_OPTIONS} />
        <FilterSelect label="Situação" value={status} onChange={setStatus} allLabel="Todas" options={statuses} />
        <FilterSelect label="Plataforma" value={platform} onChange={setPlatform} allLabel="Todas as plataformas" options={toOptions(platforms)} />
      </FilterPanel>

      <ResultsSummary isLoading={isLoading} total={total} singular="filme encontrado" plural="filmes encontrados" />

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="loading-spinner h-8 w-8"></div>
        </div>
      ) : filmes.length > 0 ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 md:gap-6 items-stretch">
            {filmes.map((filme) => (
              <div key={filme.id} className="h-full w-full max-w-[210px] mx-auto">
                <MidiaCard midia={filme} type="filme" userInteractions={userInteractions} onInteraction={handleInteraction} />
              </div>
            ))}
          </div>
          <LoadMoreButton shown={filmes.length} total={total} isLoading={isLoadingMore} onClick={loadMore} />
        </>
      ) : (
        <EmptyResults title="Nenhum filme encontrado" onClear={countActive(genre, year, month, status, platform) > 0 ? clearFilters : undefined} />
      )}

      {resumo && resumo.proximos.filmes.length > 0 && (
        <CollapsibleSection id="filmes-o-que-vem-ai" title="O que vem aí" icon={Sparkles} className="mb-8 mt-10">
          <HorizontalMediaRow
            items={resumo.proximos.filmes}
            type="filme"
            userInteractions={userInteractions}
            onInteraction={handleInteraction}
          />
        </CollapsibleSection>
      )}

      {resumo && resumo.destaques_recentes.filmes.length > 0 && (
        <CollapsibleSection id="filmes-em-cartaz-destaque" title="Em cartaz" icon={Clapperboard} className="mb-8">
          <HorizontalMediaRow
            items={resumo.destaques_recentes.filmes}
            type="filme"
            userInteractions={userInteractions}
            onInteraction={handleInteraction}
          />
        </CollapsibleSection>
      )}
    </div>
  );
}
