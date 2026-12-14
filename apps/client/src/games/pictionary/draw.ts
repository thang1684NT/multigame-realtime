import type { DrawStroke } from '@multigame/contracts'

/** The bitmap every board and thumbnail draws on; stroke points are fractions of it. */
export const CANVAS_WIDTH = 640
export const CANVAS_HEIGHT = 380

/** How different two pixels may be and still count as the same area; covers softened line edges. */
const FILL_TOLERANCE = 150

function floodFill(ctx: CanvasRenderingContext2D, point: { x: number; y: number }, color: string) {
  const image = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  const data = image.data
  const startX = Math.min(CANVAS_WIDTH - 1, Math.floor(point.x * CANVAS_WIDTH))
  const startY = Math.min(CANVAS_HEIGHT - 1, Math.floor(point.y * CANVAS_HEIGHT))
  const start = (startY * CANVAS_WIDTH + startX) * 4
  const from = [data[start]!, data[start + 1]!, data[start + 2]!] as const
  const to = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  const filled = new Uint8Array(CANVAS_WIDTH * CANVAS_HEIGHT)
  const matches = (pixel: number) =>
    !filled[pixel] &&
    Math.abs(data[pixel * 4]! - from[0]) + Math.abs(data[pixel * 4 + 1]! - from[1]) + Math.abs(data[pixel * 4 + 2]! - from[2]) <= FILL_TOLERANCE

  const stack = [startY * CANVAS_WIDTH + startX]
  while (stack.length) {
    const pixel = stack.pop()!
    if (!matches(pixel)) continue
    filled[pixel] = 1
    data.set([to[0]!, to[1]!, to[2]!, 255], pixel * 4)
    const x = pixel % CANVAS_WIDTH
    if (x > 0) stack.push(pixel - 1)
    if (x < CANVAS_WIDTH - 1) stack.push(pixel + 1)
    if (pixel >= CANVAS_WIDTH) stack.push(pixel - CANVAS_WIDTH)
    if (pixel < CANVAS_WIDTH * (CANVAS_HEIGHT - 1)) stack.push(pixel + CANVAS_WIDTH)
  }
  ctx.putImageData(image, 0, 0)
}

export function drawStrokeOnContext(ctx: CanvasRenderingContext2D, stroke: DrawStroke) {
  if (stroke.points.length === 0) return
  if (stroke.fill) {
    floodFill(ctx, stroke.points[0]!, stroke.color)
    return
  }
  ctx.save()
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (stroke.points.length === 1) {
    const pt = stroke.points[0]!
    ctx.beginPath()
    ctx.arc(pt.x * CANVAS_WIDTH, pt.y * CANVAS_HEIGHT, stroke.size / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  ctx.beginPath()
  ctx.moveTo(stroke.points[0]!.x * CANVAS_WIDTH, stroke.points[0]!.y * CANVAS_HEIGHT)
  for (const point of stroke.points.slice(1)) ctx.lineTo(point.x * CANVAS_WIDTH, point.y * CANVAS_HEIGHT)
  ctx.stroke()
  ctx.restore()
}

export function paintDrawing(ctx: CanvasRenderingContext2D, strokes: DrawStroke[]) {
  // Paper is white in every theme, like the ink palette: this is drawing data, not UI colour.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  for (const stroke of strokes) drawStrokeOnContext(ctx, stroke)
}
