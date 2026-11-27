import {expect,test,type Page} from '@playwright/test'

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

test('continues a matrix edit offline and calculates the determinant from MATRX MATH',async({page,context})=>{
  await open(page)
  await press(page,'second','inverse','left','1','2','enter','2','enter','1','enter','2','enter','3','enter','4')
  await expect(read(page)).toHaveText(/\[A\]\(2,2\) 4/)
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveText(/\[A\]\(2,2\) 4/)
  await press(restored,'enter','second','mode','second','inverse','right','1','second','inverse','1','close','enter')
  await expect(read(restored)).toHaveAttribute('data-answer','−2')
})

test('solves an equation with ALPHA ENTER and reopens the solved value offline',async({page,context})=>{
  await open(page)
  await press(page,'alpha','enter','2','variable','add','6','enter','1','0','enter','alpha','enter')
  await expect(read(page)).toHaveAttribute('data-solution','2')
  await expect(read(page)).toHaveText(/X=2 residual=0/)
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveAttribute('data-solution','2')
  await press(restored,'second','mode','variable','add','1','enter')
  await expect(read(restored)).toHaveAttribute('data-answer','3')
})

test('edits observed χ² counts and converts the saved expected matrix into a list',async({page})=>{
  await open(page)
  await press(page,'stat','right','right','alpha','program','second','inverse','left','1','2','enter','2','enter',
    '1','5','enter','5','enter','5','enter','1','5','enter','clear','down','down','enter')
  await expect(read(page)).toHaveAttribute('data-stat-result',/^χ²=10 .*df=1/)
  await press(page,'second','mode','second','inverse','2','enter')
  await expect(read(page)).toHaveAttribute('data-answer','[[10 10][10 10]]')
  await press(page,'second','stat','right','alpha','math','second','inverse','2','comma','2','comma','second','3','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','Done')
  await press(page,'second','3','enter')
  await expect(read(page)).toHaveAttribute('data-answer','{10 10}')
})
