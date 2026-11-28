import { expect,test,type Page } from '@playwright/test'
import { keys } from '../src/keys'

const base='/graphing-calc-84/'
const read=(page:Page)=>page.locator('#readout')
async function press(page:Page,...ids:string[]) {
  for (const id of ids) await page.locator('[data-key="'+id+'"]').tap()
}

test('fits the screen and every key in two landscape groups without scrolling',async({page})=>{
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  for (const [width,height] of [[844,390],[568,320]]) {
    await page.setViewportSize({width,height})
    const layout=await page.evaluate(()=>{
      const box=(selector:string)=>document.querySelector(selector)!.getBoundingClientRect()
      const canvas=box('canvas'),keypad=box('.keypad')
      const buttons=[...document.querySelectorAll<HTMLButtonElement>('.keypad button')]
      const reachable=buttons.filter(key=>{
        const b=key.getBoundingClientRect()
        const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')
        return b.width>0&&b.height>0&&b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight&&hit===key
      }).length
      return {ratio:canvas.width/canvas.height,left:canvas.right<=keypad.left,reachable,total:buttons.length,
        twoGroups:Math.abs(box('[data-key="y-equations"]').top-box('[data-key="square"]').top)<1&&
          box('[data-key="square"]').left>box('[data-key="graph"]').right,
        scrolling:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight,
        portraitPrompt:document.body.textContent?.includes('Rotate your phone to portrait')}
    })
    expect(layout).toMatchObject({left:true,reachable:keys.size,total:keys.size,twoGroups:true,scrolling:false,portraitPrompt:false})
    expect(layout.ratio).toBeCloseTo(4/3,2)
  }
  await press(page,'7','add','5','enter')
  await expect(read(page)).toHaveAttribute('data-answer','12')
})

test('keeps the input, cursor and open menu through portrait and landscape rotation offline',async({page,context})=>{
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  await context.setOffline(true)
  await press(page,'1','2','add','3','left','left','math','down')
  const text=await read(page).textContent()
  for (const viewport of [{width:844,height:390},{width:390,height:844},{width:844,height:390}]) {
    await page.setViewportSize(viewport)
    await expect(read(page)).toHaveText(text!)
    await expect(read(page)).toHaveAttribute('data-input','12+3')
    await expect(read(page)).toHaveAttribute('data-cursor','2')
    await expect(read(page)).toHaveAttribute('data-screen','menu')
  }
  await press(page,'clear','enter')
  await expect(read(page)).toHaveAttribute('data-answer','15')
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(read(page)).toHaveAttribute('data-answer','15')
  await expect(page.locator('[data-key="enter"]')).toBeVisible()
})

test('gives all landscape legends and key labels one line with edge clearance at 844×390',async({page})=>{
  await page.setViewportSize({width:844,height:390})
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  const problems=await page.locator('.keypad').evaluate(keypad=>{
    return Array.from(keypad.querySelectorAll('.cap,.legend-second,.legend-alpha')).flatMap(label=>{
      if (!label.textContent?.trim()) return []
      const range=document.createRange()
      range.selectNodeContents(label)
      const key=label.closest('button')!.getBoundingClientRect()
      const text=Array.from(range.getClientRects())
      return text.length===1&&text[0].left>=key.left+1.5&&text[0].right<=key.right-1.5?[]:[label.textContent]
    })
  })
  expect(problems).toEqual([])
})
