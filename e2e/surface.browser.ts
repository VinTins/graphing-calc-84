import { expect,test,type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const base='/graphing-calc-84/'
const read=(page:Page)=>page.locator('#readout')
const key=(page:Page,id:string)=>page.locator('[data-key="'+id+'"]')
async function press(page:Page,...keys:string[]) {
  for (const id of keys) await key(page,id).tap()
}
async function paraboloid(page:Page) {
  await page.goto(base)
  await key(page,'enter').waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  await press(page,'mode','down','down','down','left','enter','second','mode','y-equations',
    'variable','square','add','alpha','1','square')
  await expect(read(page)).toHaveText(/z1 X²\+Y²/u)
  await press(page,'graph')
  await expect(page.locator('canvas')).toHaveAttribute('data-surface','')
}

test('draws a shaded 3D surface, rotates, zooms, and traces x²+y² to 5',async({page,context})=>{
  await paraboloid(page)
  const canvas=page.locator('canvas')
  const original=await canvas.evaluate((node:HTMLCanvasElement)=>node.toDataURL())
  await press(page,'right')
  await expect(read(page)).toHaveAttribute('data-surface-yaw','30')
  expect(await canvas.evaluate((node:HTMLCanvasElement)=>node.toDataURL())).not.toBe(original)

  const rect=(await canvas.boundingBox())!
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+36,y-19,{steps:4});await page.mouse.up()
  await expect(read(page)).not.toHaveAttribute('data-surface-yaw','30')
  await press(page,'add','subtract')
  await expect(read(page)).toHaveAttribute('data-surface-zoom','1')

  const cdp=await context.newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-20,y,id:1},{x:x+20,y,id:2}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-40,y,id:1},{x:x+40,y,id:2}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await expect.poll(async()=>Number(await read(page).getAttribute('data-surface-zoom'))).toBeGreaterThan(1.5)
  await press(page,'second','zoom','down','enter','graph')
  await expect(read(page)).toHaveAttribute('data-surface-style','wireframe')
  await press(page,'trace','right','up','up')
  await expect(read(page)).toHaveAttribute('data-graph-x','1')
  await expect(read(page)).toHaveAttribute('data-graph-y','2')
  await expect(read(page)).toHaveAttribute('data-graph-z','5')
  await press(page,'y-equations')
  await expect(read(page)).toHaveText(/z1 X²\+Y²/u)
})

test('restores the 3D window, equation, camera and trace offline and from MEM backup',async({page,context})=>{
  await paraboloid(page)
  await press(page,'window','down','down','down','down','down','down','4','0','enter','graph','right','trace','right','right','up','up','up','up')
  await expect(read(page)).toHaveAttribute('data-graph-z','5')
  await page.setViewportSize({width:844,height:390})
  await expect(read(page)).toHaveAttribute('data-graph-z','5')
  await expect(read(page)).toHaveAttribute('data-surface-yaw','30')
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await expect(read(restored)).toHaveAttribute('data-graph-z','5')
  await expect(read(restored)).toHaveAttribute('data-surface-yaw','30')

  await press(restored,'second','mode','second','add')
  const download=restored.waitForEvent('download')
  await press(restored,'2')
  const backup=await readFile(await (await download).path())
  expect(JSON.parse(backup.toString()).slices.graph).toMatchObject({
    windows:{'3D':{Grid:'40'}},equations:{'3D':expect.arrayContaining([expect.objectContaining({tokens:['X','²','+','Y','²']})])},
    surface:{yaw:30,trace:{x:'1',y:'2',z:'5'}},
  })
  await press(restored,'1','2')
  await expect(read(restored)).toHaveAttribute('data-graph-mode','FUNC')
  await press(restored,'second','add')
  const chooser=restored.waitForEvent('filechooser')
  await press(restored,'3')
  await (await chooser).setFiles({name:'backup.json',mimeType:'application/json',buffer:backup})
  await expect(read(restored)).toHaveAttribute('data-graph-mode','3D')
  await press(restored,'trace','right','right','up','up','up','up')
  await expect(read(restored)).toHaveAttribute('data-graph-z','5')
  await expect(read(restored)).toHaveAttribute('data-surface-yaw','30')
})

test('fits the saddle to its height range through 3D ZOOM and saves the fitted window',async({page,context})=>{
  await paraboloid(page)
  await context.setOffline(true)
  await press(page,'y-equations','clear','variable','multiply','alpha','1','add','3','graph')
  await press(page,'zoom','up')
  await expect(read(page)).toHaveText(/ZoomFit/u)
  await press(page,'enter')
  await expect(read(page)).toHaveText(/3D GRAPH/u)
  await press(page,'second','mode','second','add')
  const download=page.waitForEvent('download')
  await press(page,'2')
  const backup=JSON.parse((await readFile(await (await download).path())).toString())
  expect(backup.slices.graph.windows['3D']).toMatchObject({Xmin:'-10',Xmax:'10',Ymin:'-10',Ymax:'10',Zmin:'-97',Zmax:'103',Grid:'20'})
})
