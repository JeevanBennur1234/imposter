import { test, expect } from '@playwright/test'

test('copied invitations join exactly one room and every member can chat', async ({
  browser,
  context,
  page: host,
}) => {
  const guestContext = await browser.newContext()
  const phoneContext = await browser.newContext({ viewport: { width: 360, height: 760 } })
  const guest = await guestContext.newPage()
  const phone = await phoneContext.newPage()
  const pages = [host, guest, phone]
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await host.goto('/')
    await host.getByLabel('Display name').fill('InviteHost')
    await host.getByRole('button', { name: 'Create room', exact: true }).click()
    const ticket = host.locator('.ticket b')
    await expect(ticket).toBeVisible()
    const code = await ticket.innerText()
    await host.getByRole('button', { name: 'Copy invite link' }).click()
    await expect(host.getByText('Invite link copied')).toBeVisible()
    const link = await host.evaluate(() => navigator.clipboard.readText())
    expect(new URL(link).searchParams.get('room')).toBe(code.replace('-', ''))

    await guest.goto(link)
    await expect(guest.getByRole('heading', { name: 'Join your friends' })).toBeVisible()
    await guest.getByRole('button', { name: 'Back to home' }).click()
    await expect(guest.getByRole('button', { name: 'Create room' })).toBeVisible()
    await expect(guest.getByLabel('Room code')).toHaveValue('')
    expect(new URL(guest.url()).searchParams.has('room')).toBe(false)

    for (const [page, name] of [
      [guest, 'InviteGuest'],
      [phone, 'InvitePhone'],
    ] as const) {
      await page.goto(link)
      await expect(page.getByRole('button', { name: 'Create room' })).toHaveCount(0)
      await expect(page.getByLabel('Room code')).toHaveValue(code)
      await expect(page.getByLabel('Room code')).not.toBeEditable()
      await page.getByLabel('Display name').fill(name)
      if (page === phone) await page.getByLabel('Display name').press('Enter')
      else await page.getByRole('button', { name: 'Join room' }).click()
      await expect(page.getByRole('heading', { name: 'Waiting for host' })).toBeVisible()
      await host.getByRole('button', { name: 'Approve ' + name }).click()
      await expect(page.locator('.ticket b')).toHaveText(code)
    }

    for (const page of pages) {
      await expect(page.getByText('InviteHost', { exact: true })).toBeVisible()
      await expect(page.getByText('InviteGuest', { exact: true })).toBeVisible()
      await expect(page.getByText('InvitePhone', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: /^Chat/ }).click()
    }
    const messages = ['Hello from host', 'Hello from guest', 'Hello from phone']
    for (const [i, page] of pages.entries()) {
      const field = page.getByRole('textbox', { name: 'Message' })
      await field.fill(messages[i]!)
      await field.press('Enter')
      for (const viewer of pages) await expect(viewer.getByRole('log')).toContainText(messages[i]!)
    }
    for (const page of pages) {
      await expect(page.getByRole('log').locator('article')).toHaveCount(3)
      await expect(page.getByText(/Failed ·/)).toHaveCount(0)
    }

    await guest.reload()
    await expect(guest.locator('.ticket b')).toHaveText(code)
    await guest.getByRole('button', { name: /^Chat/ }).click()
    for (const message of messages) await expect(guest.getByRole('log')).toContainText(message)

    for (const page of [phone, guest, host]) {
      await page.getByRole('button', { name: 'Close chat' }).click()
      await page.getByRole('button', { name: 'Leave room' }).click()
      await expect(page.getByRole('button', { name: 'Create room' })).toBeVisible()
      await expect(page.getByLabel('Room code')).toHaveValue('')
    }

    // A stale copied invite must not create a replacement room.
    await guest.goto(link)
    await guest.getByLabel('Display name').fill('LateGuest')
    await guest.getByRole('button', { name: 'Join room' }).click()
    await expect(guest.getByRole('alert')).toContainText(/Room not found|Room expired/)
    await expect(guest.getByRole('button', { name: 'Join room' })).toBeVisible()
    await expect(guest.getByRole('button', { name: 'Create room' })).toHaveCount(0)
    await expect(guest.getByLabel('Room code')).toHaveValue(code)
  } finally {
    await guestContext.close()
    await phoneContext.close()
  }
})
