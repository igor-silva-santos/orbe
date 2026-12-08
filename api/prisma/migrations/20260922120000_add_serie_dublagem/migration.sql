ALTER TABLE "Serie" ADD COLUMN "anilistId" INTEGER;
ALTER TABLE "Serie" ADD COLUMN "dublagemPtBr" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Serie" ADD COLUMN "dublagemVerificadaEm" TIMESTAMP(3);
CREATE INDEX "Serie_dublagemPtBr_idx" ON "Serie"("dublagemPtBr");
