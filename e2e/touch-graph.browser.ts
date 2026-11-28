import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const base='/graphing-calc-84/'
const read=(page:Page)=>page.locator('#readout')
const canvas=(page:Page)=>page.locator('canvas')

async function press(page:Page,...keys:string[]) {
  await page.evaluate(ids=>{
    for (const id of ids) document.querySelector<HTMLButtonElement>('button[data-key="'+id+'"]')!.click()
  },keys)
}

async function open(page:Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
}

async function backup(page:Page) {
  await press(page,'second','mode','second','add')
  const download=page.waitForEvent('download')
  await press(page,'2')
  return JSON.parse((await readFile(await (await download).path())).toString()).slices
}

function screenPoint(page:Page,x:number,y:number) {
  return canvas(page).evaluate((node:HTMLCanvasElement,{x,y})=>{
    const box=node.getBoundingClientRect()
    return {x:box.left+node.clientLeft+(box.width-2)*(15+(x+10)*14.5)/320,
      y:box.top+node.clientTop+(box.height-2)*(45+(10-y)*8)/240}
  },{x,y})
}

function brightness(page:Page,x:number,y:number) {
  return canvas(page).evaluate((node:HTMLCanvasElement,{x,y})=>{
    const px=(15+(x+10)*14.5)*node.width/320,py=(45+(10-y)*8)*node.height/240
    const data=node.getContext('2d')!.getImageData(px,py,1,1).data
    return data[0]+data[1]+data[2]
  },{x,y})
}

test('pinches and pans the window live, then double-taps back to the previous viewport offline',async({page,context})=>{
  await open(page)
  await context.setOffline(true)
  await press(page,'y-equations','variable','square','graph')
  await expect(canvas(page)).toHaveAttribute('data-graph-resolution','full')
  const center=await screenPoint(page,0,0)
  const original=await canvas(page).evaluate((node:HTMLCanvasElement)=>node.toDataURL())
  const cdp=await context.newCDPSession(page)
  const points=(size:number,dx=0)=>[{x:center.x+dx-size,y:center.y,id:1},{x:center.x+dx+size,y:center.y,id:2}]
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(25)})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(50)})
  await expect.poll(()=>canvas(page).evaluate((node:HTMLCanvasElement)=>node.toDataURL())).not.toBe(original)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  const pinched=(await backup(page)).graph.windows.FUNC
  expect(Number(pinched.Xmax)-Number(pinched.Xmin)).toBeCloseTo(10,1)
  await press(page,'second','mode','graph')

  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(25)})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(25,40)})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  const moved=(await backup(page)).graph
  expect(Number(moved.windows.FUNC.Xmin)).toBeLessThan(Number(pinched.Xmin)-.5)
  expect(moved.previous.FUNC).toEqual(pinched)
  await press(page,'second','mode','graph')
  await page.touchscreen.tap(center.x,center.y)
  await page.touchscreen.tap(center.x,center.y)
  expect((await backup(page)).graph.windows.FUNC).toEqual(pinched)
})

test('taps near the parabola and implicit circle to trace actual curve points',async({page})=>{
  await open(page)
  await press(page,'y-equations','variable','square','graph')
  await expect(canvas(page)).toHaveAttribute('data-graph-resolution','full')
  const near=await screenPoint(page,2,4.5)
  await page.touchscreen.tap(near.x,near.y)
  await expect(read(page)).toHaveText(/TRACE/u)
  const x=Number(await read(page).getAttribute('data-graph-x')), y=Number(await read(page).getAttribute('data-graph-y'))
  expect(x).toBeCloseTo(2,0)
  expect(y).toBeCloseTo(x*x,7)

  await press(page,'y-equations','clear','variable','square','add','alpha','1','square','second','math','1','2','5','graph')
  await expect(canvas(page)).toHaveAttribute('data-graph-resolution','full')
  const circle=await screenPoint(page,3,4)
  await page.touchscreen.tap(circle.x,circle.y)
  await expect(read(page)).toHaveText(/TRACE/u)
  const cx=Number(await read(page).getAttribute('data-graph-x')),cy=Number(await read(page).getAttribute('data-graph-y'))
  expect(cx).toBeCloseTo(3,0)
  expect(cy).toBeCloseTo(4,0)
  expect(cx*cx+cy*cy).toBeCloseTo(25,7)
})

test('shades y>2x+1 above the boundary and darkens overlapping inequalities',async({page})=>{
  await page.addInitScript(()=>{
    const dash=CanvasRenderingContext2D.prototype.setLineDash
    CanvasRenderingContext2D.prototype.setLineDash=function(segments) {
      const [stroke,gap]=segments
      if (stroke===4&&gap===3) this.canvas.setAttribute('data-strict-relation','true')
      if (stroke===undefined&&this.strokeStyle==='#ff828a') this.canvas.setAttribute('data-inclusive-relation','true')
      dash.call(this,segments)
    }
  })
  await open(page)
  await press(page,'y-equations','alpha','1','second','math','3','2','variable','add','1','graph')
  await expect(canvas(page)).toHaveAttribute('data-graph-resolution','full')
  await expect(canvas(page)).toHaveAttribute('data-strict-relation','true')
  const above=await brightness(page,.2,2),below=await brightness(page,.2,-.4)
  expect(above).toBeGreaterThan(below+30)
  await press(page,'y-equations','down','alpha','1','second','math','6','4','graph')
  await expect(canvas(page)).toHaveAttribute('data-graph-resolution','full')
  await expect(canvas(page)).toHaveAttribute('data-inclusive-relation','true')
  const overlap=await brightness(page,.2,2),single=await brightness(page,.2,5)
  expect(overlap).toBeLessThan(single)
})

test('updates A from 1 to 2 at x=2, edits the range, and saves slider settings offline',async({page,context})=>{
  await open(page)
  await context.setOffline(true)
  await press(page,'y-equations','alpha','math','variable','square','trace','2','enter')
  await expect(read(page)).toHaveAttribute('data-graph-y','4')
  const slider=page.getByRole('slider',{name:'A coefficient'})
  await expect(slider).toHaveValue('1')
  await slider.fill('2')
  await expect(read(page)).toHaveAttribute('data-graph-y','8')
  await page.getByRole('button',{name:'Edit slider range'}).click()
  await page.getByLabel('Minimum').fill('-20')
  await page.getByLabel('Maximum').fill('20')
  await page.getByLabel('Step').fill('.5')
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await expect(slider).toHaveAttribute('min','-20')
  await expect(slider).toHaveAttribute('step','0.5')
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(slider).toHaveValue('2')
  await expect(read(page)).toHaveAttribute('data-graph-y','8')
  const saved=await backup(page)
  expect(saved.memory.variables).toMatchObject({A:'2'})
  expect(saved.graph.sliders.A).toEqual({min:'-20',max:'20',step:'0.5'})
})
