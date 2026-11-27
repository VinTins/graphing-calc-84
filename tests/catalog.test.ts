import { describe,expect,it,vi } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { catalogItems,catalogJump } from '../src/catalog'

function setup() {
  const store=createCalculatorStore(),notice=vi.fn()
  const calculator=new Calculator(store,{backup(){},restore(){},reset(){}},()=>{},notice)
  const press=(...ids:string[])=>ids.forEach(id=>calculator.press(id))
  const selected=()=>store.state.screen.kind==='catalog'?catalogItems[store.state.screen.selected].label:undefined
  const select=(label:string)=>{
    const screen=store.state.screen
    if(screen.kind!=='catalog')throw new Error('Open the catalog first')
    const found=catalogItems.findIndex(item=>item.label===label)
    if(found<0)throw new Error('Unknown catalog label '+label)
    store.patch({screen:{...screen,selected:found}})
    press('enter')
  }
  return {calculator,store,notice,press,select,selected}
}

describe('alphabetical CATALOG',()=>{
  it('keeps unique command labels, groups numbered commands by letter and puts symbols at the end',()=>{
    const labels=catalogItems.map(item=>item.label)
    expect(labels.length).toBeGreaterThan(300)
    expect(new Set(labels).size).toBe(labels.length)
    expect(catalogItems.filter(item=>item.letter).map(item=>item.letter)).toEqual(
      catalogItems.filter(item=>item.letter).map(item=>item.letter).sort())
    expect(labels).toEqual(expect.arrayContaining(['1-PropZInt(','2-SampTTest','StoPic','X1T','Wait','UnArchive','ZTrig','Str9','√(']))
    expect(catalogItems.find(item=>item.label==='1-PropZInt(')?.letter).toBe('P')
    expect(catalogItems.find(item=>item.label==='2-SampTTest')?.letter).toBe('S')
    expect(labels[catalogJump('θ')]).toBe('!')
  })

  it('jumps by unlocked letters, wraps at the catalog ends, and pastes a MathPrint template into Home',()=>{
    const {store,press,select,selected}=setup()
    press('second','0','up')
    expect(selected()).toBe(catalogItems.at(-1)?.label)
    press('down','8')
    expect(selected()).toBe(catalogItems[catalogJump('P')].label)
    press('alpha','math')
    expect(selected()).toBe(catalogItems[catalogJump('P')].label)
    press('alpha','3')
    expect(selected()).toBe('!')
    select('abs(')
    expect(store.state.home.input).toEqual(['mp:abs','mp:end'])
    press('negate','7','enter')
    expect(store.state.memory.ans).toBe('7')
  })

  it('pastes atomic Classic tokens into the program editor and shows a milestone for deferred commands',()=>{
    const {store,notice,press,select}=setup()
    press('program','left','1','math','enter','second','0')
    select('OpenLib(')
    expect(notice).toHaveBeenCalledWith('This command is unavailable in the web app.')
    expect(store.state.program.programs.A).toEqual([[]])
    select('abs(')
    expect(store.state.program.programs.A).toEqual([['abs(']])
    expect(store.state.screen.kind).toBe('program')
    press('second','0')
    select('Pause')
    expect(store.state.program.programs.A[0]).toEqual(['abs(','Pause'])
  })

  it('shows Catalog Help for a highlighted function and pastes its typed argument',()=>{
    const {store,press}=setup()
    press('second','0','math','add')
    expect(store.state.screen).toMatchObject({kind:'catalog',help:{draft:[],cursor:0}})
    press('negate','9','close','enter','enter')
    expect(store.state.memory.ans).toBe('9')
    expect(store.state.home.transcript.at(-1)?.tokens).toEqual(['abs(','neg','9',')'])
  })

  it('dispatches mode, zoom and statistics commands from the alphabetical list',()=>{
    const {store,press,select}=setup()
    press('second','0');select('Degree');press('enter')
    expect(store.state.modes.angle).toBe('DEGREE')
    press('second','0');select('ZQuadrant1');press('enter')
    expect(store.state.graph.windows.FUNC?.Xmin).toBe('0')
    press('second','mode','second','0');select('ANOVA(');press('enter')
    expect(store.state.stats.view).toMatchObject({panel:'form',command:'ANOVA'})
  })

  it('keeps only the calculator hardware entries unavailable',()=>{
    expect(catalogItems.filter(item=>!item.token).map(item=>item.label)).toEqual([
      'ExecLib(','GarbageCollect','Get(','GetCalc(','OpenLib(','Send(',
    ])
  })

  it('stores strings from the catalog, calculates their length and pastes an old string answer',()=>{
    const {store,press,select}=setup()
    press('alpha','add','alpha','math','alpha','apps','alpha','add','store','second','0')
    select('Str1')
    press('enter','second','0')
    expect(store.state.program.strings.Str1).toBe('AB')
    select('length(')
    press('second','0')
    select('Str1')
    press('close','enter')
    expect(store.state.memory.ans).toBe('2')
    press('up','up','up','enter','enter')
    expect(store.state.home.transcript.at(-1)?.stringValue).toBe('AB')
    const restored=createCalculatorStore()
    restored.restore(store.snapshot())
    expect(restored.state.program.stringAns).toBe('AB')
    expect(restored.state.home.transcript.at(-1)?.stringValue).toBe('AB')
  })
})
