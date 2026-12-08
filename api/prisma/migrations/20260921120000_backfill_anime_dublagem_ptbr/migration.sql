-- A coluna "dublagemPtBr" nasceu com DEFAULT false e a migration anterior não preencheu
-- os animes já sincronizados, então todo anime antigo aparecia como "Legendado" mesmo com
-- dublador PT-BR gravado. Liga a coluna para quem já tem esse dublador nos personagens.
UPDATE "Anime" a
SET "dublagemPtBr" = true
WHERE a."dublagemPtBr" = false
  AND EXISTS (
    SELECT 1
    FROM "AnimeCharacter" ac
    JOIN "AnimeCharacterVoiceActor" acva ON acva."animeCharacterId" = ac."id"
    JOIN "Dublador" d ON d."id" = acva."dubladorId"
    WHERE ac."animeId" = a."id"
      AND UPPER(d."language") LIKE '%PORTUGUESE%'
  );
