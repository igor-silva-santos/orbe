'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Heart,
  Bookmark,
  Star,
  Check,
  EyeOff,
  Pin,
} from 'lucide-react';
import CardActionMenu from '@/components/media/CardActionMenu';
import PlatformIcon from '@/components/ui/PlatformIcons';
import AwardIcon from '@/components/ui/AwardIcons';
import SafeImage from '@/components/ui/SafeImage';
import CardStatusBadge from '@/components/media/CardStatusBadge';
import CardListHighlightPill from '@/components/media/CardListHighlightPill';
import FilmeDestaquePill from '@/components/media/FilmeDestaquePill';
import { getListHighlight } from '@/lib/list-highlight';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useAppStore } from '@/stores/appStore';
import { useSharedTick } from '@/hooks/useSharedTick';
import { getStreamingProviders,
  getGamePlatforms,
  formatRating,
  formatNextEpisodeCard,
  hasSteamPriceDisplay,
  hasSteamAppId,
} from '@/lib/media-helpers';
import { resolveCardStatus, midiaHasReleased } from '@/lib/card-status';
import { resolveAnimeProgress, animeProgressClassName } from '@/lib/anime-view';
import { resolveSerieProgress } from '@/lib/serie-view';
import { PLATFORM_ICON_SIZE_CARD } from '@/lib/platform-icon-sizes';
import SteamPriceLabel from '@/components/ui/SteamPriceLabel';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { MidiaCardProps, UserAction, Anime, Jogo, Filme, Serie } from '@/types';

const ONE_DAY_MS = 1000 * 60 * 60 * 24;
const MINUTE_MS = 60 * 1000;

const formatCountdown = (difference: number): string => {
  if (difference <= 0) return 'Já disponível';

  const days = Math.floor(difference / (1000 * 60 * 60 * 24));
  const hours = Math.floor((difference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60));

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }

  const seconds = Math.floor((difference % (1000 * 60)) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

/**
 * Deriva o texto de contagem regressiva a partir do ticker COMPARTILHADO (useSharedTick)
 * em vez de criar um `setInterval` próprio por card — com dezenas de cards de anime no
 * carrossel, isso virava dezenas de timers e re-renders por segundo simultâneos.
 *
 * Acima de 1 dia restante o card mostra só "Xd Yh Zm" (basta atualizar por minuto); só
 * quando cai para o formato HH:MM:SS (menos de 1 dia) que assina o tick de 1s.
 */
const useCountdown = (targetDate: string | undefined): string => {
  const targetMs = targetDate ? new Date(targetDate).getTime() : null;
  const roughDifference = targetMs !== null ? targetMs - Date.now() : null;
  const granularityMs = roughDifference !== null && roughDifference < ONE_DAY_MS ? 1000 : MINUTE_MS;

  // Chamado incondicionalmente (sempre a mesma granularidade "por padrão" quando não há
  // targetDate) pra respeitar Rules of Hooks — o hook em si já lida com null/ausência.
  const now = useSharedTick(targetDate ? granularityMs : MINUTE_MS);

  if (!targetDate || targetMs === null || now === null) return '';

  return formatCountdown(targetMs - now);
};

const MidiaCard = React.memo(React.forwardRef<HTMLDivElement, MidiaCardProps>((
  {
    midia,
    type,
    userInteractions = [],
    onInteraction,
    onClick,
    isFocused,
    priority = false,
    showProgress = false,
  }, ref) => {

  // Cada chamada assina só a fatia que usa (identidade estável entre renders) — assinar a
  // store inteira (`useAppStore()` sem seletor) reinscrevia o card em TODA mudança global
  // (busca, notificações, isLoading, scroll rápido), derrubando todos os cards montados
  // a cada uma dessas mudanças, mesmo sem relação com o card em si.
  const openSuperModal = useAppStore((s) => s.openSuperModal);
  const openRatingModal = useAppStore((s) => s.openRatingModal);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const animeWeeklyPinIds = useAppStore((s) => s.animeWeeklyPinIds);
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    setCanHover(window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  }, []);

  const isEpisodeMedia = type === 'anime' || type === 'serie';
  const nextAiringEpisode = isEpisodeMedia
    ? (midia as Anime | Serie | undefined)?.nextAiringEpisode
    : null;
  const countdown = useCountdown(nextAiringEpisode?.airingAt);

  // Precisa vir depois de todas as chamadas de hook acima — Rules of Hooks exige ordem
  // incondicional em toda renderização, e midia pode legitimamente vir vazio (ex.: item
  // ainda não carregado de uma lista da API). Antes retornava cedo demais e derrubava a
  // árvore React inteira (o carrossel, não só o card) na primeira vez que isso acontecesse.
  if (!midia) {
    return null;
  }

  const isAnime = type === 'anime';
  const rating = formatRating(midia, type);
  const genres = Array.isArray(midia.generos_api) ? midia.generos_api : [];
  const providers = getStreamingProviders(midia);
  const platforms = type === 'jogo' ? getGamePlatforms(midia as Jogo) : [];
  // Lê `dublagem_info` direto (mesmo campo que o modal de detalhe usa) em vez de inferir de
  // `personagens`, que só vem preenchido no payload de detalhe — em cards de carrossel/lista
  // ficava sempre vazio e todo anime dublado aparecia como "Legendado".
  const dubStatus = type === 'anime' ? ((midia as Anime).dublagem_info ? 'Dublado' : 'Legendado') : null;

  // Lógica para detectar novo episódio (lançado nas últimas 24h)
  const isNewEpisode = (() => {
    const lastAired = isAnime
      ? midia.data_lancamento_api
      : type === 'serie'
        ? (midia as Serie).lastAiredEpisode?.airingAt
        : null;
    if (!lastAired) return false;
    const releaseDate = new Date(lastAired);
    if (Number.isNaN(releaseDate.getTime())) return false;
    const diffInHours = (Date.now() - releaseDate.getTime()) / (1000 * 60 * 60);
    return diffInHours > 0 && diffInHours <= 24;
  })();

  const animeReleaseDate = isAnime && midia.data_lancamento_api
    ? new Date(midia.data_lancamento_api)
    : null;
  const isFutureRelease = animeReleaseDate ? animeReleaseDate > new Date() : false;
  const hasNextEpisode = !!nextAiringEpisode;
  const nextEpisodeNumber =
    nextAiringEpisode?.episode ?? (midia as Anime).numero_episodio_atual ?? null;
  const nextEpisodeCardLabel =
    nextAiringEpisode && nextEpisodeNumber
      ? formatNextEpisodeCard(nextAiringEpisode.airingAt, nextEpisodeNumber, countdown)
      : null;

  const userInteraction = userInteractions.find(
    interaction => interaction.midia_id === midia.id && interaction.tipo_midia === type
  );

  const hasReleased = midiaHasReleased(midia);

  const isAdultContent = (midia as any).isAdult === true;
  const filme = type === 'filme' ? (midia as Filme) : null;
  const filmeDestaquePill = filme?.destaque_pill ?? null;
  const animeProgress = !showProgress
    ? null
    : isAnime
      ? resolveAnimeProgress((midia as { status_raw?: string }).status_raw)
      : type === 'serie'
        ? resolveSerieProgress((midia as Serie).status)
        : null;
  // Série só ganha selo "Dublado" quando a dublagem foi confirmada; ausência não quer dizer legendado.
  const serieDubbed = showProgress && type === 'serie' && (midia as Serie).dublagem_info === true;
  const resolvedCardStatus = resolveCardStatus(type, midia, { isNewEpisode });
  // Na aba Animes o selo de situação já diz se está em exibição, e os logos das plataformas
  // já dizem onde assistir; "EM EXIBIÇÃO" e "NO STREAMING" só repetiriam isso.
  const cardStatus =
    animeProgress && (resolvedCardStatus?.variant === 'em_exibicao' || resolvedCardStatus?.variant === 'streaming')
      ? null
      : resolvedCardStatus;
  const platformItems = type === 'jogo' ? platforms : providers;
  const listHighlight =
    isAuthenticated ? getListHighlight(userInteraction?.status) : null;
  const isWeeklyPinned = isAnime && isAuthenticated && animeWeeklyPinIds.includes(midia.id);

  const topAward = midia.premiacoes?.find((a) => a.status === 'vencedor') ?? midia.premiacoes?.[0];
  const showSteamPrice = type === 'jogo' && (hasSteamPriceDisplay(midia) || hasSteamAppId(midia));

  const formatReleaseDate = () => {
    if (midia.ano_lancamento_api && !midia.data_lancamento_confirmada) {
      return `Previsto para ${midia.ano_lancamento_api}`;
    }
    const date = midia.data_lancamento_curada || midia.data_lancamento_api;
    if (!date) return 'Data a confirmar';
    try {
      if (typeof date === 'object' && date !== null && 'year' in date) {
        const dateObj = date as { year: number, month: number, day: number };
        return `${String(dateObj.day).padStart(2, '0')}/${String(dateObj.month).padStart(2, '0')}/${String(dateObj.year).slice(-2)}`;
      }
      return format(parseISO(date as string), 'dd/MM/yy', { locale: ptBR });
    } catch {
      return 'Data inválida';
    }
  };

  const menuActions = [
    { icon: Heart, label: 'Favoritar', action: 'favoritar' as UserAction, active: userInteraction?.status === 'favorito' },
    { icon: Bookmark, label: 'Quero Assistir', action: 'quero_assistir' as UserAction, active: userInteraction?.status === 'quero_assistir' },
    ...(type === 'anime' || type === 'serie' ? [{ icon: Star, label: 'Acompanhando', action: 'acompanhando' as UserAction, active: userInteraction?.status === 'acompanhando' }] : []),
    ...(isAnime && isAuthenticated
      ? [
          {
            icon: Pin,
            label: isWeeklyPinned ? 'Remover da semana' : 'Fixar na semana',
            action: 'toggle_semana_anime' as UserAction,
            active: isWeeklyPinned,
          },
        ]
      : []),
    { icon: Check, label: type === 'jogo' ? 'Já Joguei' : 'Já Assisti', action: (type === 'jogo' ? 'ja_joguei' : 'ja_assisti') as UserAction, active: userInteraction?.status === 'assistido', disabled: !hasReleased },
    { icon: EyeOff, label: 'Não me Interessa', action: 'nao_me_interessa' as UserAction, active: userInteraction?.status === 'oculto' }
  ];

  const handleCardClick = () => {
    openSuperModal(midia, type);
  };

  const handleMenuAction = (action: UserAction, active: boolean) => {
    if ((action === 'ja_assisti' || action === 'ja_joguei') && !hasReleased) return;
    if ((action === 'ja_assisti' || action === 'ja_joguei') && !active) {
      openRatingModal(midia, type, action);
      return;
    }
    onInteraction?.(action, midia, type);
  };

  const cardTitle = midia.titulo_curado || midia.titulo_api;

  const card = (
        <div className="relative group" ref={ref}>
            <div
              className={`relative bg-card rounded-[20px] overflow-hidden cursor-pointer select-none w-full max-w-[210px] mx-auto flex flex-col transition-colors ${
                isFocused
                  ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                  : listHighlight?.borderClass ?? ''
              }`}
              onClick={onClick || handleCardClick}
            >
              <div className="relative w-full aspect-[206/290] rounded-lg overflow-hidden shrink-0">
                <SafeImage
                  src={midia.poster_url_api}
                  alt={midia.titulo_api || 'Imagem da Mídia'}
                  width={206}
                  height={290}
                  sizes="33vw"
                  imageSize="w342"
                  loading={priority ? 'eager' : 'lazy'}
                  priority={priority}
                  className={`object-cover object-center transition-opacity duration-300 group-hover:opacity-90 w-full h-full ${isAdultContent ? 'blur-md hover:blur-none' : ''}`}
                  fallbackLabel="Sem imagem"
                />
                {isWeeklyPinned && !listHighlight && (
                  <span
                    className="absolute top-2 left-2 z-20 rounded-full bg-violet-600/95 text-white p-1.5 shadow-sm"
                    title="Na sua semana"
                    aria-label="Na sua semana"
                  >
                    <Pin className="h-3 w-3" />
                  </span>
                )}
                {topAward && (
                  <div className="absolute top-2 left-2 z-10 max-w-[calc(100%-3rem)]">
                    <AwardIcon
                      award={topAward.nome}
                      status={topAward.status}
                      year={topAward.ano}
                      size={12}
                      className="h-3 w-3"
                    />
                  </div>
                )}
                {showSteamPrice && (
                  <div className="absolute bottom-2 left-2 right-2 z-10">
                    <SteamPriceLabel item={midia} variant="card" />
                  </div>
                )}
                <CardActionMenu
                  title={cardTitle || 'Este título'}
                  actions={menuActions}
                  onAction={handleMenuAction}
                />
              </div>
              <div className="p-3 flex flex-col shrink-0">
                {/* Faixa reservada logo abaixo do pôster. Os selos ficam fora da
                    imagem, menores e com espaço entre eles, para a fileira não desalinhar. */}
                <div className="mb-2 flex h-14 flex-col items-start justify-start gap-1.5 overflow-hidden">
                  {listHighlight && <CardListHighlightPill highlight={listHighlight} />}
                  {type === 'anime' && dubStatus && (
                    <span className={`w-max max-w-full shrink-0 truncate rounded-full px-1.5 py-px text-[8px] font-semibold leading-none sm:text-[9px] ${dubStatus === 'Dublado' ? 'bg-green-200 text-green-800 dark:bg-green-900 dark:text-green-200' : 'bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-300'} transition-colors`}>
                      {dubStatus}
                    </span>
                  )}
                  {serieDubbed && (
                    <span className="w-max max-w-full shrink-0 truncate rounded-full bg-green-200 px-1.5 py-px text-[8px] font-semibold leading-none text-green-800 dark:bg-green-900 dark:text-green-200 sm:text-[9px]">
                      Dublado
                    </span>
                  )}
                  {animeProgress && (
                    <span
                      title={animeProgress.label}
                      data-testid="anime-progress-pill"
                      className={`w-max max-w-full shrink-0 truncate rounded-full border px-1.5 py-px text-[8px] font-semibold leading-none sm:text-[9px] ${animeProgressClassName(animeProgress.variant)}`}
                    >
                      {animeProgress.label}
                    </span>
                  )}
                  {filmeDestaquePill && (
                    <FilmeDestaquePill pill={filmeDestaquePill} />
                  )}
                  {cardStatus && (
                    <CardStatusBadge status={cardStatus} />
                  )}
                </div>
                <div className="flex justify-between items-start mb-1 min-h-[40px] max-h-[40px]">
                  <h3 className="font-bold text-sm sm:text-base line-clamp-2 pr-2 flex-grow orbe-text-primary leading-tight break-words">{cardTitle}</h3>
                  {rating && (
                    <div className="flex items-center gap-1 text-sm shrink-0">
                      <Star className="h-4 w-4 text-yellow-400" />
                      <span className="font-bold">{rating}</span>
                    </div>
                  )}
                </div>
                <div className="h-[22px] mb-1.5 flex items-center overflow-hidden">
                {isEpisodeMedia ? (
                  isFutureRelease ? (
                    <p className="text-xs text-gray-400 truncate">Lançamento: {formatReleaseDate()}</p>
                  ) : hasNextEpisode && nextEpisodeCardLabel ? (
                    <span className="inline-flex max-w-full items-center truncate whitespace-nowrap rounded-full border border-[var(--orbe-block-border)] bg-[var(--orbe-accent)]/10 px-1.5 py-px text-[8px] font-semibold leading-none text-orange-700 dark:text-orange-300 sm:text-[9px]">
                      {nextEpisodeCardLabel}
                    </span>
                  ) : (
                    <p className="text-xs text-gray-400 truncate">Lançamento: {formatReleaseDate()}</p>
                  )
                ) : (
                  <p className="text-xs text-gray-400 truncate">
                    Lançamento: {formatReleaseDate()}
                  </p>
                )}
                </div>
                <div className="mb-1 flex min-h-[22px] max-h-[22px] flex-wrap items-center gap-1.5 overflow-hidden">
                  {genres.slice(0, 2).map(genre => (
                    <span key={genre} className="truncate rounded-full border border-[var(--orbe-accent)]/30 bg-[var(--orbe-accent)]/15 px-1.5 py-px text-[8px] font-semibold text-[var(--orbe-accent)] transition-colors sm:text-[9px]">
                      {genre}
                    </span>
                  ))}
                </div>
                {filme?.saga && (
                  <Link
                    href={`/continuacoes?saga=${filme.saga.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="mb-1 inline-flex max-w-full items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[9px] font-semibold text-primary hover:bg-primary/15 truncate"
                    title={filme.saga.nome}
                  >
                    Saga · {filme.saga.nome}
                  </Link>
                )}
                {/* Altura fixa mesmo sem plataformas, pra não desalinhar os cards vizinhos. */}
                <div className="h-6 flex flex-wrap items-center gap-1.5 shrink-0">
                  {platformItems.map((p) => (
                    <PlatformIcon
                      key={p.name}
                      platform={p.icon}
                      logoPath={'logo_path' in p ? (p.logo_path as string | null | undefined) : undefined}
                      size={PLATFORM_ICON_SIZE_CARD}
                      iconOnly
                      variant="circle"
                      className="h-6 w-6"
                      title={p.name}
                    />
                  ))}
                  {platformItems.length === 0 && cardStatus?.variant === 'em_breve' && (
                    <span className="inline-flex h-6 items-center rounded-full border border-border bg-muted/50 px-2 text-[9px] font-semibold text-muted-foreground">
                      Em breve
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
  );

  if (!canHover) return card;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{card}</TooltipTrigger>
      <TooltipContent side="bottom">
        <p>{cardTitle}</p>
      </TooltipContent>
    </Tooltip>
  );
}));

MidiaCard.displayName = 'MidiaCard';

export default MidiaCard;