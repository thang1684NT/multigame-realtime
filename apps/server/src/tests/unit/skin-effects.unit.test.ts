import { expect, it } from 'vitest'
import { skinTheme } from '../../modules/cosmetics/cosmetics.schemas.js'
it('accepts supported effect settings but rejects arbitrary code and invalid durations', () => {
  expect(skinTheme.parse({ captureEffect: 'sakura-blossom', finisherEffect: 'sakura-moonfall', announcementStyle: 'sakura-scroll', announcementMs: 2800, effectIntensity: 1.2 })).toMatchObject({ announcementMs: 2800 })
  for (const input of [{ captureEffect: 'https://example.com/custom.js' }, { script: 'alert(1)' }, { announcementMs: 10000 }, { effectIntensity: 20 }]) expect(skinTheme.safeParse(input).success).toBe(false)
})
