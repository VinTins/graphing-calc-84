import { expect, test, type Page } from '@playwright/test'

const base = '/graphing-calc-84/'
const readout = (page: Page) => page.locator('#readout')

async function press(page: Page, ...ids: string[]) {
  for (const id of ids) await page.locator('button[data-key="' + id + '"]').tap()
}

async function open(page: Page) {
  await page.goto(base)
  await expect(page.locator('[data-key="enter"]')).toBeVisible()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
}

test('switches entry mode and evaluates all three exponent paths on the keypad', async ({ page }) => {
  await open(page)
  await expect(readout(page)).toHaveAttribute('data-entry', 'MATHPRINT')
  await press(page, '2', 'power', '3', 'power', '2')
  await expect(readout(page)).toHaveAttribute('data-input', '2^(3^(2))')
  await press(page, 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '512')

  await press(page, '2', 'power', '3', 'right', 'power', '2')
  await expect(readout(page)).toHaveAttribute('data-input', '2^(3)^(2)')
  await press(page, 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '64')

  await press(page, 'mode', 'up', 'right', 'enter', 'second', 'mode')
  await expect(readout(page)).toHaveAttribute('data-entry', 'CLASSIC')
  await press(page, '2', 'power', '3', 'power', '2')
  await expect(readout(page)).toHaveAttribute('data-input', '2^3^2')
  await press(page, 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '64')
})

test('keeps the angle mode and nested MathPrint cursor through an offline reopen', async ({ page, context }) => {
  await open(page)
  await press(page, 'mode', 'down', 'down', 'right', 'enter', 'second', 'mode', 'sin', '3', '0', 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '.5')
  await press(page, '2', 'power', '3', 'power')
  await expect(readout(page)).toHaveAttribute('data-input', '2^(3^())')
  await expect(readout(page)).toHaveAttribute('data-cursor', '4')

  await context.setOffline(true)
  await page.close()
  const reopened = await context.newPage()
  const navigation = await reopened.goto(base)
  expect(navigation?.fromServiceWorker()).toBe(true)
  await expect(readout(reopened)).toHaveAttribute('data-angle', 'DEGREE')
  await expect(readout(reopened)).toHaveAttribute('data-entry', 'MATHPRINT')
  await expect(readout(reopened)).toHaveAttribute('data-cursor', '4')
  await press(reopened, '2', 'enter')
  await expect(readout(reopened)).toHaveAttribute('data-answer', '512')
})

test('uses MATH fractions, a piecewise template, and the error screen through the keypad', async ({ page }) => {
  await open(page)
  await press(page, 'decimal', '7', '5', 'math', '1', 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '3/4')
  await press(page, 'alpha', 'y-equations', '1', '1', 'down', '2', 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '1/2')

  await press(page, 'math', 'alpha', 'apps', 'left', 'enter', '7', 'right', '1', 'enter')
  await expect(readout(page)).toHaveAttribute('data-answer', '7')

  await press(page, 'second', 'square', 'negate', '4', 'enter')
  await expect(readout(page)).toHaveText(/ERR:NONREAL ANS/)
  await press(page, '2')
  await expect(readout(page)).toHaveAttribute('data-screen', 'home')
  await expect(readout(page)).toHaveAttribute('data-cursor', '0')
})

test('shows milestone notices for deferred keys and menu items', async ({ page }) => {
  await open(page)
  await press(page, '1', 'add', 'graph')
  await expect(page.getByRole('status').filter({ hasText: 'NOT YET AVAILABLE' })).toHaveText('NOT YET AVAILABLE – coming in M3')
  await expect(readout(page)).toHaveAttribute('data-input', '1+')
  await press(page, 'second', 'stat')
  await expect(page.getByRole('status').filter({ hasText: 'NOT YET AVAILABLE' })).toHaveText('NOT YET AVAILABLE – coming in M4')
  await press(page, 'math', 'alpha', 'program')
  await expect(page.getByRole('status').filter({ hasText: 'NOT YET AVAILABLE' })).toHaveText('NOT YET AVAILABLE – coming in M5')
  await expect(readout(page)).toHaveAttribute('data-screen', 'menu')
  await expect(readout(page)).toHaveAttribute('data-input', '1+')
})
