'use client';

import { useState, useCallback } from 'react';
import { Gamepad2, Sparkles } from 'lucide-react';
import { realApi } from '@/data/realApi';
import MidiaCard from '@/components/media/MidiaCard';
import type { Jogo } from '@/types';
import type { JogosPageData } from '@/lib/apiServer';
import { useMidiaInteraction } from '@/lib/hooks/useMidiaInteraction';
import { useEventosResumo } from '@/lib/hooks/useEventosResumo';
import { useAppStore } from '@/stores/appStore';

import PageHeader from '@/components/layout/PageHeader';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { HorizontalMediaRow } from '@/components/ui/HorizontalMediaRow';
import { GameEventCard } from '@/components/ui/GameEventCard';
import FilterPanel from '@/components/filters/FilterPanel';
import FilterSelect from '@/components/filters/FilterSelect';
import { EmptyResults, LoadMoreButton, ResultsSummary } from '@/components/filters/CatalogResults';
import { CATALOG_PAGE_SIZE, useCatalogPaging } from '@/lib/hooks/useCatalogPaging';
import { MONTH_OPTIONS, countActive, orUndefined, toOptions } from '@/lib/filter-options';

interface JogosClientProps {
  initialData: JogosPageData;
}

export default function JogosClient({ initialData }: JogosClientProps) {
  const handleInteraction = useMidiaInteraction();
  const userInteractions = useAppStore((s) => s.userInteractions);
  const { resumo } = useEventosResumo();
  const { genres, platforms, gameModes } = initialData.filters;
  const years = initialData.filters.years ?? [];

  const [genre, setGenre] = useState('todos');
  const [year, setYear] = useState('todos');
  const [month, setMonth] = useState('todos');
  const [platform, setPlatform] = useState('todos');
  const [gameMode, setGameMode] = useState('todos');

  const fetchPage = useCallback(
    (page: number) =>
      realApi.getJogos({
        genero: orUndefined(genre),
        plataforma: orUndefined(platform),
        modo: orUndefined(gameMode),
        ano: orUndefined(year),
        mes: orUndefined(month),
        page,
        limit: CATALOG_PAGE_SIZE,
      }),
    [genre, platform, gameMode, year, month],
  );

  const { items: jogos, total, isLoading, isLoadingMore, loadMore } = useCatalogPaging<Jogo>({
    initialItems: initialData.results,
    initialTotal: initialData.total,
    fetchPage,
  });

  const activeCount = countActive(genre, year, month, platform, gameMode);
  const clearFilters = () => {
    setGenre('todos');
    setYear('todos');
    setMonth('todos');
    setPlatform('todos');
    setGameMode('todos');
  };

  return (
    <div className="container mx-auto px-3 sm:px-4 py-6 md:py-8">
      <PageHeader title="Jogos" description="Explore o vasto universo dos games, dos indies aos blockbusters." />

      <FilterPanel activeCount={activeCount} onClear={clearFilters}>
        <FilterSelect label="Gênero" value={genre} onChange={setGenre} allLabel="Todos os gêneros" options={toOptions(genres)} />
        <FilterSelect label="Ano" value={year} onChange={setYear} allLabel="Todos os anos" options={toOptions(years)} />
        <FilterSelect label="Mês" value={month} onChange={setMonth} allLabel="Todos os meses" options={MONTH_OPTIONS} />
        <FilterSelect label="Plataforma" value={platform} onChange={setPlatform} allLabel="Todas as plataformas" options={toOptions(platforms)} />
        <FilterSelect label="Modo de jogo" value={gameMode} onChange={setGameMode} allLabel="Todos os modos" options={toOptions(gameModes)} />
      </FilterPanel>

      <ResultsSummary isLoading={isLoading} total={total} singular="jogo encontrado" plural="jogos encontrados" />

      {isLoading ? (
        <div className="flex items-center justify-center py-12"><div className="loading-spinner h-8 w-8"></div></div>
      ) : jogos.length > 0 ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 md:gap-6 items-stretch">
            {jogos.map((jogo) => (
              <div key={jogo.id} className="h-full w-full max-w-[210px] mx-auto">
                <MidiaCard midia={jogo} type="jogo" userInteractions={userInteractions} onInteraction={handleInteraction} />
              </div>
            ))}
          </div>
          <LoadMoreButton shown={jogos.length} total={total} isLoading={isLoadingMore} onClick={loadMore} />
        </>
      ) : (
        <EmptyResults title="Nenhum jogo encontrado" onClear={activeCount > 0 ? clearFilters : undefined} />
      )}

      {resumo && resumo.proximos.jogos.length > 0 && (
        <CollapsibleSection id="jogos-o-que-vem-ai" title="O que vem aí" icon={Sparkles} className="mb-8 mt-10">
          <HorizontalMediaRow
            items={resumo.proximos.jogos}
            type="jogo"
            userInteractions={userInteractions}
            onInteraction={handleInteraction}
          />
        </CollapsibleSection>
      )}

      {resumo && resumo.destaques_recentes.eventos.length > 0 && (
        <CollapsibleSection id="jogos-eventos-recentes" title="Eventos recentes" icon={Gamepad2} className="mb-8">
          <div className="space-y-6">
            {resumo.destaques_recentes.eventos.map((evento) => (
              <GameEventCard
                key={`recent-${evento.id}`}
                evento={evento}
                userInteractions={userInteractions}
                onInteraction={handleInteraction}
              />
            ))}
          </div>
        </CollapsibleSection>
      )}
    </div>
  );
}
