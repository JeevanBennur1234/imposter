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
    await expect(player.getByRole('heading', { name: 'Waiting for host' })).toBeVisible()
    await page.getByRole('button', { name: 'Approve ' + name }).click()
    await expect(player.getByRole('heading', { name: 'Room lobby' })).toBeVisible()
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
  // A longer recording exposes metadata and playback-clock drift.
  await expect(page.getByRole('timer')).toContainText(/[5-9] \/ 60s/)
  await page.getByLabel('Stop recording').click()
  await page.getByLabel('Send voice message').click()
  expect(await stopped()).toBe(true)
  const voice = phone.getByTestId('voice-player')
  const slider = voice.getByRole('slider', { name: 'Voice playback position' })
  const playButton = voice.getByRole('button', { name: 'Play voice message' })
  await expect(playButton).toBeVisible()
  const buttonBox = await playButton.boundingBox()
  await expect(slider).toHaveValue('0')
  await playButton.click()
  const pauseButton = voice.getByRole('button', { name: 'Pause voice message' })
  await expect(pauseButton).toBeVisible()
  const snapshot = () =>
    voice.evaluate((el) => {
      const audio = el.querySelector('audio')!
      const range = el.querySelector<HTMLInputElement>('input[type=range]')!
      return {
        audio: audio.currentTime,
        duration: audio.duration,
        thumb: range.valueAsNumber,
        total: Number(range.max),
        paused: audio.paused,
      }
    })
  await expect.poll(async () => (await snapshot()).audio).toBeGreaterThan(0.5)
  await expect
    .poll(async () => {
      const q = await snapshot()
      return Math.abs(q.thumb - q.audio)
    })
    .toBeLessThan(0.15)
  const during = await snapshot()
  expect(during.thumb / during.total).toBeLessThan(0.5)
  expect((await pauseButton.boundingBox())?.x).toBeCloseTo(buttonBox!.x, 0)
  expect((await pauseButton.boundingBox())?.width).toBeCloseTo(buttonBox!.width, 0)
  await pauseButton.click()
  const resume = voice.getByRole('button', { name: 'Resume voice message' })
  await expect(resume).toBeVisible()
  const paused = await snapshot()
  expect(paused.paused).toBe(true)
  await phone.waitForTimeout(400)
  const still = await snapshot()
  expect(still.audio).toBeCloseTo(paused.audio, 2)
  expect(still.thumb).toBeCloseTo(paused.thumb, 2)
  await resume.click()
  await expect(pauseButton).toBeVisible()
  await expect.poll(async () => (await snapshot()).audio).toBeGreaterThan(paused.audio + 0.4)
  await expect
    .poll(async () => {
      const q = await snapshot()
      return Math.abs(q.thumb - q.audio)
    })
    .toBeLessThan(0.15)
  await expect(slider).toBeEnabled()
  await pauseButton.click()
  const track = await slider.boundingBox()
  await slider.click({ position: { x: Math.floor(track!.width * 0.8), y: track!.height / 2 } })
  await expect
    .poll(async () => {
      const q = await snapshot()
      return q.audio / q.total
    })
    .toBeGreaterThan(0.65)
  await expect
    .poll(async () => {
      const q = await snapshot()
      return Math.abs(q.thumb - q.audio)
    })
    .toBeLessThan(0.15)
  await resume.click()
  const replay = voice.getByRole('button', { name: 'Replay voice message' })
  await expect(replay).toBeVisible({ timeout: 15000 })
  const ended = await snapshot()
  expect(ended.thumb).toBeCloseTo(ended.total, 1)
  await replay.click()
  await expect(pauseButton).toBeVisible()
  expect((await snapshot()).audio).toBeLessThan(1)
  await pauseButton.click()
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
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
