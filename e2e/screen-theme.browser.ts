import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { SCHEMA_VERSION } from '../src/migrations'

const base = '/graphing-calc-84/'
const press = async (page: Page, ...ids: string[]) => {
  await page.evaluate(keys => {
    for (const id of keys) document.querySelector<HTMLButtonElement>('button[data-key="' + id + '"]')!.click()
  }, ids)
}

async function open(page: Page) {
  await page.goto(base)
  await expect(page.locator('button[data-key="enter"]')).toBeVisible()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await page.evaluate(() => document.fonts.ready)
}

function colorIn(page: Page, color: string, area: [number, number, number, number]) {
  return page.locator('canvas').evaluate((canvas: HTMLCanvasElement, { color, area }) => {
    const [x, y, width, height] = area
    const sx = canvas.width / 320, sy = canvas.height / 240
    const data = canvas.getContext('2d')!.getImageData(x * sx, y * sy, width * sx, height * sy).data
    const rgb = [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16))
    for (let i = 0; i < data.length; i += 4) {
      if (rgb.every((channel, offset) => channel === data[i + offset])) return true
    }
    return false
  }, { color, area })
}

test('renders the Modern display, editor highlights, errors, and a high-DPI graph in both orientations', async ({ page }) => {
  await open(page)
  const canvas = page.locator('canvas')
  const readout = page.locator('#readout')
  await expect(canvas).toHaveAttribute('data-theme', 'MODERN')
  await expect(canvas).toHaveCSS('border-radius', '16px')
  await expect(canvas).toHaveCSS('border-top-color', 'rgb(38, 42, 49)')
  await press(page, 'alpha', 'y-equations', '1', '1', 'down', '2', 'right', 'enter')
  await expect(readout).toHaveAttribute('data-answer', '1/2')
  await press(page, '3', 'power', '3', 'right', 'enter', 'second')
  await expect(readout).toHaveAttribute('data-answer', '27')
  expect(await colorIn(page, '#FFFFFF', [250, 36, 58, 165])).toBe(true)
  expect(await colorIn(page, '#C9CED6', [15, 36, 50, 165])).toBe(true)
  expect(await colorIn(page, '#4AA3DF', [15, 140, 38, 75])).toBe(true)
  expect(await colorIn(page, '#23262D', [80, 36, 200, 165])).toBe(true)
  await press(page, 'second', 'math')
  expect(await colorIn(page, '#4AA3DF', [15, 26, 38, 3])).toBe(true)
  expect(await colorIn(page, '#4AA3DF', [11, 39, 3, 13])).toBe(true)
  expect(await colorIn(page, '#1C3040', [260, 39, 20, 13])).toBe(true)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(readout).toHaveAttribute('data-screen', 'menu')
  expect(await colorIn(page, '#4AA3DF', [11, 39, 3, 13])).toBe(true)
  await press(page, 'second', 'mode', 'mode')
  expect(await colorIn(page, '#4AA3DF', [11, 78, 3, 25])).toBe(true)
  await press(page, 'second', 'mode', '1', 'add', 'enter')
  await expect(readout).toHaveText(/ERR:SYNTAX/)
  expect(await colorIn(page, '#FF6B6B', [18, 38, 150, 24])).toBe(true)
  await press(page, '1', 'y-equations', 'variable', 'square', 'graph',
    'second', 'zoom', 'down', 'down', 'right', 'right', 'enter', 'graph')
  await expect(canvas).toHaveAttribute('data-graph-resolution', 'full')
  expect(await colorIn(page, '#3A3F48', [130, 45, 40, 25])).toBe(true)
  expect(await colorIn(page, '#1E2127', [60, 65, 45, 45])).toBe(true)
  expect(await colorIn(page, '#72B9FF', [15, 45, 290, 140])).toBe(true)
  const backing = await canvas.evaluate((node: HTMLCanvasElement) => ({
    width: node.width,
    expected: Math.round((node.getBoundingClientRect().width - node.clientLeft * 2) * devicePixelRatio),
  }))
  expect(backing.width).toBe(backing.expected)
})

test('precaches the local tabular Inter font and offers the saved LCD theme offline and in backups', async ({ page, context }) => {
  await open(page)
  const canvas = page.locator('canvas')
  await press(page, 'mode', ...Array(17).fill('down'), 'right', 'enter', 'second', 'mode', '5', 'enter')
  await expect(canvas).toHaveAttribute('data-theme', 'CLASSIC LCD')
  await expect(canvas).toHaveCSS('background-color', 'rgb(202, 211, 182)')
  await press(page, 'second', 'add')
  const download = page.waitForEvent('download')
  await press(page, '2')
  const backup = await readFile(await (await download).path())
  expect(JSON.parse(backup.toString())).toMatchObject({
    schemaVersion: SCHEMA_VERSION, slices: { modes: { screenTheme: 'CLASSIC LCD' } },
  })
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(canvas).toHaveAttribute('data-theme', 'CLASSIC LCD')
  await press(page, 'second', 'add', '1', '2')
  await expect(canvas).toHaveAttribute('data-theme', 'MODERN')
  const font = await page.evaluate(async () => {
    const cached = (await Promise.all((await caches.keys()).map(async name => (await caches.open(name)).keys()))).flat()
    const faces = await document.fonts.load('600 24px "Calc Inter"')
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.font = '600 24px "Calc Inter"'
    return { faces: faces.length, widths: new Set(Array.from('0123456789', digit => ctx.measureText(digit).width)).size,
      cached: cached.some(request => new URL(request.url).pathname.endsWith('/fonts/InterVariable.woff2')) }
  })
  expect(font).toEqual({ faces: 1, widths: 1, cached: true })
  await press(page, 'second', 'add')
  const picker = page.waitForEvent('filechooser')
  await press(page, '3')
  await (await picker).setFiles({ name: 'calculator.json', mimeType: 'application/json', buffer: backup })
  await expect(canvas).toHaveAttribute('data-theme', 'CLASSIC LCD')
  await expect(page.locator('#readout')).toHaveAttribute('data-answer', '5')
})

test('renders the current modes, CAS chip, and modifier badges on the home screen', async ({ page }) => {
  await page.addInitScript(() => {
    const label = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (['2nd', 'A', 'CAS', 'RADIAN · REAL · MATHPRINT'].includes(text)) {
        this.canvas.setAttribute('data-painted-' + text.replace('RADIAN · REAL · MATHPRINT', 'modes').toLowerCase(), 'true')
      }
      if (maxWidth === undefined) label.call(this, text, x, y)
      else label.call(this, text, x, y, maxWidth)
    }
  })
  await open(page)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-painted-modes', 'true')
  await expect(canvas).not.toHaveAttribute('data-painted-cas', 'true')
  await press(page, 'second', 'second', 'alpha')
  await expect(canvas).toHaveAttribute('data-painted-2nd', 'true')
  await expect(canvas).toHaveAttribute('data-painted-a', 'true')
  await press(page, 'alpha', 'mode', ...Array(13).fill('down'), 'right', 'enter', 'second', 'mode')
  await expect(canvas).toHaveAttribute('data-painted-cas', 'true')
})
