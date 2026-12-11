-- CreateTable
CREATE TABLE "MatchParticipant" (
    "matchId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,

    CONSTRAINT "MatchParticipant_pkey" PRIMARY KEY ("matchId","accountId")
);

-- CreateTable
CREATE TABLE "PartyMember" (
    "accountId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartyMember_pkey" PRIMARY KEY ("accountId")
);

-- CreateIndex
CREATE INDEX "MatchParticipant_accountId_matchId_idx" ON "MatchParticipant"("accountId", "matchId");

-- CreateIndex
CREATE INDEX "PartyMember_partyId_joinedAt_accountId_idx" ON "PartyMember"("partyId", "joinedAt", "accountId");

-- CreateIndex
CREATE INDEX "MatchRecord_endedAt_id_idx" ON "MatchRecord"("endedAt", "id");

-- AddForeignKey
ALTER TABLE "MatchParticipant" ADD CONSTRAINT "MatchParticipant_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "MatchRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchParticipant" ADD CONSTRAINT "MatchParticipant_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartyMember" ADD CONSTRAINT "PartyMember_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartyMember" ADD CONSTRAINT "PartyMember_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill from the legacy JSON without changing/removing the original evidence.
INSERT INTO "MatchParticipant" ("matchId", "accountId")
SELECT DISTINCT m."id", a."id"
FROM "MatchRecord" m
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(m."participants") = 'array' THEN m."participants" ELSE '[]'::jsonb END) p
JOIN "Account" a ON a."id" = p->>'accountId'
ON CONFLICT DO NOTHING;

-- A user may belong to one party. Resolve legacy duplicates deterministically to
-- the most recently updated party; retain every legacy members JSON for audit.
INSERT INTO "PartyMember" ("accountId", "partyId", "joinedAt")
SELECT "accountId", "partyId", "createdAt" FROM (
  SELECT a."id" AS "accountId", p."id" AS "partyId", p."createdAt",
         row_number() OVER (PARTITION BY a."id" ORDER BY p."updatedAt" DESC, p."id" DESC) AS n
  FROM "Party" p
  CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(p."members") = 'array' THEN p."members" ELSE '[]'::jsonb END) member
  JOIN "Account" a ON a."id" = member
) candidates WHERE n = 1;

UPDATE "Party" p SET "hostId" = (
  SELECT pm."accountId" FROM "PartyMember" pm WHERE pm."partyId" = p."id"
  ORDER BY pm."joinedAt", pm."accountId" LIMIT 1
)
WHERE EXISTS (SELECT 1 FROM "PartyMember" pm WHERE pm."partyId" = p."id")
AND NOT EXISTS (SELECT 1 FROM "PartyMember" pm WHERE pm."partyId" = p."id" AND pm."accountId" = p."hostId");

