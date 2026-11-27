import { expect, test, type Page } from '@playwright/test'

const base = '/graphing-calc-84/'
const readout = (page: Page) => page.locator('#readout')
const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.locator('button[data-key="' + key + '"]').tap()
}

test('CLEAR hides calculations and history still pastes entries and answers after an offline restart', async ({ page, context }) => {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await expect(readout(page)).toHaveAttribute('data-history', 'ON')
  await press(page, '4', 'add', '5', 'enter', 'clear')
  await expect(readout(page)).toHaveAttribute('data-answer', '')
  await context.setOffline(true)
  await page.close()
  const reopened = await context.newPage()
  const response = await reopened.goto(base)
  expect(response?.fromServiceWorker()).toBe(true)
  await reopened.locator('[data-key="enter"]').waitFor()
  await expect(readout(reopened)).toHaveAttribute('data-answer', '')
  await press(reopened, 'up')
  await expect(readout(reopened)).toHaveAttribute('data-history-selection', 'History answer 9')
  await press(reopened, 'enter')
  await expect(readout(reopened)).toHaveAttribute('data-input', '9')
  await press(reopened, 'clear', 'up', 'up', 'enter')
  await expect(readout(reopened)).toHaveAttribute('data-input', '4+5')
})
