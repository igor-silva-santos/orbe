import { prisma } from './clients';
import { logger } from './logger';

/**
 * Colunas que o código novo lê em toda consulta (o Prisma seleciona todas). Em produção a API
 * sobe por Docker (`node dist/index.js`) sem rodar `prisma migrate deploy`, então um deploy
 * com coluna nova derrubava a rota inteira (500) até alguém aplicar a migration à mão.
 * Os comandos são idempotentes e equivalentes às migrations; o `migrate deploy` continua válido.
 */
export const RUNTIME_SCHEMA_STATEMENTS: string[] = [
  'ALTER TABLE "Anime" ADD COLUMN IF NOT EXISTS "dublagemVerificadaEm" TIMESTAMP(3)',
  'ALTER TABLE "Serie" ADD COLUMN IF NOT EXISTS "anilistId" INTEGER',
  'ALTER TABLE "Serie" ADD COLUMN IF NOT EXISTS "dublagemPtBr" BOOLEAN NOT NULL DEFAULT false',
  'ALTER TABLE "Serie" ADD COLUMN IF NOT EXISTS "dublagemVerificadaEm" TIMESTAMP(3)',
  'CREATE INDEX IF NOT EXISTS "Serie_dublagemPtBr_idx" ON "Serie"("dublagemPtBr")',
];

export async function ensureRuntimeSchema(timeoutMs = 20_000): Promise<void> {
  const run = async () => {
    for (const statement of RUNTIME_SCHEMA_STATEMENTS) {
      await prisma.$executeRawUnsafe(statement);
    }
  };
  try {
    await Promise.race([
      run(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    logger.info('Schema de runtime conferido (colunas necessárias presentes).');
  } catch (error) {
    logger.error(`Não foi possível conferir o schema no boot — aplique as migrations pendentes: ${error}`);
  }
}
