CREATE TABLE "RoomCheckpoint" (
  "namespace" TEXT NOT NULL, "roomCode" TEXT NOT NULL, "sequence" INTEGER NOT NULL,
  "state" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RoomCheckpoint_pkey" PRIMARY KEY ("namespace", "roomCode")
);
CREATE TABLE "RoomEvent" (
  "id" TEXT NOT NULL, "namespace" TEXT NOT NULL, "roomCode" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL, "actorId" TEXT NOT NULL, "actionId" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL, "event" TEXT NOT NULL, "serverTime" TIMESTAMP(3) NOT NULL,
  "delta" JSONB NOT NULL, "response" JSONB NOT NULL, CONSTRAINT "RoomEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RoomEvent_namespace_roomCode_sequence_key" ON "RoomEvent"("namespace", "roomCode", "sequence");
CREATE UNIQUE INDEX "RoomEvent_namespace_actorId_actionId_key" ON "RoomEvent"("namespace", "actorId", "actionId");
CREATE INDEX "RoomEvent_namespace_roomCode_sequence_idx" ON "RoomEvent"("namespace", "roomCode", "sequence");
