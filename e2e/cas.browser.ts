import { expect,test,type Page } from '@playwright/test'
import { modeRows } from '../src/modes'

const base='/graphing-calc-84/'
const read=(page:Page)=>page.locator('#readout')
async function press(page:Page,...ids:string[]) {
  for(const id of ids)await page.locator('[data-key="'+id+'"]').tap()
}
async function open(page:Page) {
  await page.goto(base)
  await page.locator('[data-key="enter"]').waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
}
async function mode(page:Page,name:'cas'|'exactApprox'|'showIntegrationConstant',right:number) {
  const row=modeRows.findIndex(item=>item.key===name)
  await page.evaluate(({row,right})=>{
    const key=(id:string)=>document.querySelector<HTMLButtonElement>('[data-key="'+id+'"]')!.click()
    key('mode')
    for(let i=1;i<row;i++)key('down')
    for(let i=0;i<right;i++)key('right')
    key('enter')
    key('second');key('mode')
  },{row,right})
  await expect(read(page)).toHaveAttribute('data-cas-status','')
}

const calculus = (page:Page,item:string,...ids:string[]) => press(page,'apps','right',item,...ids)

test('starts the CAS worker on demand offline and preserves numeric behavior with CAS off',async({page,context})=>{
  const workers:string[]=[]
  page.on('worker',worker=>workers.push(worker.url()))
  await open(page)
  await press(page,'variable','add','1','enter')
  await expect(read(page)).toHaveAttribute('data-answer','1')
  expect(workers).toEqual([])
  await context.setOffline(true)
  await mode(page,'cas',1)
  expect(workers).toEqual([expect.stringContaining('/cas/worker.js')])
  await press(page,'variable','add','1','enter')
  await expect(read(page)).toHaveAttribute('data-answer','x+1')
  await press(page,'second','square','8','enter')
  await expect(read(page)).toHaveAttribute('data-answer','2*sqrt(2)')
  await press(page,'1','divide','3','add','1','divide','6','enter')
  await expect(read(page)).toHaveAttribute('data-answer','1/2')
  await press(page,'sin','second','power','divide','4','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','sqrt(2)/2')
  await mode(page,'exactApprox',2)
  await press(page,'sin','second','power','divide','4','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','.7071067812')
  await press(page,'5','store','variable','enter','variable','add','1','enter')
  await expect(read(page)).toHaveAttribute('data-answer','6')
  await press(page,'second','add','6')
  await expect(read(page)).toHaveText(/Giac.*GNU GPL version 3/)
})

test('uses the algebra tabs and renders real, complex, and systems solutions',async({page})=>{
  await open(page)
  await mode(page,'cas',1)
  await press(page,'apps','1','variable','square','subtract','5','variable','add','6','second','math','1','0','comma','variable','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer',/^(x=2 or x=3|x=3 or x=2)$/u)
  await press(page,'apps','2','variable','square','add','1','second','math','1','0','comma','variable','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer',/^(x=i or x=-i|x=-i or x=i)$/u)
  await press(page,'apps','alpha','math','second','open','variable','add','alpha','1','second','math','1','3',
    'comma','variable','subtract','alpha','1','second','math','1','1','second','close','comma','second','open',
    'variable','comma','alpha','1','second','close','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','x=2 and y=1')
  await press(page,'second','0','cos')
  await expect(read(page)).toHaveAttribute('data-catalog-item','factor(')
  await press(page,'enter','variable','square','subtract','1','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer',/^\(x[+-]1\)\*\(x[+-]1\)$/u)
})

test('automatically simplifies arithmetic and trigonometric identities on the keypad',async({page})=>{
  await open(page)
  await mode(page,'cas',1)
  const cases = [
    [['2','variable','add','3','variable'], '5*x'],
    [['variable','multiply','variable'], 'x^2'],
    [['variable','add','variable','add','variable'], '3*x'],
    [['open','variable','add','1','close','add','open','variable','add','1','close'], '2*x+2'],
    [['sin','variable','close','square','add','cos','variable','close','square'], '1'],
  ] as const
  for (const [keys, answer] of cases) {
    await press(page,...keys,'enter')
    await expect(read(page)).toHaveAttribute('data-answer',answer)
  }
  await mode(page,'exactApprox',2)
  await press(page,'2','variable','add','3','variable','enter')
  await expect(read(page)).toHaveAttribute('data-answer','5.0*x')
})

test('checks the CAS command results and algebraic equivalence in the shipped Giac worker',async({page})=>{
  await open(page)
  const answers=await page.evaluate(async()=>{
    const worker=new Worker('cas/worker.js')
    let id=0
    const run=(expression:string,preserveForm=false):Promise<string>=>new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(new Error(data.error)):resolve(data.result)
      worker.onerror=reject
      worker.postMessage({id:++id,request:{expression,degrees:false,numeric:false,bindings:[],preserveForm}})
    })
    try {
      const factor=await run('factor(x^2-5*x+6)',true),expanded=await run('expand((x+1)^2)',true)
      const sameFactor=await run('normal(('+factor+')-(x-2)*(x-3))')
      const sameExpansion=await run('normal(('+expanded+')-(x^2+2*x+1))')
      return {
        factor,expanded,sameFactor,sameExpansion,
        complexFactor:await run('cfactor(x^2+1)',true),
        simplified:await run('simplify((x^2-1)/(x-1))'),
        partial:await run('propfrac((x^2+1)/(x-1))',true),
        denominator:await run('comDenom(1/x+1/(x+1))',true),
        zeros:await run('zeros(x^2-1,x)'),
        integral:await run('normal(integrate(2*x,x))'),
        limit:await run('limit(sin(x)/x,x,0)'),
        sum:await run('sum(x,x,1,4)'),
        product:await run('product(x,x,1,4)'),
        taylor:await run('taylor(exp(x),x,3,0)',true),
        ode:await run('desolve(diff(y(x),x)=y(x),y(x))'),
        length:await run('arclen(x,x,0,1)'),
      }
    } finally {worker.terminate()}
  })
  expect(answers).toMatchObject({sameFactor:'0',sameExpansion:'0'})
  expect(answers.factor).toMatch(/\)\*\(/u)
  expect(answers.expanded).not.toMatch(/\(x\+1\)\^2/u)
  expect(answers.complexFactor).toMatch(/^\(x[+-]i\)\*\(x[+-]i\)$/u)
  expect(answers).toMatchObject({simplified:'x+1',partial:'x+1+2/(x-1)',denominator:'(2*x+1)/(x^2+x)',
    integral:'x^2',limit:'1',sum:'10',product:'24',length:'sqrt(2)'})
  expect(JSON.parse(answers.zeros).sort()).toEqual([-1,1])
  expect(answers.taylor).toContain('x^3')
  expect(answers.ode).toContain('exp(x)')
})

test('runs nSolve with a starting guess, differentiates, and overrides Exact/Approx per expression',async({page})=>{
  await open(page)
  await mode(page,'cas',1)
  await press(page,'apps','0','variable','square','second','math','1','2','comma',
    'variable','second','math','1','1','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','1.414213562')
  await press(page,'apps','right','1','sin','variable','close','comma','variable','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','cos(x)')
  await press(page,'1','divide','3','apps','left','2','enter')
  await expect(read(page)).toHaveAttribute('data-answer','.3333333333')
  await mode(page,'exactApprox',2)
  await press(page,'apps','left','1','decimal','2','5','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','1/4')
})

test('reopens offline with a CAS definition and an exact MathPrint result',async({page,context})=>{
  await open(page)
  await mode(page,'cas',1)
  await press(page,'apps','left','3','alpha','cos','open','variable','close','second','math','1','variable','square','add','1','enter')
  await expect(read(page)).toHaveAttribute('data-answer','Done')
  await press(page,'alpha','cos','open','3','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','10')
  await context.setOffline(true)
  await page.close()
  const restored=await context.newPage()
  expect((await restored.goto(base))?.fromServiceWorker()).toBe(true)
  await restored.locator('[data-key="enter"]').waitFor()
  await expect(read(restored)).toHaveAttribute('data-cas','ON')
  await expect(read(restored)).toHaveAttribute('data-cas-status','')
  await press(restored,'alpha','cos','open','4','close','enter')
  await expect(read(restored)).toHaveAttribute('data-answer','17')
  await press(restored,'apps','left','4','alpha','cos','enter')
  await expect(read(restored)).toHaveAttribute('data-answer','Done')
  await press(restored,'alpha','cos','open','4','close','enter')
  await expect(read(restored)).toHaveAttribute('data-answer','f*4')
})

test('evaluates derivatives and both types of integrals and saves Show +C offline',async({page,context})=>{
  await open(page)
  await mode(page,'cas',1)
  await calculus(page,'1','variable','power','3','right','comma','variable','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','3*x^2')
  await calculus(page,'1','sin','variable','close','comma','variable','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','cos(x)')
  await press(page,'9','store','alpha','program','enter')
  await calculus(page,'2','2','variable','comma','variable','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','x^2+C')
  await calculus(page,'2','2','variable','comma','variable','comma','5','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','x^2+5')
  await calculus(page,'2','variable','square','comma','variable','comma','0','comma','3','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','9')
  await mode(page,'showIntegrationConstant',1)
  await context.setOffline(true)
  expect((await page.reload())?.fromServiceWorker()).toBe(true)
  await expect(read(page)).toHaveAttribute('data-cas','ON')
  await expect(read(page)).toHaveAttribute('data-cas-status','')
  await calculus(page,'2','2','variable','comma','variable','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','x^2')
})

test('finds two-sided, one-sided, and infinite limits and evaluates sums offline',async({page,context})=>{
  await open(page)
  await context.setOffline(true)
  await mode(page,'cas',1)
  await calculus(page,'3','sin','variable','close','divide','variable','comma','variable','comma','0','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','1')
  const reciprocal=['1','divide','variable','comma','variable','comma','0']
  await calculus(page,'3',...reciprocal,'comma','1','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','∞')
  await calculus(page,'3',...reciprocal,'comma','negate','1','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','-∞')
  await calculus(page,'3',...reciprocal,'close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','undef')
  await calculus(page,'3','variable','comma','variable','comma','apps','right','0','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','∞')
  await calculus(page,'3','variable','comma','variable','comma','negate','apps','right','0','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','-∞')
  await calculus(page,'4','variable','square','comma','variable','comma','1','comma','3','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','14')
  await calculus(page,'4','1','divide','variable','square','comma','variable','comma','1','comma','apps','right','0','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','π^2/6')
  await calculus(page,'3','math','right','1','variable','right','divide','variable','comma','variable','comma','0','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','undef')
})

test('returns a Taylor polynomial and solves first- and second-order equations with optional initial conditions',async({page})=>{
  await open(page)
  await mode(page,'cas',1)
  await calculus(page,'6','second','divide','power','variable','right','comma','variable','comma','3','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','1+x+1/2*x^2+1/6*x^3')
  await calculus(page,'6','1','divide','variable','comma','variable','comma','3','close','enter')
  await expect(read(page)).toHaveAttribute('data-answer','taylor(1/x,x,3,0)')
  const y=['alpha','1'], prime=['apps','right','9'], equals=['second','math','1']
  const and=['second','math','right','1']
  const first=[...y,...prime,...equals,...y]
  const second=[...y,...prime,...prime,'add',...y,...equals,'0']
  const variables=['comma','variable','comma',...y,'close','enter']
  const at0=['open','0','close',...equals]
  await calculus(page,'7',...first,...variables)
  await expect(read(page)).toHaveAttribute('data-answer','y=C*e^x')
  await calculus(page,'7',...first,...and,...y,...at0,'2',...variables)
  await expect(read(page)).toHaveAttribute('data-answer','y=2*e^x')
  await calculus(page,'7',...second,...variables)
  await expect(read(page)).toHaveAttribute('data-answer',/^(y=C₁\*cos\(x\)\+C₂\*sin\(x\)|y=C₂\*sin\(x\)\+C₁\*cos\(x\))$/u)
  await calculus(page,'7',...second,...and,...y,...at0,'0',...and,...y,...prime,...at0,'1',...variables)
  await expect(read(page)).toHaveAttribute('data-answer','y=sin(x)')
})
