import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { SCHEMA_VERSION } from '../src/migrations'

const base = '/graphing-calc-84/'
const key = (page: Page, id: string) => page.locator('button[data-key="' + id + '"]')
const readout = (page: Page) => page.locator('#readout')

async function tap(page: Page, ...ids: string[]) {
  for (const id of ids) await key(page, id).tap()
}

async function open(page: Page) {
  await page.goto(base)
  await expect(key(page, 'enter')).toBeVisible()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
}

test('exposes all keys and one-shot modifiers to assistive technology and keyboard users',async({page})=>{
  await open(page)
  const pad=page.getByRole('group',{name:'Calculator keys'})
  await expect(pad.getByRole('button')).toHaveCount(50)
  await expect(pad.getByRole('group',{name:'Direction pad'}).getByRole('button')).toHaveCount(4)
  const second=pad.getByRole('button',{name:'Second function',exact:true})
  const alpha=pad.getByRole('button',{name:'Alpha, Second Alpha lock',exact:true})
  await second.press('Enter')
  await expect(second).toHaveAttribute('aria-pressed','true')
  await alpha.press('Enter')
  await expect(second).toHaveAttribute('aria-pressed','false')
  await expect(alpha).toHaveAttribute('aria-pressed','true')
  await alpha.press('Enter')
  await expect(alpha).toHaveAttribute('aria-pressed','false')
  await pad.getByRole('button',{name:/^Negative sign/}).press('Enter')
  await expect(readout(page)).toHaveAttribute('data-input','⁻')
})

test('precache serves a full offline reopen with saved editing state', async ({ page, context }) => {
  const origin = 'http://127.0.0.1:4184'
  const external: string[] = []
  context.on('request', request => {
    if (request.url().startsWith('http') && new URL(request.url()).origin !== origin) {
      external.push(request.url())
    }
  })
  await open(page)
  const manifest = await (await page.request.get(base + 'manifest.json')).json()
  expect(manifest).toMatchObject({
    name: 'Graphing Calc 84', display: 'standalone', orientation: 'any', theme_color: '#1a1a1a',
  })
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512'])
  const links = await page.evaluate(async () => {
    const names = await caches.keys()
    const hits = await Promise.all(names.map(async name => (await (await caches.open(name)).keys()).map(request => request.url)))
    return hits.flat()
  })
  for (const file of ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
    expect(links.some(url => new URL(url).pathname === base + file)).toBe(true)
  }
  expect(links.some(url => new URL(url).pathname.endsWith('.js'))).toBe(true)
  expect(links.some(url => new URL(url).pathname.endsWith('.css'))).toBe(true)

  await tap(page, '5', 'store', 'alpha', 'math', 'enter')
  await context.setOffline(true)
  await page.evaluate(() => {
    // Complete all edits close together so pagehide must flush before the debounce.
    for (const id of ['1', '2', 'add', 'left', 'second', 'delete', 'second']) {
      document.querySelector<HTMLButtonElement>('button[data-key="' + id + '"]')?.click()
    }
  })
  await expect(readout(page)).toHaveAttribute('data-modifier', 'second')
  await page.close()
  const reopened = await context.newPage()
  const response = await reopened.goto(base)
  expect(response?.fromServiceWorker()).toBe(true)
  await expect(key(reopened, 'enter')).toBeVisible()
  await expect(readout(reopened)).toHaveAttribute('data-input', '12+')
  await expect(readout(reopened)).toHaveAttribute('data-answer', '5')
  await expect(readout(reopened)).toHaveAttribute('data-cursor', '2')
  await expect(readout(reopened)).toHaveAttribute('data-insert', 'true')
  await expect(readout(reopened)).toHaveAttribute('data-modifier', 'normal')
  await tap(reopened, 'second', 'enter')
  await expect(readout(reopened)).toHaveAttribute('data-input', '5→A')
  await tap(reopened, 'clear', 'alpha', 'math', 'add', '1', 'enter')
  await expect(readout(reopened)).toHaveAttribute('data-answer', '6')
  expect(external).toEqual([])
})

test('MEM downloads and restores JSON and requires confirmation before a RAM reset', async ({ page }) => {
  await open(page)
  await tap(page, '5', 'store', 'alpha', 'math', 'enter', '1', 'add', 'left', 'second', 'add')
  const download = page.waitForEvent('download')
  await tap(page, '2')
  const file = await download
  expect(file.suggestedFilename()).toBe('graphing-calc-84-backup.json')
  const backup = await readFile(await file.path())
  expect(JSON.parse(backup.toString())).toMatchObject({
    schemaVersion: SCHEMA_VERSION,
    slices: { memory: { ans: '5', variables: { A: '5' } }, home: { input: ['1', '+'], cursor: 1 } },
  })

  await tap(page, '1', '1')
  await expect(readout(page)).toHaveAttribute('data-screen', 'mem')
  await expect(readout(page)).toHaveAttribute('data-answer', '5')
  await tap(page, '1', '2')
  await expect(readout(page)).toHaveAttribute('data-screen', 'home')
  await expect(readout(page)).toHaveAttribute('data-answer', '')
  await tap(page, 'second', 'add')
  const chooser = page.waitForEvent('filechooser')
  await tap(page, '3')
  await (await chooser).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup })
  await expect(readout(page)).toHaveAttribute('data-answer', '5')
  await expect(readout(page)).toHaveAttribute('data-input', '1+')
  await tap(page, 'clear', 'enter')
  await expect(readout(page)).toHaveText(/ERR:SYNTAX/)
  await tap(page, '2', '7', 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '8')
})

test('MEM restores an older backup and reports corrupt files without applying them', async ({ page }) => {
  await open(page)
  await tap(page, '2', 'enter', 'second', 'add')
  const legacy = {
    schemaVersion: 0,
    home: {
      input: ['1', '2', '+'], cursor: 2, insert: true, entries: [['5', '→', 'A']],
      transcript: [{ tokens: ['5', '→', 'A'], result: '5' }], recallIndex: null, selection: null,
    },
    memory: { ans: '5', variables: { A: '5' } },
    screen: { kind: 'home' },
  }
  const legacyChooser = page.waitForEvent('filechooser')
  await tap(page, '3')
  await (await legacyChooser).setFiles({
    name: 'version-0.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)),
  })
  await expect(readout(page)).toHaveAttribute('data-answer', '5')
  await expect(readout(page)).toHaveAttribute('data-entry', 'MATHPRINT')
  await expect(readout(page)).toHaveAttribute('data-input', '12+')
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')
  await expect(readout(page)).toHaveAttribute('data-insert', 'true')

  await tap(page, 'second', 'add')
  const brokenChooser = page.waitForEvent('filechooser')
  await tap(page, '3')
  await (await brokenChooser).setFiles({
    name: 'corrupt.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":1,"slices":'),
  })
  await expect(page.getByText('Could not restore this backup.', { exact: false })).toBeVisible()
  await expect(readout(page)).toHaveAttribute('data-screen', 'mem')
  await expect(readout(page)).toHaveAttribute('data-answer', '5')
  await expect(readout(page)).toHaveAttribute('data-input', '12+')
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')
  await expect(readout(page)).toHaveAttribute('data-insert', 'true')
  await tap(page, 'clear', 'clear', 'alpha', 'math', 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '5')
})

test('small portrait canvas stays 4:3 and arrow keys repeat on hold', async ({ page }) => {
  const start = new Date('2026-01-01T00:00:00Z')
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 1000))
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page)
  const bounds = await page.locator('canvas').boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.width / bounds!.height).toBeCloseTo(4 / 3, 2)
  const screen = await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => ({
    width: canvas.width,
    height: canvas.height,
    dpr: window.devicePixelRatio,
    rendering: getComputedStyle(canvas).imageRendering,
  }))
  expect(screen).toEqual({ width: 320 * screen.dpr, height: 240 * screen.dpr, dpr: 3, rendering: 'pixelated' })
  expect(await page.evaluate(() => document.body.scrollHeight)).toBe(568)
  expect(await page.locator('.calculator button[data-key]').count()).toBe(50)

  await tap(page, '1', '2', '3', '4', '5', '6')
  const arrow = await key(page, 'left').boundingBox()
  expect(arrow).not.toBeNull()
  await page.mouse.move(arrow!.x + arrow!.width / 2, arrow!.y + arrow!.height / 2)
  await page.mouse.down()
  await expect(key(page, 'left')).toHaveClass(/pressed/)
  await expect(readout(page)).toHaveAttribute('data-cursor', '5')
  await page.clock.runFor(399)
  await expect(readout(page)).toHaveAttribute('data-cursor', '5')
  await page.clock.runFor(1)
  await expect(readout(page)).toHaveAttribute('data-cursor', '4')
  await page.clock.runFor(160)
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')
  await page.mouse.up()
  await page.clock.runFor(160)
  await expect(key(page, 'left')).not.toHaveClass(/pressed/)
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')

  await page.setViewportSize({ width: 568, height: 320 })
  await expect(key(page, 'enter')).toBeVisible()
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(key(page, 'enter')).toBeVisible()
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')
})

test('a waiting worker reloads only the tab that accepts the update', async ({ page, context }) => {
  await open(page)
  const other = await context.newPage()
  await open(other)
  await other.evaluate(() => { document.documentElement.dataset.updateProbe = 'open' })
  await tap(page, '1', '2', 'add', 'left', 'second', 'delete')
  await page.evaluate(() => { document.documentElement.dataset.updateProbe = 'open' })

  await page.request.post('/__test/update')
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
  const button = page.getByRole('button', { name: 'Update available – tap to reload' })
  await expect(button).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-update-probe', 'open')
  await expect(readout(page)).toHaveAttribute('data-input', '12+')
  const loaded = page.waitForEvent('load')
  await button.tap()
  await loaded
  await expect(readout(page)).toHaveAttribute('data-input', '12+')
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')
  await expect(readout(page)).toHaveAttribute('data-insert', 'true')
  await expect(page.locator('html')).not.toHaveAttribute('data-update-probe', 'open')
  await expect(other.locator('html')).toHaveAttribute('data-update-probe', 'open')
})
