import { expect, test } from '@playwright/test'
import { createRoom, joinRoom } from './helpers'

// A short window is what used to letterbox the board and shift every stroke sideways.
test('ink lands under the pointer and a fast line stays unbroken for guessers', async ({ page, browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
  const [second, third] = await Promise.all(contexts.map((context) => context.newPage()))
  try {
    await page.setViewportSize({ width: 1366, height: 650 })
    const code = await createRoom(page, 'Vẽ đoán chữ', 'Canvas Drawer', 'Pictionary canvas check')
    await joinRoom(second!, code, 'Canvas Guesser A')
    await joinRoom(third!, code, 'Canvas Guesser B')
    await page.getByRole('button', { name: /^Bắt đầu vẽ đoán chữ/ }).click()
    const canvas = page.getByLabel('Bảng vẽ Pictionary')
    await canvas.scrollIntoViewIfNeeded()

    // Where the browser paints the 640x380 bitmap inside the element (object-fit may letterbox it).
    const painted = () => canvas.evaluate((element: HTMLCanvasElement) => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element)
      const width = element.clientWidth, height = element.clientHeight
      const scale = Math.min(width / 640, height / 380)
      const contain = style.objectFit === 'contain'
      const w = contain ? 640 * scale : width, h = contain ? 380 * scale : height
      return { left: rect.left + element.clientLeft + (width - w) / 2, top: rect.top + element.clientTop + (height - h) / 2, width: w, height: h }
    })
    const darkCentre = (from: number, to: number) => canvas.evaluate((element: HTMLCanvasElement, range) => {
      const data = element.getContext('2d')!.getImageData(range[0]!, 0, range[1]! - range[0]!, 380).data
      let x = 0, y = 0, count = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i]! < 128) { x += (i / 4) % (range[1]! - range[0]!); y += Math.floor(i / 4 / (range[1]! - range[0]!)); count++ }
      return count ? { x: range[0]! + x / count + 0.5, y: y / count + 0.5 } : null
    }, [from, to])

    for (const fraction of [0.1, 0.5, 0.9]) {
      const box = await painted()
      const target = { x: box.left + box.width * fraction, y: box.top + box.height * 0.3 }
      await page.mouse.click(target.x, target.y)
      const column = [Math.round(640 * fraction) - 40, Math.round(640 * fraction) + 40] as const
      await expect.poll(() => darkCentre(...column)).not.toBeNull()
      const dot = (await darkCentre(...column))!
      expect(Math.abs(box.left + (dot.x / 640) * box.width - target.x)).toBeLessThanOrEqual(2)
      expect(Math.abs(box.top + (dot.y / 380) * box.height - target.y)).toBeLessThanOrEqual(2)
    }

    const box = await painted()
    const at = (fraction: number) => ({ x: box.left + box.width * fraction, y: box.top + box.height * 0.8 })
    await page.mouse.move(at(0.1).x, at(0.1).y)
    await page.mouse.down()
    for (let step = 1; step <= 40; step++) {
      await page.mouse.move(at(0.1 + 0.02 * step).x, at(0.1).y)
      await page.waitForTimeout(12)
    }
    await page.mouse.up()
    const missing = () => second!.getByLabel('Bảng vẽ Pictionary').evaluate((element: HTMLCanvasElement) => {
      const row = element.getContext('2d')!.getImageData(64, 304, 512, 1).data
      return Array.from({ length: 512 }, (_, x) => row[x * 4]! >= 160).filter(Boolean).length
    })
    await expect.poll(missing).toBeLessThanOrEqual(2)
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})
