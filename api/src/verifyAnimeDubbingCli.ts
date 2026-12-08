import './loadEnv';

import { prisma } from './clients';
import { logger } from './logger';
import { verifyAnimeDubbing } from './animeDubbingVerify';

const numberArg = (name: string): number | undefined => {
  const raw = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  const value = raw ? parseInt(raw.split('=')[1], 10) : NaN;
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

async function main() {
  const scope = process.argv.includes('--all') ? 'all' : 'recent';
  const result = await verifyAnimeDubbing({
    scope,
    limit: numberArg('limit') ?? (scope === 'all' ? 1000 : 150),
    maxPages: numberArg('max-pages'),
  });
  logger.info(`Resultado: ${JSON.stringify(result)}`);
}

main()
  .catch((error) => {
    logger.error(`Erro na verificação de dublagem: ${error}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
