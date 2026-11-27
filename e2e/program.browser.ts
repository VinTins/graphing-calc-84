import {expect,test,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {readProgramFile} from '../src/program-file'

const base='/graphing-calc-84/'
const read=(page:Page)=>page.locator('#readout')
async function press(page:Page,...ids:string[]) {
  for(const id of ids)await page.locator('button[data-key="'+id+'"]').tap()
}
async function open(page:Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
}

test('creates and resumes a program editor offline using PRGM NEW and EDIT',async({page,context})=>{
  await open(page)
  await press(page,'program','left','1','math','enter','1','store','variable','enter','program','right','3','variable')
  await expect(read(page)).toHaveText(/PROGRAM:A Line 2 Disp X/)
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveText(/PROGRAM:A Line 2 Disp X/)
  await press(restored,'add','1','second','mode','program','right','1')
  await expect(read(restored)).toHaveText(/PROGRAM:A Line 2 Disp X\+1/)
})

test('executes an interactive program and resumes its pause offline after reopening',async({page,context})=>{
  await open(page)
  await press(page,'program','left','1','math','enter','program','right','2','variable','enter',
    'program','right','3','variable','add','1','enter','program','8','second','mode','program','1','enter')
  await expect(read(page)).toHaveAttribute('data-program-state',/X=\?/)
  await press(page,'5','enter')
  await expect(read(page)).toHaveAttribute('data-program-state','Paused')
  await expect(read(page)).toHaveAttribute('data-program-output','X=?5\n6')
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveAttribute('data-program-state','Paused')
  await press(restored,'enter')
  await expect(read(restored)).toHaveAttribute('data-program-state','Done')
  await expect(read(restored)).toHaveAttribute('data-program-output','X=?5\n6')
})

test('reopens the alphabetical CATALOG offline and pastes a MathPrint command',async({page,context})=>{
  await open(page)
  await press(page,'second','0','8')
  await expect(read(page)).toHaveText(/CATALOG Param/)
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveText(/CATALOG Param/)
  await press(restored,'math','enter','negate','7','enter')
  await expect(read(restored)).toHaveAttribute('data-answer','7')
})

test('imports and exports binary programs from MEM offline and displays unsupported lines',async({page,context})=>{
  await open(page)
  await context.setOffline(true)
  const choose=async(name:string)=>{
    const dialog=page.waitForEvent('filechooser')
    await press(page,'4')
    await (await dialog).setFiles(fileURLToPath(new URL('../tests/fixtures/programs/'+name+'.8xp',import.meta.url)))
  }
  await press(page,'second','add')
  await choose('COUNT')
  await expect(page.locator('#notice')).toHaveText('Imported COUNT.8xp')
  await choose('BADTOK')
  await expect(read(page)).toHaveText(/Line 2: 0xBB6A.*Line 3: 0xEF11/)
  await press(page,'enter','5')
  await expect(read(page)).toHaveText(/EXPORT .8xp COUNT/)
  const saved=page.waitForEvent('download')
  await press(page,'enter')
  const download=await saved
  expect(download.suggestedFilename()).toBe('COUNT.8xp')
  expect(readProgramFile(await readFile((await download.path())!)).name).toBe('COUNT')
  await press(page,'second','mode','program','1','enter')
  await expect(read(page)).toHaveAttribute('data-program-output','15')
})
