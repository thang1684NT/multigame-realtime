import { expect, test, type Page } from '@playwright/test'
import { choose, createRoom, joinRoom } from './helpers'

test.beforeEach(({ baseURL }) => {
  expect(new URL(baseURL!).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/)
})

function watchErrors(...pages: Page[]) {
  const errors: string[] = []
  for (const page of pages) {
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico'))
        errors.push(message.text())
    })
    page.on('response', response => {
      const path = new URL(response.url()).pathname
      if (response.status() >= 400 && path !== '/favicon.ico') errors.push(`${response.status()} ${path}`)
    })
    page.on('requestfailed', request => {
      const failure = request.failure()?.errorText
      // Navigation and React Query cancel outstanding reads when a view unmounts.
      if (request.method() === 'GET' && failure === 'net::ERR_ABORTED') return
      errors.push(`${request.method()} ${new URL(request.url()).pathname} ${failure}`)
    })
  }
  return errors
}

async function register(page: Page, prefix: string) {
  const username = prefix + Date.now().toString(36)
  await page.goto('/register')
  await page.getByLabel('Username', { exact: true }).fill(username)
  await page.getByLabel('Email', { exact: true }).fill(`${username}@example.test`)
  await page.getByLabel('Tên hiển thị', { exact: true }).fill(username)
  await page.getByLabel('Mật khẩu (ít nhất 10 ký tự)', { exact: true }).fill('Browser-test-password-42')
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { name: 'Chọn một ván. Bật cuộc vui.' })).toBeVisible()
  return username
}

async function checkLayout(page: Page, heading: string) {
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), {
      message: `${page.url()} at ${width}px should fit the viewport`
    }).toBe(0)
  }
}

test('daily check-in credits Xu once, persists on reload and shows missions and profile progress', async ({ page }) => {
  const errors = watchErrors(page)
  await register(page, 'daily')
  await page.goto('/wallet')
  const xuBalance = page.locator('.wallet-balance-card.is-xu strong')
  await expect(xuBalance).toHaveText(/^[\d.]+$/)
  const balance = Number((await xuBalance.innerText()).replaceAll('.', ''))
  const claim = page.getByRole('button', { name: 'Điểm danh ngay', exact: true })
  const gift = page.getByRole('article').filter({ has: claim })
  const dailyGrant = Number((await gift.innerText()).match(/([\d.]+) Xu/)?.[1].replaceAll('.', ''))
  expect(dailyGrant).toBeGreaterThan(0)
  await checkLayout(page, 'Ví của tôi')
  const claimed = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Đã nhận quà hôm nay' }) })
  const dailyEntry = page.getByRole('region', { name: 'Hoạt động gần đây' })
    .getByRole('listitem').filter({ hasText: 'Điểm danh hằng ngày' })
  await claim.click()
  const checkCredit = async () => {
    await expect(claimed.getByRole('button', { name: 'Đã nhận', exact: true })).toBeDisabled()
    await expect(claim).toHaveCount(0)
    await expect(xuBalance).toHaveText((balance + dailyGrant).toLocaleString('vi-VN'))
    await expect(dailyEntry).toHaveCount(1)
    await expect(dailyEntry).toContainText(`+${dailyGrant.toLocaleString('vi-VN')} Xu`)
  }
  await checkCredit()
  await page.reload()
  await checkCredit()
  await expect(page).toHaveURL('/wallet')
  const missions = page.getByRole('region', { name: 'Nhiệm vụ hôm nay' })
  for (const title of ['Khởi động', 'Giành chiến thắng', 'Thử sức'])
    await expect(missions.getByRole('progressbar', { name: title, exact: true })).toBeVisible()
  await checkLayout(page, 'Nhiệm vụ hôm nay')
  await missions.getByRole('link', { name: 'Xem hành trình' }).click()
  await expect(page).toHaveURL('/profile?tab=progress')
  await checkLayout(page, 'Hành trình của bạn')
  await expect(page.getByRole('heading', { name: 'Chưa có trận hoàn thành' })).toBeVisible()
  expect(errors).toEqual([])
})

test('history filters a completed Caro match by game', async ({ page, browser }) => {
  test.setTimeout(60000)
  const context = await browser.newContext()
  try {
    const opponent = await context.newPage()
    const errors = watchErrors(page, opponent)
    const name = await register(page, 'history')
    const code = await createRoom(page, 'Caro', name, `Caro ${name}`)
    await joinRoom(opponent, code, 'Minh Anh')
    await page.getByRole('button', { name: /^Bắt đầu caro/ }).click()
    const first = page.getByRole('button', { name: 'Ô hàng 1 cột 1', exact: true })
    await expect(first).toBeEnabled({ timeout: 10000 })
    await first.focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('button', { name: 'Ô hàng 1 cột 2', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(first).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(opponent.getByRole('button', { name: 'Ô hàng 1 cột 1 (X)', exact: true })).toBeVisible()
    await opponent.getByRole('button', { name: 'Đầu hàng', exact: true }).click()
    await opponent.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Bạn thắng rồi!', exact: true })).toBeVisible()

    await page.goto('/wallet')
    const missions = page.getByRole('region', { name: 'Nhiệm vụ hôm nay' })
    await missions.getByRole('button', { name: 'Nhận 50 Xu · Khởi động' }).click()
    await expect(missions.getByText('Đã nhận 50 Xu')).toBeVisible()
    await page.reload()
    await expect(missions.getByText('Đã nhận 50 Xu')).toBeVisible()
    await expect(missions.getByRole('button', { name: 'Nhận 100 Xu · Giành chiến thắng' })).toBeEnabled()
    await missions.getByRole('link', { name: 'Xem hành trình' }).click()
    await expect(page.getByText('65 XP', { exact: true })).toBeVisible()
    await page.goto('/notifications')
    await page.getByRole('button', { name: /Chưa đọc/ }).click()
    await expect(page.getByText('Thành tích mới: Chiến thắng đầu tiên')).toBeVisible()
    await page.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }).click()
    await expect(page.getByText('Không còn thông báo chưa đọc')).toBeVisible()

    await page.goto('/history')
    const match = page.getByRole('article').filter({ hasText: 'Minh Anh' })
    await expect(match).toContainText('Caro')
    await checkLayout(page, 'Lịch sử trận')
    await choose(page, 'Trò chơi', 'Cờ vua')
    await expect(page.getByRole('heading', { name: 'Không có trận phù hợp' })).toBeVisible()
    await expect(match).toHaveCount(0)
    await choose(page, 'Trò chơi', 'Caro')
    await expect(match.getByRole('button', { name: 'Xem lại', exact: true })).toBeEnabled()
    await match.getByRole('button', { name: 'Xem lại', exact: true }).click()
    await page.getByRole('button', { name: 'Phát', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Phát lại từ đầu' })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})

test('a friend request can be accepted and persists on both accounts', async ({ page, browser }) => {
  const context = await browser.newContext()
  try {
    const recipient = await context.newPage()
    const errors = watchErrors(page, recipient)
    const sender = await register(page, 'sender')
    const friend = await register(recipient, 'friend')
    await page.goto('/friends')
    await page.getByLabel('Tìm người chơi theo username').fill(friend)
    await page.getByRole('button', { name: 'Tìm', exact: true }).click()
    const result = page.getByRole('region', { name: 'Tìm người chơi' })
      .getByRole('listitem').filter({ hasText: `@${friend}` })
    await result.getByRole('button', { name: 'Kết bạn', exact: true }).click()
    await expect(result.getByRole('button', { name: 'Hủy lời mời' })).toBeVisible()

    await recipient.goto('/friends?tab=requests')
    const request = recipient.getByRole('tabpanel').getByRole('listitem').filter({ hasText: `@${sender}` })
    await expect(request).toBeVisible()
    await checkLayout(recipient, 'Bạn bè & đồng đội')
    await request.getByRole('button', { name: 'Chấp nhận' }).click()
    await expect(recipient.getByRole('article', { name: '1 bạn bè', exact: true })).toBeVisible()
    for (const [viewer, other] of [[page, friend], [recipient, sender]] as const) {
      await viewer.goto('/friends')
      const row = viewer.getByRole('tabpanel', { name: /Bạn bè/ }).getByRole('listitem').filter({ hasText: `@${other}` })
      await expect(row.getByRole('button', { name: 'Mời chơi', exact: true })).toBeVisible()
    }
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})
