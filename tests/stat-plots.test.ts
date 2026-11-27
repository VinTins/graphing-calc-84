import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { activeWindow, standardWindow } from '../src/graph-state'
import { evaluate } from '../src/math'
import { openPersistence } from '../src/persistence'
import { buildStatPlot, zoomStatistics } from '../src/stat-plots'
import { initialStats } from '../src/stats-state'

function setup() {
  const store=createCalculatorStore()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
  return {store,press:(...keys:string[])=>keys.forEach(key=>calc.press(key))}
}

describe('STAT EDIT and saved lists',()=>{
  it('edits, indexes and stores list values from the ordinary keypad',()=>{
    const {store,press}=setup()
    press('stat','1','1','enter','2','enter','3','enter','right','2','enter','4','enter','6','enter')
    expect(store.state.stats.lists).toMatchObject({L1:['1','2','3'],L2:['2','4','6']})
    press('second','mode','second','1','open','2','close','enter')
    expect(store.state.memory.ans).toBe('2')
    press('5','store','second','1','open','4','close','enter')
    expect(store.state.stats.lists.L1).toEqual(['1','2','3','5'])
    expect(evaluate(['{','2',',','4','}','→','∟DATA']).list).toEqual({name:'∟DATA',values:['2','4']})
  })

  it('creates a named list in the editor and retains hidden columns in storage',()=>{
    const {store,press}=setup()
    press('stat','1',...Array<string>(6).fill('right'),'inverse','math','enter','7','enter','up','up','delete')
    expect(store.state.stats.lists['∟DA']).toEqual(['7'])
    expect(store.state.stats.columns).not.toContain('∟DA')
  })

  it('sets up selected list columns and restores L1 through L6 with no arguments',()=>{
    const {store,press}=setup()
    press('stat','5','second','2','comma','second','5','enter')
    expect(store.state.stats.columns).toEqual(['L2','L5'])
    press('stat','5','enter')
    expect(store.state.stats.columns).toEqual(['L1','L2','L3','L4','L5','L6'])
  })

  it('migrates M3 data and preserves lists and active STAT PLOT screens in a backup',async()=>{
    const {store,press}=setup()
    press('1','enter','y-equations','variable','second','mode')
    const {stats:_added,...prior}=store.snapshot().slices
    const disk=await openPersistence(store,{name:crypto.randomUUID()})
    disk.restore(JSON.stringify({schemaVersion:5,slices:prior}))
    expect(store.state.home.transcript[0].result).toBe('1')
    expect(store.state.graph.equations.FUNC[0].tokens).toEqual(['X'])
    expect(store.state.stats).toEqual(initialStats())
    press('stat','1','4','enter','second','y-equations','1','enter','down')
    const saved=store.snapshot()
    const backup=disk.backup()
    store.reset()
    disk.restore(backup)
    expect(store.snapshot()).toEqual(saved)
    disk.close()
  })
})

describe('STAT PLOT, TRACE and ZoomStat',()=>{
  const window=standardWindow('FUNC','RADIAN')

  it('fits all enabled scatter plots, ignores disabled plots and keeps zoom memory',()=>{
    const {store,press}=setup()
    const stats=initialStats()
    stats.lists.L1=['100','120','130'];stats.lists.L2=['-500','30','45']
    stats.lists.L3=['300'];stats.lists.L4=['600']
    stats.lists.L5=['100000'];stats.lists.L6=['-100000']
    stats.plots[1]={...stats.plots[1],enabled:true,x:'L3',y:'L4'}
    stats.plots[2]={...stats.plots[2],x:'L5',y:'L6'}
    store.patch({stats})
    press('second','y-equations','1','enter','zoom','9')
    expect(store.state.screen.kind).toBe('graph')
    const chosen=activeWindow(store.state.graph,store.state.modes)
    expect(Number(chosen.Xmin)).toBeLessThan(100)
    expect(Number(chosen.Xmax)).toBeGreaterThan(300)
    expect(Number(chosen.Xmax)).toBeLessThan(100000)
    expect(Number(chosen.Ymin)).toBeLessThan(-500)
    expect(Number(chosen.Ymax)).toBeGreaterThan(600)
    expect(store.state.graph.previous.FUNC).toEqual(window)
    press('trace','right')
    expect(store.state.graph.plot).toMatchObject({curve:10,x:'120',y:'30'})
    press('zoom','right','1')
    expect(activeWindow(store.state.graph,store.state.modes)).toEqual(window)
  })

  it('draws linked points and normal probability plots using the chosen data axis',()=>{
    const stats=initialStats()
    stats.lists.L1=['3','1','2'];stats.lists.L2=['4','9','6']
    stats.plots[0]={...stats.plots[0],enabled:true,type:'xyLine'}
    expect(buildStatPlot(stats,0,window).points.map(p=>p.x.toString())).toEqual(['3','1','2'])
    stats.plots[0]={...stats.plots[0],type:'Normal probability',axis:'Y'}
    const normal=buildStatPlot(stats,0,window).points
    expect(normal.map(p=>p.y.toString())).toEqual(['1','2','3'])
    expect(normal[1].x.isZero()).toBe(true)
    expect(normal[0].x.toString()).toBe(normal[2].x.neg().toString())
  })

  it('uses documented histogram bins, weighted counts and box plot X-only zoom',()=>{
    const stats=initialStats()
    stats.lists.L1=Array.from({length:10},(_,i)=>String(i+1))
    stats.plots[0]={...stats.plots[0],enabled:true,type:'Histogram'}
    const zoom=zoomStatistics(stats,window)
    expect(zoom).toMatchObject({Xmin:'1',Xmax:'10',Xscl:'2.25'})
    expect(buildStatPlot(stats,0,zoom).bars?.map(bar=>bar.count.toNumber())).toEqual([3,2,2,3])
    stats.lists.L1=['1','1','2','3','4','5','6','99']
    stats.plots[0].type='Modified box'
    const box=buildStatPlot(stats,0,window).box!
    expect(box.outliers.map(String)).toEqual(['99'])
    expect(zoomStatistics(stats,window)).toMatchObject({Ymin:'-10',Ymax:'10',Yscl:'1'})
  })

  it('reports no active plots and mismatched list dimensions as calculator errors',()=>{
    const stats=initialStats()
    expect(()=>zoomStatistics(stats,window)).toThrow(expect.objectContaining({code:'INVALID DIM'}))
    stats.lists.L1=['1','2'];stats.lists.L2=['4'];stats.plots[0].enabled=true
    expect(()=>zoomStatistics(stats,window)).toThrow(expect.objectContaining({code:'DIM MISMATCH'}))
  })
})
