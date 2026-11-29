import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { contrastRatio, modernLightScreen } from '../src/screen-theme'

const base = '/graphing-calc-84/'
const display = (page: Page) => page.locator('.screen-frame > canvas')

async function press(page: Page, ...ids: string[]) {
  await page.evaluate(keys => {
    for (const key of keys) document.querySelector<HTMLButtonElement>('button[data-key="' + key + '"]')!.click()
  }, ids)
}

async function openLight(page: Page) {
  await page.goto(base)
  await page.locator('[data-key="mode"]').waitFor()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await press(page, 'mode', ...Array(17).fill('down'), 'right', 'right', 'enter', 'second', 'mode')
  await expect(display(page)).toHaveAttribute('data-theme', 'MODERN LIGHT')
  await page.evaluate(async () => { await document.fonts.ready })
}

async function screenshot(page: Page, name: string) {
  const path = process.env.CALC_M17_SCREENSHOTS
  if (path) {
    await mkdir(path, { recursive: true })
    await page.screenshot({ path: join(path, name + '.png'), scale: 'css' })
  }
}

const orientations = [
  { name: 'portrait', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
] as const

for (const { name, width, height } of orientations) {
  test(`Modern Light renders legibly across the calculator in ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openLight(page)
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(228, 235, 244)')
    await expect(display(page)).toHaveCSS('background-color', 'rgb(248, 250, 253)')
    const bounds = await display(page).boundingBox()
    expect(bounds).toBeDefined()
    expect(bounds!.width / bounds!.height).toBeCloseTo(4 / 3, 2)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height)

    const keypad = await page.locator('.keypad').evaluate(root => {
      const hex = (value: string) => '#' + (value.match(/\d+/gu) ?? []).slice(0, 3)
        .map(n => Number(n).toString(16).padStart(2, '0')).join('')
      const bg = hex(getComputedStyle(document.documentElement).backgroundColor)
      const ink = Array.from(root.querySelectorAll<HTMLElement>('.cap, .legends span'))
        .filter(element => !!element.textContent).map(element => {
          const style = getComputedStyle(element), box = element.getBoundingClientRect()
          const key = element.closest('button')!.getBoundingClientRect()
          return { label: element.textContent, text: hex(style.color),
            paper: element.classList.contains('cap') ? hex(style.backgroundColor) : bg,
            inBounds: box.left >= key.left - 1 && box.right <= key.right + 1 &&
              key.left >= 0 && key.top >= 0 && key.bottom <= innerHeight && key.right <= innerWidth }
        })
      return { ink, scroll: document.documentElement.scrollHeight > innerHeight }
    })
    expect(keypad.scroll).toBe(false)
    for (const { label, text, paper, inBounds } of keypad.ink) {
      expect(inBounds, label ?? '').toBe(true)
      expect(contrastRatio(text, paper), label ?? '').toBeGreaterThanOrEqual(4.5)
    }

    await press(page, 'alpha', 'y-equations', '1', '1', 'down', '2', 'right', 'enter',
      '3', 'power', '3', 'right', 'enter')
    await expect(page.locator('#readout')).toHaveAttribute('data-answer', '27')
    await screenshot(page, name + '-home')
    await press(page, 'math')
    await screenshot(page, name + '-math')
    await press(page, 'second', 'mode', 'mode', ...Array(17).fill('down'))
    await screenshot(page, name + '-mode')
    await press(page, 'second', 'mode', '1', 'add', 'enter')
    await expect(page.locator('#readout')).toHaveText(/ERR:SYNTAX/)
    await screenshot(page, name + '-error')
    await press(page, '1', 'y-equations', 'variable', 'square', 'graph',
      'second', 'zoom', 'down', 'down', 'right', 'right', 'enter', 'graph')
    await expect(display(page)).toHaveAttribute('data-graph-resolution', 'full')
    const pixels = await display(page).evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext('2d')!
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data
      const colors = new Set<string>()
      for (let index = 0; index < data.length; index += 4) {
        colors.add('#' + [data[index], data[index + 1], data[index + 2]]
          .map(value => value.toString(16).padStart(2, '0')).join('').toUpperCase())
      }
      return [...colors]
    })
    expect(pixels).toEqual(expect.arrayContaining([modernLightScreen.background, modernLightScreen.curves[0]]))
    await screenshot(page, name + '-graph')

    await press(page, 'second', 'mode', 'second', 'add', '8')
    const share = page.getByRole('dialog', { name: 'Share as PNG' })
    await share.getByRole('radio', { name: 'Graph' }).check()
    await expect(share.getByRole('img', { name: 'PNG preview' })).toBeVisible()
    await share.getByRole('img').evaluate((picture: HTMLImageElement) => picture.decode())
    const dialogBounds = (await share.boundingBox())!
    expect(dialogBounds.y + dialogBounds.height).toBeLessThanOrEqual(height)
    expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(width)
    const tone = await share.evaluate(node => {
      const hex = (value: string) => '#' + (value.match(/\d+/gu) ?? []).slice(0, 3)
        .map(n => Number(n).toString(16).padStart(2, '0')).join('')
      const paper = hex(getComputedStyle(node).backgroundColor)
      return [...node.querySelectorAll('label, button:not([hidden])')].map(text => {
        const style = getComputedStyle(text)
        return [hex(style.color), text.tagName === 'BUTTON' ? hex(style.backgroundColor) : paper]
      })
    })
    for (const [text, paper] of tone) expect(contrastRatio(text, paper)).toBeGreaterThanOrEqual(4.5)
    await screenshot(page, name + '-share')
  })
}

test('restores Modern Light and its keypad offline from saved state and a backup', async ({ page, context }) => {
  await openLight(page)
  await page.waitForFunction(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('graphing-calc-84')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const request = db.transaction('data').objectStore('data').get('snapshot')
        request.onsuccess = () => resolve(request.result?.slices?.modes?.screenTheme === 'MODERN LIGHT')
        request.onerror = () => reject(request.error)
      })
    } finally { db.close() }
  })
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(display(page)).toHaveAttribute('data-theme', 'MODERN LIGHT')
  await expect(page.locator('[data-key="7"] .cap')).toHaveCSS('background-color', 'rgb(251, 253, 255)')
  await press(page, 'second', 'add')
  const download = page.waitForEvent('download')
  await press(page, '2')
  const backup = await readFile(await (await download).path())
  expect(JSON.parse(backup.toString()).slices.modes.screenTheme).toBe('MODERN LIGHT')
  await press(page, '1', '2')
  await expect(display(page)).toHaveAttribute('data-theme', 'MODERN')
  await press(page, 'second', 'add')
  const picker = page.waitForEvent('filechooser')
  await press(page, '3')
  await (await picker).setFiles({ name: 'light.json', mimeType: 'application/json', buffer: backup })
  await expect(display(page)).toHaveAttribute('data-theme', 'MODERN LIGHT')
})
