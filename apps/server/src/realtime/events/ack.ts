export function sendAck(ack: unknown, result: unknown) {
  if (typeof ack === 'function') ack(result)
}
