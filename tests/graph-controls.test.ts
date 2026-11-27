import { describe, expect, it, vi } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { graphPrompt } from '../src/graph-controller'
import { activeWindow } from '../src/graph-state'

function setup() {
  const store=createCalculatorStore()
  const notice=vi.fn()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined,notice)
  const press=(...keys:string[])=>keys.forEach(key=>calc.press(key))
  const graph=()=>store.state.graph
  const prompt=()=>graphPrompt(graph().plot!,store.state.modes.graph)
  const window=()=>activeWindow(graph(),store.state.modes)
  return {store,notice,press,graph,prompt,window}
}

describe('graph editors and plotting keys',()=>{
  it('edits Y=, toggles the curve, changes its style, and traces it',()=>{
    const {press,graph,notice}=setup()
    press('y-equations','variable','square','subtract','4')
    expect(graph().equations.FUNC[0].tokens).toEqual(['X','²','-','4'])
    press('y-equations','left','enter')
    expect(graph().equations.FUNC[0].enabled).toBe(false)
    press('enter','left','enter','right','down','right','enter')
    expect(graph().equations.FUNC[0]).toMatchObject({enabled:true,style:1,color:1})
    press('trace','3','enter')
    expect(graph().plot).toMatchObject({intent:'trace',parameter:'3',x:'3',y:'5'})
    expect(notice).not.toHaveBeenCalled()
  })

  it('inserts home shortcuts in the equation editor and calls YVAR from home',()=>{
    const {press,graph,store}=setup()
    press('y-equations','alpha','y-equations','1','1','down','2','right','multiply','variable')
    expect(graph().equations.FUNC[0].tokens).toEqual(['mp:frac','1','mp:next','2','mp:end','×','X'])
    press('second','mode','alpha','trace','1','open','4','close','enter')
    expect(store.state.memory.ans).toBe('2')
  })

  it('edits WINDOW, stores FORMAT options, and returns to an erroneous equation using Goto',()=>{
    const {press,graph,window,store}=setup()
    press('window','negate','5','enter')
    expect(window().Xmin).toBe('-5')
    press('second','zoom','right','enter','down','down','right','right','enter')
    expect(graph().format).toMatchObject({coordinates:'PolarGC',grid:'GridLine'})
    press('y-equations','1','add','graph')
    expect(store.state.screen).toMatchObject({kind:'error',fromGraph:true,code:'SYNTAX'})
    press('2')
    expect(graph().view).toMatchObject({panel:'equations',row:0,cursor:2})
    press('2','graph')
    expect(graph().view.panel).toBe('plot')
  })
})

describe('CALC prompts and zoom memory',()=>{
  it('uses Left Bound, Right Bound and Guess and saves intersect-style coordinates',()=>{
    const {press,graph,prompt,store}=setup()
    press('y-equations','variable','square','subtract','4','graph','second','trace','2')
    expect(prompt()).toBe('Left Bound?')
    press('negate','3','enter')
    expect(prompt()).toBe('Right Bound?')
    press('0','enter')
    expect(prompt()).toBe('Guess?')
    press('negate','2','enter')
    expect(graph().plot).toMatchObject({intent:'result',x:'-2',y:'0',result:{label:'zero'}})
    expect(store.state.memory.variables).toMatchObject({X:'-2',Y:'0'})
  })

  it('prompts for two curves and a guess for intersections and two limits for integrals',()=>{
    const {press,graph,prompt}=setup()
    press('y-equations','variable','enter','2','graph','second','trace','5')
    expect(prompt()).toBe('First curve?')
    press('enter')
    expect(prompt()).toBe('Second curve?')
    press('enter')
    expect(prompt()).toBe('Guess?')
    press('2','enter')
    expect(graph().plot?.result?.amount).toBe('2')
    press('second','trace','7')
    expect(prompt()).toBe('Lower Limit?')
    press('0','enter','2','enter')
    expect(graph().plot?.result).toMatchObject({label:'∫f(x)dx',amount:'2',integral:['0','2']})
  })

  it('uses box, in, out and integer zoom and restores previous and saved windows',()=>{
    const {press,window,graph,prompt}=setup()
    const standard=window()
    press('zoom','right','2')
    expect(graph().zoomMemory.FUNC).toEqual(standard)
    press('zoom','2')
    expect(prompt()).toBe('Center?')
    press('enter')
    expect(window().Xmax).toBe('2.5')
    press('zoom','right','1')
    expect(window()).toEqual(standard)
    press('zoom','3','enter')
    expect(window().Xmax).toBe('40')
    press('zoom','right','3')
    expect(window()).toEqual(standard)
    press('zoom','1')
    expect(prompt()).toBe('First corner?')
    press('left','down','enter','right','right','up','up')
    expect(prompt()).toBe('Second corner?')
    press('enter')
    expect(Number(window().Xmax)-Number(window().Xmin)).toBeLessThan(1)
    press('zoom','8','enter')
    expect(window().Xscl).toBe('10')
    press('zoom','right','4','2','enter','3','enter')
    expect(graph().factors).toEqual(['2','3'])
  })

  it('pans when tracing past the window and recenters on ENTER without a draft',()=>{
    const {press,window,graph}=setup()
    press('y-equations','variable','trace','1','0','enter','right')
    expect(window()).toMatchObject({Xmin:'0',Xmax:'20'})
    expect(Number(graph().plot!.x)).toBeGreaterThan(10)
    const {x,y}=graph().plot!
    press('enter')
    expect(Number(window().Xmin)).toBeCloseTo(Number(x)-10,9)
    expect(Number(window().Ymax)).toBeCloseTo(Number(y)+10,9)
    expect(graph().plot?.intent).toBe('trace')
  })
})

describe('tables',()=>{
  it('uses TBLSET start and step and stores independent and dependent Ask values',()=>{
    const {press,graph,store}=setup()
    press('y-equations','variable','square','second','window','2','enter','decimal','5','enter')
    expect(graph().table).toMatchObject({start:'2',step:'0.5'})
    press('second','graph')
    expect(graph().view).toMatchObject({panel:'table',row:0,column:0})
    press('second','window','down','down','right')
    expect(graph().table.independent).toBe('Auto')
    press('enter','down','right','enter','second','graph')
    press('3','enter','up','right','enter')
    expect(graph().table).toMatchObject({independent:'Ask',dependent:'Ask',manual:['3'],revealed:['FUNC:0:1']})
    expect(store.state.screen.kind).toBe('graph')
  })
})
