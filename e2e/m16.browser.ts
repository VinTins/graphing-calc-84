import { expect, test, type Page } from '@playwright/test'

const base = '/graphing-calc-84/'
const readout = (page: Page) => page.locator('#readout')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function bootstrap(page: Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
}

async function press(page: Page, ...keys: string[]) {
  await page.evaluate(keys => {
    for (const key of keys) document.querySelector<HTMLButtonElement>('button[data-key="' + key + '"]')!.click()
  }, keys)
}

async function saved(page: Page, target: 'formula' | 'sessions') {
  await page.waitForFunction(async (target) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('graphing-calc-84')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const request = db.transaction('data').objectStore('data').get('snapshot')
        request.onsuccess = () => resolve(target === 'formula'
          ? request.result?.slices?.formula?.submitted === true
          : request.result?.slices?.sessions?.selected === 'Kinematics notes')
        request.onerror = () => reject(request.error)
      })
    } finally { db.close() }
  }, target)
}

test('solves the required kinematics example in either output unit and restores the active formula offline', async ({ page, context }) => {
  await bootstrap(page)
  await context.setOffline(true)
  await press(page, 'apps')
  await button(page, 'FORMULAS').tap()
  const answer = page.getByLabel('Formula result')
  await expect(page.getByLabel('Category', { exact: true }).getByRole('option')).toHaveText([
    'Kinematics', 'Forces', 'Energy', 'Circuits', 'Geometry', 'Algebra',
  ])
  await page.getByLabel('Initial velocity (v₀)', { exact: true }).fill('0')
  await page.getByLabel('Acceleration (a)', { exact: true }).fill('9.8')
  await page.getByLabel('Elapsed time (t)', { exact: true }).fill('2')
  await button(page, 'Solve').tap()
  await expect(answer).toHaveText('v = 19.6 m/s')
  await page.getByLabel('Unit for Final velocity', { exact: true }).selectOption('km/h')
  await button(page, 'Solve').tap()
  await expect(answer).toHaveText('v = 70.56 km/h')
  await saved(page, 'formula')
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(answer).toHaveText('v = 70.56 km/h')

  await page.getByLabel('Category', { exact: true }).selectOption('Geometry')
  await page.getByLabel('Formula', { exact: true }).selectOption('triangle')
  await button(page, 'Solve').tap()
  await expect(answer).toHaveText('Leave exactly one value blank to solve for it.')
  await page.getByLabel('Base (b)', { exact: true }).fill('4')
  await page.getByLabel('Height (h)', { exact: true }).fill('3')
  await button(page, 'Solve').tap()
  await expect(answer).toHaveText('A = 6 m²')
})

test('saves, renames, reopens and deletes a named Home session offline', async ({ page, context }) => {
  await bootstrap(page)
  await context.setOffline(true)
  await press(page, '2', 'add', '3', 'enter', '1', '2', 'add', 'left', 'second', 'add', '7')
  await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible()
  await button(page, 'Save current history').tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Session name').fill('Physics')
  await dialog.getByRole('button', { name: 'Save', exact: true }).tap()
  await button(page, 'Rename').tap()
  await dialog.getByLabel('Session name').fill('Kinematics notes')
  await dialog.getByRole('button', { name: 'Rename', exact: true }).tap()
  await expect(page.getByLabel('Saved session')).toHaveValue('Kinematics notes')
  await saved(page, 'sessions')
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(page.getByLabel('Saved session')).toHaveValue('Kinematics notes')
  await button(page, 'Back to MEM').tap()
  await press(page, 'clear', 'clear', '9', 'enter', 'second', 'add', '7')
  await button(page, 'Reopen').tap()
  await expect(readout(page)).toHaveAttribute('data-input', '12+')
  await expect(readout(page)).toHaveAttribute('data-cursor', '2')
  await expect(readout(page)).toHaveAttribute('data-answer', '5')
  await press(page, 'second', 'add', '7')
  await button(page, 'Delete').tap()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).tap()
  await expect(button(page, 'Reopen')).toBeDisabled()
})
