import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

const base = '/graphing-calc-84/'
const read = (page: Page) => page.locator('#readout')
const entry = (page: Page) => page.getByRole('textbox', { name: 'Calculator input' })
const key = (page: Page, id: string) => page.locator('button[data-key="' + id + '"]')

async function open(page: Page) {
  await page.goto(base)
  await expect(key(page, 'enter')).toBeVisible()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
}

async function tap(page: Page, ...ids: string[]) {
  for (const id of ids) await key(page, id).tap()
}

async function paste(field: Locator, text: string) {
  await field.evaluate((node, value) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, text)
}

async function touchKey(page: Page, id: string) {
  const cdp = await page.context().newCDPSession(page)
  const box = (await key(page, id).boundingBox())!
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  })
  return async (type: 'touchEnd' | 'touchCancel' = 'touchEnd') => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [] })
    await cdp.detach()
  }
}

test('focuses phone keyboard input, matches the math keypad, and keeps both controls working offline', async ({ page, context }) => {
  await open(page)
  await context.setOffline(true)
  await tap(page, '3', 'store', 'variable', 'enter')
  await tap(page, 'variable', 'power', '2', 'right', 'subtract', '5', 'variable', 'add', '6')
  const keypadInput = await read(page).getAttribute('data-input')
  const keypadCursor = await read(page).getAttribute('data-cursor')
  await tap(page, 'clear')
  await entry(page).tap()
  await expect(entry(page)).toBeFocused()
  await entry(page).pressSequentially('x^2-5x+6')
  await expect(read(page)).toHaveAttribute('data-input', keypadInput!)
  await expect(read(page)).toHaveAttribute('data-cursor', keypadCursor!)
  await entry(page).press('Enter')
  await expect(read(page)).toHaveAttribute('data-answer', '0')
  await entry(page).pressSequentially('sqrt(16)')
  await tap(page, 'add')
  await expect(entry(page)).toBeFocused()
  await entry(page).pressSequentially('2')
  await tap(page, 'enter')
  await expect(read(page)).toHaveAttribute('data-answer', '6')
})

test('pastes roots and pi, preserves a draft offline, and jumps to the unknown text on error', async ({ page, context }) => {
  await open(page)
  await entry(page).tap()
  await paste(entry(page), 'sqrt(16)')
  await entry(page).press('Enter')
  await expect(read(page)).toHaveAttribute('data-answer', '4')
  await paste(entry(page), '2pi')
  await expect(read(page)).toHaveAttribute('data-input', '2π')
  await entry(page).press('Escape')
  await paste(entry(page), '1+oops')
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(read(page)).toHaveAttribute('data-input', '1+oops')
  await entry(page).tap()
  await entry(page).press('Enter')
  await expect(read(page)).toContainText('ERR:SYNTAX')
  await tap(page, '2')
  await expect(read(page)).toHaveAttribute('data-cursor', '2')
  await tap(page, 'delete', '3', 'enter')
  await expect(read(page)).toHaveAttribute('data-answer', '4')
})

test('fits the keypad above the phone keyboard and supports Backspace across keypad input', async ({ page }) => {
  await open(page)
  await tap(page, '1', '2')
  await entry(page).tap()
  await page.evaluate(() => {
    const viewport = window.visualViewport!
    Object.defineProperty(viewport, 'height', { value: 510, configurable: true })
    viewport.dispatchEvent(new Event('resize'))
  })
  await expect(page.locator('.calculator')).toHaveCSS('height', '510px')
  const enter = (await key(page, 'enter').boundingBox())!
  expect(enter.y + enter.height).toBeLessThanOrEqual(510)
  await entry(page).press('Backspace')
  await expect(read(page)).toHaveAttribute('data-input', '1')
  await entry(page).pressSequentially('35')
  await entry(page).press('Backspace')
  await expect(read(page)).toHaveAttribute('data-input', '13')
  await tap(page, 'enter')
  await expect(read(page)).toHaveAttribute('data-answer', '13')
  await page.evaluate(() => {
    const viewport = window.visualViewport!
    Reflect.deleteProperty(viewport, 'height')
    viewport.dispatchEvent(new Event('resize'))
  })
  await expect(page.locator('.calculator')).toHaveCSS('height', '844px')
})

test('triggers square root only at 500 ms, preserves a quick square tap, and cancels an interrupted touch', async ({ page }) => {
  await page.clock.install()
  await open(page)
  const at = await page.evaluate(() => Date.now())
  await page.clock.pauseAt(at + 1_000)
  const lift = await touchKey(page, 'square')
  await expect(key(page, 'square')).toHaveClass(/pressed/)
  await page.clock.fastForward(499)
  await expect(read(page)).toHaveAttribute('data-input', '')
  await page.clock.fastForward(1)
  await expect(read(page)).toHaveAttribute('data-input', '√()')
  await lift()
  await expect(read(page)).toHaveAttribute('data-input', '√()')
  await tap(page, '1', '6', 'enter')
  await expect(read(page)).toHaveAttribute('data-answer', '4')
  await tap(page, '5', 'square', 'enter')
  await expect(read(page)).toHaveAttribute('data-answer', '25')
  const cancel = await touchKey(page, 'square')
  await cancel('touchCancel')
  await page.clock.fastForward(600)
  await expect(read(page)).toHaveAttribute('data-input', '')
})

test('saves disabled long-press across offline reopen and backup, with ON after RAM reset', async ({ page, context }) => {
  await open(page)
  await tap(page, 'mode', ...Array(18).fill('down'), 'right', 'enter', 'second', 'mode')
  await tap(page, 'second', 'add')
  const download = page.waitForEvent('download')
  await tap(page, '2')
  const backup = await readFile(await (await download).path())
  expect(JSON.parse(backup.toString()).slices.modes.longPressSecond).toBe('OFF')
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await tap(page, 'clear', '4')
  const lift = await touchKey(page, 'square')
  await expect(read(page)).toHaveAttribute('data-input', '4²')
  await lift()
  await tap(page, 'enter', 'second', 'add', '1', '2')
  await expect(read(page)).toHaveAttribute('data-answer', '')
  const resetLift = await touchKey(page, 'square')
  await expect(read(page)).toHaveAttribute('data-input', '√()')
  await resetLift()
  await tap(page, 'clear', 'second', 'add')
  const picker = page.waitForEvent('filechooser')
  await tap(page, '3')
  await (await picker).setFiles({ name: 'm12.json', mimeType: 'application/json', buffer: backup })
  await expect(page.locator('#notice')).toContainText('Backup restored')
  await tap(page, 'clear', '4')
  const restoredLift = await touchKey(page, 'square')
  await expect(read(page)).toHaveAttribute('data-input', '4²')
  await restoredLift()
})
