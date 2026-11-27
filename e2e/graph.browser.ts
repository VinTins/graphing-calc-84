import { expect, test, type Page } from '@playwright/test'

const base='/graphing-calc-84/'
const read=(page:Page)=>page.locator('#readout')
async function press(page:Page,...keys:string[]) {
  for (const key of keys) await page.locator('button[data-key="'+key+'"]').tap()
}
async function open(page:Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
}

test('draws a quick multi-curve preview, fills its sample grid, and traces the refined plot',async({page,context},info)=>{
  await open(page)
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
  const initial=await page.evaluate(()=>{
    const key=(id:string)=>document.querySelector<HTMLButtonElement>('[data-key="'+id+'"]')!.click()
    for(const id of ['y-equations','variable','square','subtract','4','down','sin','variable','close','down','1','divide','variable'])
      key(id)
    const start=performance.now()
    key('graph')
    return {elapsed:performance.now()-start,resolution:document.querySelector('canvas')?.dataset.graphResolution}
  })
  expect(initial.resolution).toBe('preview')
  await expect(page.locator('canvas')).toHaveAttribute('data-graph-resolution','full')
  await expect(read(page)).toHaveAttribute('data-graph-panel','plot')
  await press(page,'trace','3','enter')
  await expect(read(page)).toHaveAttribute('data-graph-y','5')
  await info.attach('first-paint-ms',{body:initial.elapsed.toFixed(1),contentType:'text/plain'})
})

test('plots a function, traces a point and completes the CALC zero prompts',async({page})=>{
  await open(page)
  await press(page,'y-equations','variable','square','subtract','4','graph')
  await expect(read(page)).toHaveAttribute('data-graph-panel','plot')
  const drawn=await page.locator('canvas').evaluate((canvas:HTMLCanvasElement)=>{
    const color=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data
    let blue=0
    for(let i=0;i<color.length;i+=4) if(color[i]===114&&color[i+1]===185&&color[i+2]===255) blue++
    return blue
  })
  expect(drawn).toBeGreaterThan(10)
  await press(page,'trace','3','enter')
  await expect(read(page)).toHaveAttribute('data-graph-x','3')
  await expect(read(page)).toHaveAttribute('data-graph-y','5')
  await press(page,'second','trace','2')
  await expect(read(page)).toHaveText(/Left Bound\?/)
  await press(page,'negate','3','enter')
  await expect(read(page)).toHaveText(/Right Bound\?/)
  await press(page,'0','enter')
  await expect(read(page)).toHaveText(/Guess\?/)
  await press(page,'negate','2','enter')
  await expect(read(page)).toHaveAttribute('data-graph-x','−2')
  await expect(read(page)).toHaveAttribute('data-graph-result','0')
})

test('keeps the WINDOW, equation and table cursor across an offline restart',async({page,context})=>{
  await open(page)
  await press(page,'y-equations','variable','square','window','negate','5','enter',
    'second','window','3','enter','second','graph','right')
  await expect(read(page)).toHaveAttribute('data-graph-cell','9')
  await context.setOffline(true)
  await page.close()
  const reopened=await context.newPage()
  expect((await reopened.goto(base))?.fromServiceWorker()).toBe(true)
  await reopened.locator('[data-key="enter"]').waitFor()
  await expect(read(reopened)).toHaveAttribute('data-graph-panel','table')
  await expect(read(reopened)).toHaveAttribute('data-graph-cell','9')
  await press(reopened,'trace','2','enter')
  await expect(read(reopened)).toHaveAttribute('data-graph-y','4')
})

test('graphs and traces Parametric, Polar and Sequence entries from MODE',async({page})=>{
  await open(page)
  await press(page,'mode','down','down','down','right','enter','clear',
    'y-equations','variable','enter','variable','square','trace','2','enter')
  await expect(read(page)).toHaveAttribute('data-graph-x','2')
  await expect(read(page)).toHaveAttribute('data-graph-y','4')
  await press(page,'mode','down','down','down','right','enter','clear','y-equations','2','trace','0','enter')
  await expect(read(page)).toHaveAttribute('data-graph-x','2')
  await expect(read(page)).toHaveAttribute('data-graph-y','0')
  await press(page,'mode','down','down','down','right','enter','clear','y-equations','variable','square','trace','3','enter')
  await expect(read(page)).toHaveAttribute('data-graph-x','3')
  await expect(read(page)).toHaveAttribute('data-graph-y','9')
})

test('keeps graphing visible with the home editor or the active table in split screen',async({page})=>{
  await open(page)
  await press(page,'y-equations','variable','square','mode',...Array<string>(7).fill('down'),'right','enter',
    'graph','second','mode','3','enter')
  await expect(read(page)).toHaveAttribute('data-answer','3')
  const graphPixels=async()=>page.locator('canvas').evaluate((canvas:HTMLCanvasElement)=>{
    const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width/2,canvas.height/2).data
    let count=0
    for(let i=0;i<pixels.length;i+=4) if(pixels[i]===114&&pixels[i+1]===185&&pixels[i+2]===255) count++
    return count
  })
  expect(await graphPixels()).toBeGreaterThan(10)
  await press(page,'mode',...Array<string>(7).fill('down'),'right','enter','second','graph','down','right')
  await expect(read(page)).toHaveAttribute('data-graph-cell','1')
  expect(await graphPixels()).toBeGreaterThan(10)
})
