import { test, expect } from '@playwright/test'

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})
test('chat survives phase changes, retries text once and plays microphone audio', async ({
  context,
  page,
}) => {
  test.skip(!!test.info().config.metadata.live, 'Only use fake media with the local server.')
  await page.goto('/')
  await page.getByLabel('Display name').fill('Kim')
  await page.getByRole('button', { name: 'Create room' }).click()
  await expect(page.locator('.ticket b')).toBeVisible()
  const code = await page.locator('.ticket b').innerText()
  await page.getByRole('button', { name: 'Chat' }).click()
  const message = '<b>hello</b>'
  const field = page.getByRole('textbox', { name: 'Message' })
  await field.fill(message)
  let failed = false
  await page.route('**/__chat', async (route) => {
    if (!failed && route.request().postDataJSON().command.action === 'send') {
      failed = true
      await route.abort()
    } else await route.continue()
  })
  await field.press('Enter')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('log').locator('article')).toHaveCount(1)
  await expect(page.getByRole('log').locator('article')).toContainText(message)
  await expect(page.getByText('Sending…')).toHaveCount(0)
  const phone = await context.newPage()
  await phone.setViewportSize({ width: 360, height: 760 })
  for (const [player, name] of [
    [phone, 'Jo'],
    [await context.newPage(), 'Lee'],
  ] as const) {
    await player.goto('/?room=' + code)
    await player.getByLabel('Display name').fill(name)
    await player.getByRole('button', { name: 'Join room', exact: true }).click()
  }
  await phone.getByRole('button', { name: /Chat.*1 unread/ }).click()
  await expect(phone.getByRole('log')).toContainText(message)
  await expect(phone.getByRole('log').locator('b')).toHaveCount(0)
  await expect(phone.getByRole('button', { name: 'Leave room' })).toBeEnabled()
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.evaluate(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await get(constraints)
      Object.assign(window, { recordedStream: stream })
      return stream
    }
  })
  const stopped = () =>
    page.evaluate(() =>
      (window as Window & { recordedStream?: MediaStream }).recordedStream
        ?.getTracks()
        .every((t) => t.readyState === 'ended'),
    )
  await page.getByLabel('Record voice message').click()
  await expect(page.getByRole('timer')).toContainText(/\d*[1-9] \/ 60s/)
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.getByRole('button', { name: /Tap to reveal/ })).toBeVisible()
  await page.getByLabel('Stop recording').click()
  await page.getByLabel('Send voice message').click()
  expect(await stopped()).toBe(true)
  await expect(phone.getByRole('button', { name: /Play voice/ })).toBeVisible()
  await phone.getByRole('button', { name: /Play voice/ }).click()
  await expect
    .poll(() => phone.locator('audio').evaluate((audio) => (audio as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0)
  await page.getByLabel('Record voice message').click()
  await page.getByLabel('Stop recording').waitFor()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(await stopped()).toBe(true)
  await expect(page.getByRole('log').locator('article')).toHaveCount(2)
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('denied', 'NotAllowedError')
    }
  })
  await page.getByLabel('Record voice message').click()
  await expect(page.getByRole('alert')).toContainText('access denied')
  await page.evaluate(() => {
    MediaRecorder.isTypeSupported = () => false
  })
  await page.getByLabel('Record voice message').click()
  await expect(page.getByRole('alert')).toContainText('supported browser')
})
