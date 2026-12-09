import type { Prisma } from '@prisma/client';

/** Situação de exibição na aba Séries: finalizada (encerrou ou foi cancelada) ou em andamento. */
export function parseSerieSituacao(raw: unknown): Prisma.SerieWhereInput | null {
  if (raw === 'finalizada') return { status: { in: ['Ended', 'Canceled', 'Cancelled'] } };
  if (raw === 'andamento') return { status: 'Returning Series' };
  return null;
}
