import { describe,expect,it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { initialGraph,initialSurface,standardWindow } from '../src/graph-state'
import { initialModes } from '../src/modes'
import { moveCamera,projection,SurfaceMath,validateSurfaceWindow } from '../src/surface-math'

const actions={backup(){},restore(){},reset(){}}
const modes={...initialModes(),graph:'3D'} as const
const memory={ans:'0',variables:{X:'9',Y:'9'}}
const withEquation=(tokens:string[])=>{
  const graph=initialGraph()
  graph.equations['3D'][0].tokens=tokens
  return graph
}

describe('3D math and controls',()=>{
  it('uses both independent variables and traces x²+y² to (1, 2, 5)',()=>{
    const math=new SurfaceMath(withEquation(['X','²','+','Y','²']),modes,memory)
    expect(math.grid).toBe(20)
    expect(math.trace(0,11,12)).toEqual({curve:0,ix:11,iy:12,x:'1',y:'2',z:'5'})
  })

  it('samples the full grid and clips triangles and grid edges at the z planes',()=>{
    const constant=new SurfaceMath(withEquation(['2']),modes,memory).mesh(0,'#72b9ff')
    expect(constant.points).toHaveLength(441)
    expect(constant.edges).toHaveLength(840)
    expect(constant.faces).toHaveLength(800)
    const graph=withEquation(['X'])
    graph.windows['3D']={...standardWindow('3D','RADIAN'),Zmin:'-1',Zmax:'1'}
    const clipped=new SurfaceMath(graph,modes,memory).mesh(0,'#72b9ff')
    expect(clipped.faces.length).toBeGreaterThan(0)
    expect(clipped.faces.length).toBeLessThan(constant.faces.length)
    expect(clipped.faces.every(face=>face.vertices.every(([, ,z])=>z>=-1&&z<=1))).toBe(true)
    expect(clipped.edges.every(edge=>edge.every(([, ,z])=>z>=-1&&z<=1))).toBe(true)
  })

  it('leaves holes for non-real samples and validates the grid and window',()=>{
    const math=new SurfaceMath(withEquation(['√(','X',')']),modes,memory)
    expect(math.trace(0,0,0).z).toBeNull()
    expect(math.mesh(0,'#72b9ff').points.filter(point=>point===undefined).length).toBe(210)
    const window=standardWindow('3D','RADIAN')
    expect(()=>validateSurfaceWindow({...window,Grid:'2.5'})).toThrow('ERR:WINDOW RANGE')
    expect(()=>validateSurfaceWindow({...window,Zmax:window.Zmin})).toThrow('ERR:WINDOW RANGE')
  })

  it('rotates and zooms independently of expressions and the window',()=>{
    const store=createCalculatorStore(),calc=new Calculator(store,actions,()=>{})
    const graph=withEquation(['X','²','+','Y','²'])
    graph.windows['3D']=standardWindow('3D','RADIAN')
    store.patch({modes,graph})
    calc.press('graph');calc.press('right');calc.press('add')
    expect(store.state.graph.surface).toMatchObject({yaw:30,pitch:20,zoom:1.25})
    expect(store.state.graph.equations['3D']).toBe(graph.equations['3D'])
    expect(store.state.graph.windows['3D']).toBe(graph.windows['3D'])
    const view=moveCamera(initialSurface(),350,200,99)
    expect(view).toMatchObject({yaw:10,pitch:89,zoom:8})
    expect(projection(view)([1,1,1])).not.toEqual(projection(initialSurface())([1,1,1]))
  })

  it('traces multiple enabled surfaces, including z9, and skips a disabled equation',()=>{
    const graph=withEquation(['X','²','+','Y','²'])
    graph.equations['3D'][1]={...graph.equations['3D'][1],tokens:['9'],enabled:false}
    graph.equations['3D'][8].tokens=['Y','²']
    const store=createCalculatorStore(),calc=new Calculator(store,actions,()=>{})
    store.patch({modes,graph})
    calc.press('trace')
    expect(store.state.graph.surface.trace?.curve).toBe(0)
    calc.press('trace');calc.press('up');calc.press('up')
    expect(store.state.graph.surface.trace).toMatchObject({curve:8,x:'0',y:'2',z:'4'})
  })
})

describe('3D graph state',()=>{
  it('migrates schema 12 saves and graph databases while keeping the old graph and draft',()=>{
    const source=createCalculatorStore(),target=createCalculatorStore()
    const graph=source.state.graph
    graph.equations.FUNC[0].tokens=['X','²']
    graph.view={panel:'window',row:0,column:0,draft:['neg','5'],cursor:1}
    const {surface:_surface,equations:{'3D':_surfaces,...equations},...earlier}=graph
    const oldGraph={...earlier,equations}
    const snapshot=source.snapshot()
    target.restore({schemaVersion:12,slices:{...snapshot.slices,graph:oldGraph,
      program:{...source.state.program,graphDatabases:{'1':{mode:'FUNC',graph:oldGraph}}}}})
    expect(target.state.graph.equations.FUNC[0].tokens).toEqual(['X','²'])
    expect(target.state.graph.view).toEqual(graph.view)
    expect(target.state.graph.equations['3D']).toHaveLength(9)
    expect(target.state.graph.surface).toEqual(initialSurface())
    expect(target.state.program.graphDatabases['1'].graph).toEqual(target.state.graph)
  })

  it('round-trips 3D settings through a backup, rejects corrupt camera data, and clears on reset',()=>{
    const source=createCalculatorStore(),target=createCalculatorStore()
    const graph=withEquation(['X','²','+','Y','²'])
    graph.surface={yaw:80,pitch:15,zoom:1.25,wireframe:true,trace:{curve:0,ix:11,iy:12,x:'1',y:'2',z:'5'}}
    source.patch({graph,modes,screen:{kind:'graph'}})
    const backup=source.snapshot()
    target.restore(JSON.parse(JSON.stringify(backup)))
    expect(target.snapshot()).toEqual(backup)
    expect(()=>target.restore({...backup,slices:{...backup.slices,graph:{...graph,surface:{...graph.surface,zoom:-1}}}})).toThrow()
    expect(target.snapshot()).toEqual(backup)
    const calculator=new Calculator(target,actions,()=>{})
    for(const key of ['second','mode','second','add','1','2']) calculator.press(key)
    expect(target.state.graph.surface).toEqual(initialSurface())
    expect(target.state.graph.equations['3D'][0].tokens).toEqual([])
  })
})
