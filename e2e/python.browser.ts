import { expect, test, type Page } from '@playwright/test'

const base = '/graphing-calc-84/'
const code = (page: Page) => page.getByLabel('Python code', { exact: true })
const output = (page: Page) => page.getByLabel('Python output', { exact: true })
const run = (page: Page) => page.getByRole('button', { name: 'Run', exact: true })

async function bootstrap(page: Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
}

async function openPython(page: Page) {
  await page.locator('[data-key="apps"]').tap()
  await page.getByRole('button', { name: 'PYTHON', exact: true }).tap()
  await expect(page.getByRole('heading', { name: 'Python', exact: true })).toBeVisible()
}

async function createScript(page: Page, name: string) {
  await page.getByRole('button', { name: 'New', exact: true }).tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Script name').fill(name)
  await dialog.getByRole('button', { name: 'Create', exact: true }).tap()
  await expect(page.getByLabel('Python script', { exact: true })).toHaveValue(name)
}

test('precaches Pyodide and starts the worker for the first time offline', async ({ page, context }) => {
  const spawned: string[] = []
  page.on('worker', worker => spawned.push(worker.url()))
  await bootstrap(page)
  const precached = await page.evaluate(async () => {
    const keys = await Promise.all((await caches.keys()).map(async name => (await caches.open(name)).keys()))
    return keys.flat().map(request => new URL(request.url).pathname.split('/').at(-1))
  })
  expect(precached).toEqual(expect.arrayContaining([
    'worker.mjs', 'pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'pyodide-lock.json', 'python_stdlib.zip',
  ]))
  expect(spawned).toEqual([])
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await page.locator('[data-key="apps"]').waitFor()
  await page.evaluate(() => {
    const status = document.querySelector('.python-status')!
    new MutationObserver(() => {
      if (status.textContent?.includes('Loading Python')) document.body.dataset.pythonLoading = 'seen'
    }).observe(status, { childList: true, subtree: true })
  })
  await openPython(page)
  await expect(page.locator('body')).toHaveAttribute('data-python-loading', 'seen')
  expect(spawned).toHaveLength(1)
  await createScript(page, 'powers')
  await code(page).fill('print(2**10)')
  await run(page).tap()
  await expect(output(page)).toHaveText('1024', { timeout: 15_000 })
})

test('runs math, random, UTF-8 input and blank input lines in the output screen', async ({ page, context }) => {
  await bootstrap(page)
  await context.setOffline(true)
  await openPython(page)
  await createScript(page, 'modules')
  await code(page).fill([
    'import math, random', 'print(math.sqrt(16))', 'print(random.choice([7]))',
    'print(input("Name? "))', 'print(repr(input("Blank? ")))',
  ].join('\n'))
  await page.getByText('Input for input()', { exact: true }).tap()
  await page.getByLabel('Python input lines').fill('Zoë\n\n')
  await run(page).tap()
  await expect(output(page)).toHaveText("4.0\n7\nName? Zoë\nBlank? ''", { timeout: 15_000 })

  await page.getByRole('button', { name: 'Editor', exact: true }).tap()
  await code(page).fill('print(input())')
  await page.getByLabel('Python input lines').fill('')
  await run(page).tap()
  await page.getByRole('textbox', { name: 'Reply' }).fill('offline')
  await page.getByRole('button', { name: 'Send', exact: true }).tap()
  await expect(output(page)).toHaveText('offline\noffline')
})

test('pauses and resumes the same Python script at two successive offline input calls', async ({ page, context }) => {
  await bootstrap(page)
  await context.setOffline(true)
  await openPython(page)
  await createScript(page, 'terminal')
  await code(page).fill([
    'print("Starting once")', 'def reply(prompt):', '    return input(prompt)',
    'a = reply("First? ")', 'b = reply("Second? ")', 'print(a + b)',
  ].join('\n'))
  await run(page).tap()
  const reply = page.getByRole('textbox', { name: 'Reply' })
  await expect(output(page)).toHaveText('Starting once\nFirst?')
  await reply.fill('ab')
  await reply.press('Enter')
  await expect(output(page)).toHaveText('Starting once\nFirst? ab\nSecond?')
  await expect(reply).toHaveValue('')
  await reply.fill('cd')
  await page.getByRole('button', { name: 'Send', exact: true }).tap()
  await expect(output(page)).toHaveText('Starting once\nFirst? ab\nSecond? cd\nabcd')
  await expect(reply).toBeHidden()
})

test('stops Python while it waits for input and can run a different script offline', async ({ page, context }) => {
  await bootstrap(page)
  await context.setOffline(true)
  await openPython(page)
  await createScript(page, 'paused')
  await code(page).fill('input("Wait here: ")\nprint("MUST NOT RUN")')
  await run(page).tap()
  const reply = page.getByRole('textbox', { name: 'Reply' })
  await expect(reply).toBeVisible()
  await page.getByRole('button', { name: 'Stop', exact: true }).tap()
  await expect(output(page)).toHaveText('Wait here:\nStopped.')
  await expect(reply).toBeHidden()
  await page.getByRole('button', { name: 'Editor', exact: true }).tap()
  await code(page).fill('print("Ready")')
  await run(page).tap()
  await expect(output(page)).toHaveText('Ready')
})

test('renames and deletes with confirmation and restores a Python script offline in landscape', async ({ page, context }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await bootstrap(page)
  await openPython(page)
  await createScript(page, 'example')
  await code(page).fill('print(2**10)')
  await page.getByRole('button', { name: 'Rename', exact: true }).tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Script name').fill('practice.py')
  await dialog.getByRole('button', { name: 'Rename', exact: true }).tap()
  await expect(page.getByLabel('Python script', { exact: true })).toHaveValue('practice')
  await expect(code(page)).toHaveValue('print(2**10)')
  await createScript(page, 'temporary')
  await page.getByRole('button', { name: 'Delete', exact: true }).tap()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).tap()
  await expect(page.getByLabel('Python script', { exact: true })).toHaveValue('temporary')
  await page.getByRole('button', { name: 'Delete', exact: true }).tap()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).tap()
  await expect(page.getByRole('option', { name: 'temporary.py' })).toHaveCount(0)

  await run(page).tap()
  await expect(output(page)).toHaveText('1024', { timeout: 15_000 })
  await page.waitForFunction(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('graphing-calc-84')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const read = db.transaction('data').objectStore('data').get('snapshot')
        read.onsuccess = () => resolve(read.result?.slices?.python?.scripts[0]?.output?.text === '1024\n')
        read.onerror = () => reject(read.error)
      })
    } finally { db.close() }
  })
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(output(page)).toHaveText('1024')
  await page.getByRole('button', { name: 'Editor', exact: true }).tap()
  await expect(page.getByLabel('Python script', { exact: true })).toHaveValue('practice')
  await expect(code(page)).toHaveValue('print(2**10)')
})

test('can stop a busy script, retry offline and show a traceback with the script line', async ({ page, context }) => {
  await bootstrap(page)
  await context.setOffline(true)
  await openPython(page)
  await createScript(page, 'busy')
  await code(page).fill('while True:\n    pass')
  await run(page).tap()
  await expect(page.locator('.python-status')).toHaveText('Running…', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Stop', exact: true }).tap()
  await expect(output(page)).toHaveText('Stopped.')
  await page.getByRole('button', { name: 'Editor', exact: true }).tap()
  await code(page).fill('print("before")\nraise ValueError("check the trace")')
  await run(page).tap()
  await expect(output(page)).toContainText('ValueError: check the trace', { timeout: 15_000 })
  await expect(output(page)).toContainText('"busy.py", line 2')
  await expect(output(page)).toContainText('before')
})

test('offers an app update while Python is open and keeps the draft until the user reloads', async ({ page }) => {
  await bootstrap(page)
  await openPython(page)
  await createScript(page, 'update')
  await code(page).fill('print(42)')
  await page.evaluate(() => { document.documentElement.dataset.beforeUpdate = 'yes' })
  await page.request.post('/__test/update')
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
  const update = page.getByRole('button', { name: 'Update available – tap to reload' })
  await expect(update).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-before-update', 'yes')
  await expect(code(page)).toHaveValue('print(42)')
  const loaded = page.waitForEvent('load')
  await update.tap()
  await loaded
  await expect(code(page)).toHaveValue('print(42)')
  await expect(page.locator('html')).not.toHaveAttribute('data-before-update', 'yes')
})
