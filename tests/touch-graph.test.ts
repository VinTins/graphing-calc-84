import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { graphCoefficients } from '../src/graph-coefficients'
import { GraphMath } from '../src/graph-math'
import { RelationGrid, graphRelation, relationContains, strictBoundary } from '../src/graph-relations'
import { activeWindow, initialGraph, standardWindow } from '../src/graph-state'
import { closestOnSegment, gestureWindow, type Position } from '../src/graph-touch'
import { initialModes } from '../src/modes'
import { D } from '../src/numbers'

const modes=initialModes()
const window=standardWindow('FUNC','RADIAN')
const memory={ans:'0',variables:{}}

function withCurve(tokens:string[]) {
  const graph=initialGraph()
  graph.equations.FUNC[0].tokens=tokens
  return graph
}

function setup(tokens:string[]) {
  const store=createCalculatorStore()
  store.patch({graph:withCurve(tokens)})
  const calculator=new Calculator(store,{backup(){},restore(){},reset(){}},()=>{})
  return {store,calculator}
}

function shaded(polygons:Position[][],point:Position):boolean {
  return polygons.some(polygon=>polygon.every((a,i)=>{
    const b=polygon[(i+1)%polygon.length]
    return (b.x-a.x)*(point.y-a.y)-(b.y-a.y)*(point.x-a.x)>=-1e-12
  }))
}

describe('touch graphing',()=>{
  it('keeps the pinch focus under the fingers and pans from the same saved window until release',()=>{
    const {store,calculator}=setup(['X','²'])
    calculator.press('graph')
    const base=calculator.touchGraphWindow()!
    expect(gestureWindow(base,{x:.25,y:.25},{x:.25,y:.25},2))
      .toMatchObject({Xmin:'-7.5',Xmax:'2.5',Ymin:'-2.5',Ymax:'7.5',Xscl:'1',Yscl:'1'})
    expect(calculator.moveGraphByTouch(base,{x:.5,y:.5},{x:.6,y:.4},1,true)).toBe(true)
    expect(activeWindow(store.state.graph,modes)).toMatchObject({Xmin:'-12',Xmax:'8',Ymin:'-12',Ymax:'8'})
    expect(calculator.moveGraphByTouch(base,{x:.5,y:.5},{x:.7,y:.4},1,false)).toBe(true)
    expect(activeWindow(store.state.graph,modes).Xmin).toBe('-14')
    expect(store.state.graph.previous.FUNC).toEqual(window)
    calculator.previousGraphByTouch()
    expect(activeWindow(store.state.graph,modes)).toEqual(window)
  })

  it('snaps to the curve and leaves a calculator prompt alone',()=>{
    const {store,calculator}=setup(['X','²'])
    calculator.press('graph')
    const hit=closestOnSegment({x:2,y:5.5},{x:1,y:1},{x:3,y:9})
    expect(hit.point).not.toEqual({x:2,y:5.5})
    calculator.traceGraphByTouch({curve:0,parameter:new D(2)})
    expect(store.state.graph.plot).toMatchObject({intent:'trace',x:'2',y:'4',visible:true})
    calculator.press('zoom');calculator.press('1')
    expect(calculator.touchGraphWindow()).toBeUndefined()
    expect(calculator.moveGraphByTouch(window,{x:.5,y:.5},{x:.7,y:.4},2,true)).toBe(false)
    expect(store.state.graph.plot?.intent).toBe('box')
  })

  it('draws the implicit circle through (3,4) and (−5,0) and preserves ordinary comparison functions',()=>{
    const graph=withCurve(['X','²','+','Y','²','=','2','5'])
    graph.equations.FUNC[1].tokens=['X','>','2']
    const math=new GraphMath(graph,modes,memory)
    expect(math.curves()).toEqual([1])
    expect(math.point(1,new D(3)).y.toString()).toBe('1')
    const value=(x:InstanceType<typeof D>,y:InstanceType<typeof D>)=>math.safeRelationValue(0,x,y)
    expect(value(new D(3),new D(4))!.isZero()).toBe(true)
    expect(value(new D(-5),new D(0))!.isZero()).toBe(true)
    const circle=new RelationGrid(window,value,'=').sample()
    for (const target of [{x:.65,y:.3},{x:.25,y:.5}]) {
      expect(circle.boundary.some(path=>path.some(point=>Math.hypot(point.x-target.x,point.y-target.y)<1e-8))).toBe(true)
    }
    expect(circle.shading).toHaveLength(0)
    expect(math.columns().map(column=>column.name)).toEqual(['Y2'])
  })

  it('shades the correct side for greater and less inequalities and distinguishes their boundaries',()=>{
    const tokens=['Y','>','2','X','+','1']
    const math=new GraphMath(withCurve(tokens),modes,memory)
    expect(graphRelation(tokens)?.operator).toBe('>')
    const value=(x:InstanceType<typeof D>,y:InstanceType<typeof D>)=>math.safeRelationValue(0,x,y)
    expect(relationContains('>',value(new D(0),new D(2))!)).toBe(true)
    expect(relationContains('>',value(new D(0),new D(0))!)).toBe(false)
    expect(relationContains('≥',new D(0))).toBe(true)
    expect(relationContains('>',new D(0))).toBe(false)
    expect(strictBoundary('>')).toBe(true)
    expect(strictBoundary('≥')).toBe(false)
    const greater=new RelationGrid(window,value,'>').sample()
    const less=new RelationGrid(window,value,'≤').sample()
    expect(shaded(greater.shading,{x:.5,y:.4})).toBe(true)
    expect(shaded(greater.shading,{x:.5,y:.5})).toBe(false)
    expect(shaded(less.shading,{x:.5,y:.4})).toBe(false)
    expect(shaded(less.shading,{x:.5,y:.5})).toBe(true)
  })
})

describe('graph coefficients',()=>{
  it('starts an unstored coefficient at one for graphing and redraws the traced point from four to eight',()=>{
    const {store,calculator}=setup(['A','X','²'])
    calculator.press('trace');calculator.press('2');calculator.press('enter')
    expect(store.state.graph.plot).toMatchObject({x:'2',y:'4'})
    expect(store.state.memory.variables).toEqual({})
    expect(graphCoefficients(store.state.graph,store.state.memory.variables)).toEqual(['A'])
    expect(calculator.setGraphSlider('A','2')).toBe(true)
    expect(store.state.graph.plot).toMatchObject({x:'2',y:'8'})
    expect(store.state.memory.variables.A).toBe('2')
    expect(graphCoefficients(store.state.graph,store.state.memory.variables)).toEqual(['A'])
    expect(calculator.setGraphSlider('A','2',{min:'0',max:'2',step:'0'})).toBe(false)
  })

  it('links editable ranges and selected coefficients through backup, reset, and restore',()=>{
    const {store,calculator}=setup(['A','X','²','+','B'])
    calculator.press('graph')
    expect(graphCoefficients(store.state.graph,store.state.memory.variables)).toEqual(['A','B'])
    calculator.selectGraphSlider('B')
    expect(calculator.setGraphSlider('B','3.2',{min:'0',max:'5',step:'.5'})).toBe(true)
    expect(store.state.memory.variables.B).toBe('3')
    const backup=store.snapshot()
    store.reset()
    expect(store.state.graph.sliders).toEqual({})
    expect(store.state.graph.selectedSlider).toBeNull()
    store.restore(backup)
    expect(store.state.graph.sliders.B).toEqual({min:'0',max:'5',step:'0.5'})
    expect(store.state.graph.selectedSlider).toBe('B')
    expect(store.state.memory.variables.B).toBe('3')
  })

  it('migrates schema 15 and its saved graph databases without losing equations, windows, or variables',()=>{
    const {store}=setup(['A','X','²'])
    const graph=store.state.graph
    graph.windows.FUNC={...window,Xmin:'-5'}
    store.patch({memory:{ans:'12',variables:{A:'3'}}})
    const {sliders:_ranges,selectedSlider:_selected,...oldGraph}=graph
    const saved=store.snapshot()
    store.restore({schemaVersion:15,slices:{...saved.slices,graph:oldGraph,
      program:{...store.state.program,graphDatabases:{'1':{graph:oldGraph,mode:'FUNC'}}}}})
    expect(store.state.graph).toEqual(graph)
    expect(store.state.program.graphDatabases['1'].graph).toEqual(graph)
    expect(store.state.memory).toEqual({ans:'12',variables:{A:'3'}})
    expect(graphCoefficients(store.state.graph,store.state.memory.variables)).toEqual([])
  })
})
