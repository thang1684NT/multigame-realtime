-- The unique index on the same columns also supports room event replay.
DROP INDEX "RoomEvent_namespace_roomCode_sequence_idx";

CREATE INDEX "MatchRecord_startedAt_id_idx" ON "MatchRecord"("startedAt" DESC, "id");

CREATE INDEX "Friendship_highId_idx" ON "Friendship"("highId");

CREATE INDEX "Notification_accountId_readAt_idx" ON "Notification"("accountId", "readAt");

CREATE INDEX "Report_createdAt_id_idx" ON "Report"("createdAt" DESC, "id");
CREATE INDEX "Report_status_createdAt_id_idx" ON "Report"("status", "createdAt" DESC, "id");
CREATE INDEX "Report_targetId_createdAt_id_idx" ON "Report"("targetId", "createdAt" DESC, "id");
