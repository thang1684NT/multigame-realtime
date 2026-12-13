import { describe, expect, it } from 'vitest'
import { RealtimeMetrics } from '../infrastructure/observability/realtime.metrics.js'

describe('bounded realtime observability', () => {
  it('reports full counts, sums and percentiles while bounding samples', () => {
    const metrics = new RealtimeMetrics()
    for (let i = 1; i <= 10000; i++) metrics.observe('ack_server', i, { event: 'chess:move', game: 'CHESS' })
    expect(metrics.snapshot().series).toEqual([expect.objectContaining({ count: 10000, sum: 50005000, max: 10000, p50: 5904, p99: 9919 })])
    metrics.reset()
    expect(metrics.snapshot().series).toEqual([])
  })
  it('never retains account IDs, tokens or arbitrary packet event labels', () => {
    const metrics = new RealtimeMetrics()
    for (let i = 0; i < 1000; i++) metrics.count('incoming_events', 1, { event: 'private-account-' + i, game: 'secret-token-' + i })
    expect(metrics.snapshot().series).toEqual([expect.objectContaining({ event: 'OTHER', game: 'OTHER', count: 1000 })])
    expect(JSON.stringify(metrics.snapshot())).not.toMatch(/private-account|secret-token/)
  })
  it('records failures in timed I/O without swallowing rejection', async () => {
    const metrics = new RealtimeMetrics()
    await expect(metrics.measure('db', {}, () => Promise.reject(new Error('unavailable')))).rejects.toThrow('unavailable')
    expect(metrics.snapshot().series).toEqual([expect.objectContaining({ name: 'db', count: 1 })])
    metrics.startProcessSampling(); metrics.startProcessSampling(); metrics.stopProcessSampling(); metrics.stopProcessSampling()
  })
  it('infers a bounded game label for board game events', () => {
    const metrics = new RealtimeMetrics()
    metrics.observe('packet_middleware', 2, { event: 'chess:move' })
    expect(metrics.snapshot().series[0]).toMatchObject({ event: 'chess:move', game: 'CHESS' })
  })
})
