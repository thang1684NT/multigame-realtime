type Point = { x: number; y: number }
export type OutgoingStroke = { id: string; color: string; size: number; points: Point[]; fill?: boolean }
/** `carried` counts leading points already delivered: the joint between one batch and the next. */
type Segment = OutgoingStroke & { carried: number }

const INTERVAL_MS = 40
const MAX_BATCH_POINTS = 200 // server limit per draw:stroke

/**
 * Sends a drawing in batches with only one on the wire at a time. The server saves each batch before
 * passing it on, so firing them every 40ms made the delay grow for as long as the pen moved; waiting
 * for the reply lets the next batch carry everything drawn meanwhile.
 */
export function createStrokeSender(send: (stroke: OutgoingStroke) => Promise<unknown>) {
  let queue: Segment[] = []
  let open: Segment | null = null
  let inFlight: Segment | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastSent = 0

  const hasNews = (segment: Segment) => segment.points.length > segment.carried

  function cancelTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  function schedule() {
    if (timer !== null || inFlight || !queue.some(hasNews)) return
    timer = setTimeout(pump, Math.max(0, INTERVAL_MS - (Date.now() - lastSent)))
  }
  function pump() {
    cancelTimer()
    if (inFlight) return
    while (queue[0] && queue[0] !== open && !hasNews(queue[0])) queue.shift()
    const segment = queue[0]
    if (!segment || !hasNews(segment)) return
    const points = segment.points.slice(0, MAX_BATCH_POINTS)
    // The next batch starts where this one ends, otherwise the line breaks between them.
    segment.points = segment.points.slice(points.length - 1)
    segment.carried = 1
    if (segment !== open && !hasNews(segment)) queue.shift()
    inFlight = { ...segment, points }
    lastSent = Date.now()
    void send({ id: segment.id, color: segment.color, size: segment.size, points, ...(segment.fill ? { fill: true } : {}) })
      .catch(() => {
        // The caller reports the failure; resending what was refused would only repeat it.
        queue = []
        open = null
      })
      .finally(() => {
        inFlight = null
        schedule()
      })
  }

  return {
    begin(stroke: Omit<OutgoingStroke, 'points'>, point: Point) {
      open = { ...stroke, points: [point], carried: 0 }
      queue.push(open)
      lastSent = Math.max(lastSent, Date.now())
    },
    add(point: Point) {
      if (!open) return
      open.points.push(point)
      schedule()
    },
    end() {
      open = null
      pump()
    },
    /** Everything the server has not confirmed, to be painted over its copy of the board. */
    unconfirmed(): OutgoingStroke[] {
      return inFlight ? [inFlight, ...queue] : queue
    },
    /** Removes a pen press that never left this device; false if the last one already reached the server. */
    dropUnsentPress() {
      const last = queue.at(-1)
      if (!last || last.carried > 0) return false
      queue.pop()
      return true
    },
    clear() {
      cancelTimer()
      queue = []
      open = null
    }
  }
}
