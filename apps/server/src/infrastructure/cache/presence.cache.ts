const connections = new Map<string, Set<string>>()
export function markOnline(accountId: string, socketId: string) {
  const sockets = connections.get(accountId) ?? new Set<string>()
  sockets.add(socketId)
  connections.set(accountId, sockets)
}
export function markOffline(accountId: string, socketId: string) {
  const sockets = connections.get(accountId)
  sockets?.delete(socketId)
  if (!sockets?.size) connections.delete(accountId)
}
export const isOnline = (accountId: string) => Boolean(connections.get(accountId)?.size)
export const onlineAccountIds = () => [...connections.keys()]
