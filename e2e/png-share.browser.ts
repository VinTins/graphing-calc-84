import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const base = '/graphing-calc-84/'
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Share as PNG' })
const display = (page: Page) => page.locator('.screen-frame > canvas')

async function open(page: Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
}

async function press(page: Page, ...keys: string[]) {
  await page.evaluate(keys => {
    for (const key of keys) document.querySelector<HTMLButtonElement>('button[data-key="' + key + '"]')!.click()
  }, keys)
}

async function download(page: Page, kind: 'screen' | 'calculation' | 'graph') {
  const started = page.waitForEvent('download')
  await dialog(page).getByRole('button', { name: 'Download PNG' }).tap()
  const saved = await started
  expect(saved.suggestedFilename()).toBe('graphing-calc-84-' + kind + '.png')
  const data = await readFile(await saved.path())
  expect([...data.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(data.readUInt32BE(16)).toBe(640)
  await expect(dialog(page)).toBeHidden()
  return data.readUInt32BE(20)
}

test('MEM exports the pre-MEM screen, a MathPrint calculation, and a standalone graph offline', async ({ page, context }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: () => false }))
  await open(page)
  await context.setOffline(true)
  await press(page, 'y-equations', 'variable', 'square', 'second', 'mode',
    'alpha', 'y-equations', '1', '1', 'down', '2', 'right', 'enter')
  await expect(page.locator('#readout')).toHaveAttribute('data-answer', '1/2')
  const beforeMem = await display(page).evaluate((source: HTMLCanvasElement) => {
    document.querySelector<HTMLButtonElement>('[data-key="second"]')!.click()
    const copy = document.createElement('canvas')
    copy.width = 640
    copy.height = 480
    const context = copy.getContext('2d')!
    context.drawImage(source, 0, 0, copy.width, copy.height)
    const pixels = context.getImageData(0, 0, 640, 480).data
    const checksum = pixels.reduce((hash, value) => (hash * 31 + value) | 0, 0)
    document.querySelector<HTMLButtonElement>('[data-key="add"]')!.click()
    return checksum
  })
  await press(page, '8')
  const image = dialog(page).getByRole('img', { name: 'PNG preview' })
  await expect(image).toBeVisible()
  const shared = await image.evaluate(async (picture: HTMLImageElement) => {
    await picture.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 480
    const context = canvas.getContext('2d')!
    context.drawImage(picture, 0, 0)
    return context.getImageData(0, 0, 640, 480).data.reduce((hash, value) => (hash * 31 + value) | 0, 0)
  })
  expect(shared).toBe(beforeMem)
  expect(await download(page, 'screen')).toBe(480)

  await press(page, '8')
  await dialog(page).getByRole('radio', { name: 'Calculation' }).check()
  await expect(image).toBeVisible()
  const calculationHeight = await download(page, 'calculation')
  expect(calculationHeight).toBeGreaterThan(196)
  expect(calculationHeight).toBeLessThan(480)

  await press(page, '8')
  await dialog(page).getByRole('radio', { name: 'Graph' }).check()
  await expect(image).toBeVisible()
  const curvePresent = await image.evaluate(async (picture: HTMLImageElement) => {
    await picture.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 480
    const context = canvas.getContext('2d')!
    context.drawImage(picture, 0, 0)
    const { data } = context.getImageData(30, 90, 580, 315)
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 114 && data[i + 1] === 185 && data[i + 2] === 255) return true
    return false
  })
  expect(curvePresent).toBe(true)
  expect(await download(page, 'graph')).toBe(480)
  await expect(page.locator('#readout')).toHaveAttribute('data-screen', 'mem')
})

test('long-press shares a prepared PNG with activation and cancellation preserves the preview', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: ({ files }: ShareData) => files?.[0]?.type === 'image/png' })
    Object.defineProperty(navigator, 'share', { value: async ({ files }: ShareData) => {
      const buttonPressed = navigator.userActivation.isActive
      const [file] = files!
      const signature = Array.from(new Uint8Array(await file.slice(0, 8).arrayBuffer())).join(',')
      document.body.dataset.nativeShare = [buttonPressed, file.name, signature].join('|')
      throw new DOMException('Dismissed test picker', 'AbortError')
    } })
  })
  await open(page)
  await context.setOffline(true)
  const device = await context.newCDPSession(page)
  const bounds = (await display(page).boundingBox())!
  const point = { x: bounds.x + 36, y: bounds.y + 31 }
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await expect(dialog(page)).toBeVisible()
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(dialog(page).getByRole('radio', { name: 'Calculation' })).toBeDisabled()
  await expect(dialog(page).getByRole('radio', { name: 'Graph' })).toBeDisabled()
  await dialog(page).getByRole('button', { name: 'Share PNG', exact: true }).tap()
  await expect(page.locator('body')).toHaveAttribute('data-native-share',
    'true|graphing-calc-84-screen.png|137,80,78,71,13,10,26,10')
  await expect(dialog(page)).toBeVisible()
  expect(await download(page, 'screen')).toBe(480)
})

test('screen hold cancels on movement or a second finger and can share a graph when stationary', async ({ page, context }) => {
  await open(page)
  await press(page, 'y-equations', 'variable', 'square', 'graph')
  await expect(display(page)).toHaveAttribute('data-graph-resolution', 'full')
  const device = await context.newCDPSession(page)
  const bounds = (await display(page).boundingBox())!
  const inside = { x: bounds.x + bounds.width * .42, y: bounds.y + bounds.height * .4, id: 1 }
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [inside] })
  await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...inside, x: inside.x + 20 }] })
  await page.waitForTimeout(620)
  await expect(dialog(page)).toBeHidden()
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [inside] })
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [inside, { ...inside, x: inside.x + 38, id: 2 }] })
  await page.waitForTimeout(620)
  await expect(dialog(page)).toBeHidden()
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [inside] })
  await expect(dialog(page)).toBeVisible()
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(dialog(page).getByRole('radio', { name: 'Graph' })).toBeEnabled()
  await dialog(page).getByRole('button', { name: 'Cancel' }).tap()
  await expect(page.locator('#readout')).toHaveAttribute('data-screen', 'graph')
})
