import { expect, test, type Page } from '@playwright/test'

const base = '/graphing-calc-84/'
const result = (page: Page) => page.locator('.engineering-result')

async function press(page: Page, ...keys: string[]) {
  await page.evaluate(ids => {
    for (const id of ids) document.querySelector<HTMLButtonElement>('button[data-key="'+id+'"]')!.click()
  }, keys)
}

async function openEngineering(page: Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await press(page, 'apps')
  await page.getByRole('button', { name: 'ENGINEERING', exact: true }).click()
  await expect(page.locator('#readout')).toContainText('ENGINEERING')
}

async function calculate(page: Page) {
  await page.getByRole('button', { name: 'Calculate', exact: true }).click()
}

test('solves circuits using the phone fields and calculator keypad', async ({ page }) => {
  await openEngineering(page)
  await press(page, '1', '1', '2')
  await expect(page.getByLabel('Voltage V (V)')).toHaveValue('12')
  await page.getByLabel('Resistance R (Ω)').fill('4')
  await calculate(page)
  await expect(result(page)).toContainText('3 A')
  await expect(result(page)).toContainText('36 W')

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await press(page, '2')
  await page.getByLabel('Input Vin (V)').fill('12')
  await page.getByLabel('Top R1 (Ω)').fill('1000')
  await page.getByLabel('Bottom R2 (Ω)').fill('2000')
  await press(page, 'enter')
  await expect(result(page)).toContainText('8 V')

  await press(page, 'clear', '3')
  await page.getByLabel('Resistance R (Ω)').fill('10000')
  await page.getByLabel('Capacitance C (F)').fill('100E-6')
  await calculate(page)
  await expect(result(page)).toContainText('1 s')
  await expect(result(page)).toContainText('5 s')
  await page.getByLabel('Circuit', { exact: true }).selectOption('RL')
  await page.getByLabel('Resistance R (Ω)').fill('100')
  await page.getByLabel('Inductance L (H)').fill('0.5')
  await calculate(page)
  await expect(result(page)).toContainText('.005 s')
  await expect(result(page)).toContainText('.025 s')
})

test('converts four- and five-band resistor colors in both directions', async ({ page }) => {
  await openEngineering(page)
  await press(page, '4')
  await calculate(page)
  await expect(result(page)).toContainText('1000 Ω')
  await expect(result(page)).toContainText('±5%')
  await page.getByLabel('Convert').selectOption('encode')
  await page.getByLabel('Resistance (Ω)').fill('4700')
  await calculate(page)
  await expect(result(page)).toContainText('yellow · violet · red · gold')
  await page.getByLabel('Bands', { exact: true }).selectOption('5')
  await page.getByLabel('Resistance (Ω)').fill('237')
  await page.getByLabel('Tolerance (%)').selectOption('1')
  await calculate(page)
  await expect(result(page)).toContainText('red · orange · violet · black · brown')
  await page.getByLabel('Convert').selectOption('decode')
  await page.getByLabel('Band 1', { exact: true }).selectOption('red')
  await page.getByLabel('Band 2', { exact: true }).selectOption('orange')
  await page.getByLabel('Band 3', { exact: true }).selectOption('violet')
  await page.getByLabel('Multiplier').selectOption('black')
  await page.getByLabel('Tolerance band').selectOption('brown')
  await calculate(page)
  await expect(result(page)).toContainText('237 Ω')
  await expect(result(page)).toContainText('±1%')
})

test('runs all four Giac transforms and shows convention help offline', async ({ page, context }) => {
  await openEngineering(page)
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await page.locator('[data-key="enter"]').waitFor()
  await press(page, 'apps')
  await page.getByRole('button', { name: 'ENGINEERING', exact: true }).click()
  await press(page, '5')

  const select = page.getByLabel('Transform', { exact: true })
  const expression = page.getByLabel('Expression', { exact: true })
  for (const [kind, input, answer] of [
    ['laplace', 'e^(−2t)', '1/(s+2)'],
    ['ilaplace', '1/(s²+1)', 'sin(t)'],
    ['fourier', 'exp(-2*abs(t))', '4/(w^2+4)'],
    ['ifourier', '4/(w^2+4)', 'exp(-2*abs(t))'],
  ]) {
    await select.selectOption(kind)
    await expression.fill(input)
    await calculate(page)
    await expect(result(page)).toContainText(answer, { timeout: 12_000 })
  }
  await page.getByText('Giac conventions', { exact: true }).click()
  await expect(page.getByText(/one-sided/)).toBeVisible()
  await expect(page.getByText(/angular frequency/)).toContainText('1/(2π)')
})

test('shows a simplified Boolean formula and all XOR truth table rows', async ({ page }) => {
  await openEngineering(page)
  await press(page, '6')
  const expression = page.getByLabel('Boolean expression')
  await expression.fill('(A and B) or (A and not B)')
  await calculate(page)
  await expect(result(page).locator('dd')).toHaveText('A')
  await expression.fill('A xor B')
  await calculate(page)
  const table = page.getByRole('table', { name: 'Truth table' })
  await expect(table.locator('tbody tr td:last-child')).toHaveText(['0', '1', '1', '0'])
})

test('shows IEEE 754 fields and reopens the same result in landscape while offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await openEngineering(page)
  await press(page, '7')
  const value = page.getByLabel('Decimal value')
  for (const [input, hex] of [['0.1', '0x3DCCCCCD'], ['1', '0x3F800000']]) {
    await value.fill(input)
    await calculate(page)
    await expect(result(page)).toContainText(hex)
  }
  await page.getByLabel('Precision').selectOption('double')
  await value.fill('0.1')
  await calculate(page)
  await expect(result(page).locator('dt')).toHaveText(['Hex', 'Sign', 'Exponent', 'Mantissa', 'Class'])
  await expect(result(page)).toContainText('0x3FB999999999999A')

  await page.waitForFunction(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('graphing-calc-84')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const req = db.transaction('data').objectStore('data').get('snapshot')
        req.onsuccess = () => resolve(req.result?.slices?.engineering?.attempts?.ieee?.fields?.precision === 'double')
        req.onerror = () => reject(req.error)
      })
    } finally { db.close() }
  })
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(page.getByRole('heading', { name: 'IEEE 754 viewer' })).toBeVisible()
  await expect(value).toHaveValue('0.1')
  await expect(result(page)).toContainText('0x3FB999999999999A')
})
