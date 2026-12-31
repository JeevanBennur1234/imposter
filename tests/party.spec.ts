import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

test('three independent tabs play, reload, vote and replay', async ({ context, page: host }) => {
  const guest = await context.newPage()
  const phone = await context.newPage()
  await phone.setViewportSize({ width: 375, height: 812 })
  await host.goto('/')
  await button(host, 'How to play').click()
  await button(host, 'Got it').click()
  await button(host, 'Create room').click()
  await expect(host.getByRole('alert')).toContainText('display name')
  await host.getByLabel('Display name').fill('Kim')
  await button(host, 'Create room').click()
  await expect(heading(host, 'Room lobby')).toBeVisible()
  if (test.info().config.metadata.live) {
    await expect(host.getByText(/Online game/)).toBeVisible()
    await expect(host.getByText(/Connecting to Realtime/)).toHaveCount(0)
  }
  const code = await host.locator('.ticket b').innerText()
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await button(host, 'Copy invite link').click()
  await expect(host.getByText('Invite link copied')).toBeVisible()
  const invite = await host.evaluate(() => navigator.clipboard.readText())
  expect(new URL(invite).searchParams.get('room')).toBe(code.replace('-', ''))
  for (const [page, name] of [
    [guest, 'Jo'],
    [phone, 'Lee'],
  ] as const) {
    await page.goto(page === guest ? invite : '/?room=' + code)
    await expect(heading(page, 'Join your friends')).toBeVisible()
    await expect(button(page, 'Create room')).toHaveCount(0)
    await expect(page.getByLabel('Room code')).toHaveValue(code)
    await page.getByLabel('Display name').fill(name)
    if (page === guest) await page.getByLabel('Display name').press('Enter')
    else await button(page, 'Join room').click()
    await expect(heading(page, 'Waiting for host')).toBeVisible()
    await button(host, 'Approve ' + name).click()
    await expect(heading(page, 'Room lobby')).toBeVisible()
    await expect(page.locator('.ticket b')).toHaveText(code)
  }
  await expect(button(host, 'Start game')).toBeEnabled()
  await button(host, 'Animals').click()
  await button(host, 'Start game').click()
  const words = []
  const explanations: Record<string, string> = {}
  for (const p of [host, guest, phone]) {
    const reveal = p.getByRole('button', { name: /Tap to reveal/ })
    await expect(reveal).toBeVisible()
    await expect(p.getByTestId('word-meaning')).toHaveCount(0)
    await reveal.click()
    const word = await p.locator('.word b').innerText()
    words.push(word)
    const meaning = p.getByTestId('word-meaning')
    await expect(meaning).toBeVisible()
    await expect(meaning.locator('p')).toHaveCount(2)
    const explanation = await meaning.innerText()
    if (explanations[word]) expect(explanation).toBe(explanations[word])
    explanations[word] = explanation
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await p.getByRole('button', { name: /Tap to hide/ }).click()
    await expect(meaning).toHaveCount(0)
    await reveal.click()
    await expect(meaning).toBeVisible()
    await button(p, 'I’m ready').click()
  }
  expect(new Set(words).size).toBe(2)
  for (const [i, p] of [host, guest, phone].entries()) {
    await expect(heading(p, 'Discussion')).toBeVisible()
    await expect(p.getByTestId('word-meaning')).not.toBeVisible()
    await p.getByText('Show meaning', { exact: true }).click()
    await expect(p.getByTestId('word-meaning')).toHaveText(explanations[words[i]!]!, {
      useInnerText: true,
    })
    await p.getByText('Show meaning', { exact: true }).click()
    await expect(p.getByTestId('word-meaning')).not.toBeVisible()
  }
  await button(host, 'Pause').click()
  await button(host, '+1 min').click()
  await expect(host.getByRole('timer')).toHaveText(/^(04:00|03:5\d)$/)
  await button(host, 'Resume').click()
  await button(host, 'End discussion').click()
  await button(guest, 'Kim').click()
  await expect(guest.getByRole('button', { name: /Your vote/ })).toBeVisible()
  await guest.reload()
  await expect(button(guest, 'Lee')).toBeDisabled()
  await button(host, 'Jo').click()
  await button(phone, 'Kim').click()
  for (const p of [host, guest, phone]) {
    await expect(heading(p, 'Vote breakdown')).toBeVisible()
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await button(host, 'New round').click()
  await expect(guest.getByRole('button', { name: /Tap to reveal/ })).toBeVisible()
  await button(host, 'Start discussion now').click()
  await button(host, 'End discussion').click()
  await button(host, 'Close voting').click()
  await button(host, 'Back to lobby').click()
  await button(host, 'Leave room').click()
  await expect(button(guest, 'Kick Lee')).toBeVisible()
  guest.once('dialog', (dialog) => dialog.accept())
  await button(guest, 'Kick Lee').click()
  await expect(phone.getByRole('alert')).toContainText('no longer')
  await phone.getByLabel('Display name').fill('Lee')
  await phone.getByLabel('Room code').fill(code)
  await button(phone, 'Join').click()
  await expect(heading(phone, 'Waiting for host')).toBeVisible()
  await expect(guest.getByText('Removed earlier')).toBeVisible()
  await button(guest, 'Deny Lee').click()
  await expect(phone.getByRole('alert')).toContainText('declined')
  await button(phone, 'Join').click()
  await expect(heading(phone, 'Waiting for host')).toBeVisible()
  await button(guest, 'Approve Lee').click()
  await expect(heading(phone, 'Room lobby')).toBeVisible()
  for (const player of [guest, phone]) {
    await button(player, 'Leave room').click()
    await expect(button(player, 'Create room')).toBeVisible()
  }
})
