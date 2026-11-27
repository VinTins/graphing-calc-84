import { expect, test, type Page } from '@playwright/test'

const base='/graphing-calc-84/'
const read=(page:Page)=>page.locator('#readout')
async function press(page:Page,...keys:string[]) {
  for(const key of keys) await page.locator('button[data-key="'+key+'"]').tap()
}
async function open(page:Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
}

test('ZoomStat fits STAT EDIT data and restores a traced scatter plot offline',async({page,context})=>{
  await open(page)
  await press(page,'stat','1','1','0','0','enter','1','2','0','enter','1','3','0','enter',
    'right','4','0','enter','5','0','enter','6','0','enter','second','y-equations','1','enter','zoom','9')
  await expect(read(page)).toHaveAttribute('data-graph-panel','plot')
  const blue=await page.locator('canvas').evaluate((canvas:HTMLCanvasElement)=>{
    const data=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data
    let count=0
    for(let i=0;i<data.length;i+=4) if(data[i]===114&&data[i+1]===185&&data[i+2]===255)count++
    return count
  })
  expect(blue).toBeGreaterThan(10)
  await press(page,'trace','right')
  await expect(read(page)).toHaveAttribute('data-graph-x','120')
  await expect(read(page)).toHaveAttribute('data-graph-y','50')
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveAttribute('data-graph-x','120')
  await press(restored,'right')
  await expect(read(restored)).toHaveAttribute('data-graph-x','130')
  await expect(read(restored)).toHaveAttribute('data-graph-y','60')
})

test('uses the normal CDF wizard and draws a shaded area from DISTR DRAW',async({page})=>{
  await open(page)
  await press(page,'second','vars','2','negate','1','enter','1','enter','enter','enter','enter','enter')
  await expect(read(page)).toHaveAttribute('data-answer','.6826894921')
  await press(page,'second','vars','right','1','negate','1','enter','1','enter','enter','enter','enter','enter')
  await expect(read(page)).toHaveAttribute('data-graph-panel','plot')
  await expect(read(page)).toHaveAttribute('data-answer','.6826894921')
  const shaded=await page.locator('canvas').evaluate((canvas:HTMLCanvasElement)=>{
    const data=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data
    let count=0
    for(let i=0;i<data.length;i+=4) if(data[i]===114&&data[i+1]===185&&data[i+2]===255)count++
    return count
  })
  expect(shaded).toBeGreaterThan(10)
})

test('runs LinReg from the STAT keypad and keeps the result after an offline restart',async({page,context})=>{
  await open(page)
  await press(page,'stat','1','1','enter','2','enter','3','enter','right','2','enter','4','enter','6','enter',
    'stat','right','4','up','enter')
  await expect(read(page)).toHaveAttribute('data-stat-panel','result')
  await expect(read(page)).toHaveAttribute('data-stat-result','a=2 b=0')
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveAttribute('data-stat-result','a=2 b=0')
})

test('runs a z test and draws its two tails through STAT TESTS',async({page})=>{
  await open(page)
  await press(page,'stat','right','right','1','right','enter','1','0','enter','2','enter','1','1','enter','4','enter','enter','down','enter')
  await expect(read(page)).toHaveAttribute('data-graph-panel','plot')
  await expect(read(page)).toHaveAttribute('data-stat-result',/^z=1 p=\.3173105079/)
})
