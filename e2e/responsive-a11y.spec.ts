import { expect, test } from '@playwright/test'
test('375px full-width themes, labels, keyboard select and dialog focus restoration', async ({
  page
}) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Chọn một ván. Bật cuộc vui.' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  expect(await page.locator('.site-shell').evaluate((el) => el.getBoundingClientRect().width)).toBe(
    375
  )
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Bỏ qua tới nội dung chính' })).toBeFocused()
  const create = page.getByRole('button', { name: 'Tạo phòng', exact: true })
  await create.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  const select = page.getByRole('combobox', { name: 'Trò chơi', exact: true })
  await select.focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(select).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(create).toBeFocused()
  const missing = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll('button')].filter(
      (el) => !el.textContent?.trim() && !el.getAttribute('aria-label')
    ).length,
    images: [...document.querySelectorAll('img')].filter((el) => !el.hasAttribute('alt')).length
  }))
  expect(missing).toEqual({ buttons: 0, images: 0 })
  await page.getByRole('button', { name: 'Chuyển sang giao diện sáng' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  await page.getByRole('button', { name: 'Mở menu tài khoản' }).click()
  await expect(page.getByRole('navigation', { name: 'Tài khoản' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Mở menu tài khoản' })).toBeFocused()
})
