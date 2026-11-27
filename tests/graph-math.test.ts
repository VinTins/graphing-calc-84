import { describe, expect, it } from 'vitest'
import { CalcError } from '../src/errors'
import { GraphMath, PLOT_HEIGHT, PLOT_WIDTH, windowBox, zoomPreset } from '../src/graph-math'
import { initialGraph, standardWindow, type GraphMode } from '../src/graph-state'
import { initialModes } from '../src/modes'
import { D, pi } from '../src/numbers'

const memory={ans:'0',variables:{X:'3'}}
const baseModes=initialModes()
function setup(mode:GraphMode, formulas:string[][], angle=baseModes.angle) {
  const graph=initialGraph()
  formulas.forEach((tokens,row)=>{graph.equations[mode][row]={...graph.equations[mode][row],tokens}})
  return new GraphMath(graph,{...baseModes,graph:mode,angle},memory)
}

describe('plot samples and function references',()=>{
  it('samples Y1–Y0 and evaluates graph variables from elsewhere',()=>{
    const formulas=Array.from({length:10},()=>[] as string[])
    formulas[0]=['X','²','-','4']
    formulas[9]=['Y1','(','X',')','+','2']
    const math=setup('FUNC',formulas)
    expect(math.curves()).toEqual([0,9])
    expect(math.point(0,new D(3)).y.toString()).toBe('5')
    expect(math.point(9,new D(3)).y.toString()).toBe('7')
    expect(math.expression(['Y1']).toString()).toBe('5')
    expect(math.sample(0).filter(Boolean).length).toBeGreaterThan(100)
  })

  it('creates a gap at undefined points and detects cyclic equations',()=>{
    const math=setup('FUNC',[['1','÷','X'],['Y2']])
    expect(math.safePoint(0,new D(0))).toBeUndefined()
    expect(()=>math.point(1,new D(0))).toThrow(expect.objectContaining({code:'MEMORY'}))
  })

  it('plots parametric and polar curves and exposes their table components',()=>{
    const param=setup('PAR',[['cos(','T',')'],['sin(','T',')']])
    const point=param.point(0,pi.div(2))
    expect(point.x.toString()).toBe('0')
    expect(point.y.toString()).toBe('1')
    expect(param.columns().map(item=>item.name)).toEqual(['X1T','Y1T'])
    expect(param.calculate(0,'dy/dt',new D(0)).value.toNumber()).toBeCloseTo(1,6)

    const polar=setup('POL',[['2']],'DEGREE')
    const end=polar.point(0,new D(90))
    expect([end.x.toString(),end.y.toString()]).toEqual(['0','2'])
    expect(polar.cell(polar.columns()[0],new D(90)).toString()).toBe('2')
    expect(polar.calculate(0,'value',new D(0)).value.toString()).toBe('2')
  })

  it('evaluates explicit and recursive sequences with window and seed values',()=>{
    const explicit=setup('SEQ',[['n','²']])
    expect(explicit.point(0,new D(4)).y.toString()).toBe('16')
    const recursive=setup('SEQ',[['u','(','n','-','1',')','+','2'],['3']])
    expect(recursive.point(0,new D(5)).y.toString()).toBe('11')
    expect(recursive.sample(0).filter(Boolean)).toHaveLength(10)
    expect(recursive.tableInput(4)?.toString()).toBe('4')

    const fib=setup('SEQ',[['u','(','n','-','1',')','+','u','(','n','-','2',')'],['{','0',',','1','}']])
    expect(fib.point(0,new D(8)).y.toString()).toBe('13')
  })

  it('uses Web and the selected sequence pair for its axes',()=>{
    const math=setup('SEQ',[['n'],[],['n','²'],[],['n','+','1']])
    math.graph.format.sequence='Web'
    expect(math.point(0,new D(3))).toMatchObject({x:new D(2),y:new D(3)})
    math.graph.format.sequence='vw'
    expect(math.curves()).toEqual([1])
    expect(math.point(1,new D(3))).toMatchObject({x:new D(9),y:new D(4)})
    math.graph.equations.SEQ[4].enabled=false
    expect(math.curves()).toEqual([])
  })
})

describe('CALCULATE',()=>{
  const math=setup('FUNC', [['X','²','-','4'],['5'],['X'],['neg','X','²']])
  it('returns value and nearby zeros and intersections',()=>{
    expect(math.calculate(0,'value',new D(3)).value.toString()).toBe('5')
    expect(math.calculate(0,'zero',new D(-2),['-3','0']).point.x.toString()).toBe('-2')
    expect(math.calculate(0,'zero',new D(2),['-3','3']).point.x.toNumber()).toBeCloseTo(2,9)
    const intersection=math.calculate(0,'intersect',new D(-3),[],[0,1])
    expect(intersection.point.x.toNumber()).toBeCloseTo(-3,8)
    expect(intersection.point.y.toNumber()).toBeCloseTo(5,8)
  })
  it('finds extrema, derivatives and definite integrals',()=>{
    expect(math.calculate(0,'minimum',new D(0),['-3','3']).point.x.toNumber()).toBeCloseTo(0,5)
    expect(math.calculate(3,'maximum',new D(0),['-3','3']).point.y.toNumber()).toBeCloseTo(0,6)
    expect(math.calculate(0,'dy/dx',new D(3)).value.toNumber()).toBeCloseTo(6,6)
    expect(math.calculate(2,'∫f(x)dx',new D(2),['0','2']).value.toString()).toBe('2')
  })
  it('rejects bad bounds and guesses and skips sign changes across poles',()=>{
    expect(()=>math.calculate(0,'zero',new D(0),['3','0'])).toThrow(expect.objectContaining({code:'BOUND'}))
    expect(()=>math.calculate(0,'zero',new D(4),['0','3'])).toThrow(expect.objectContaining({code:'BAD GUESS'}))
    const pole=setup('FUNC',[['1','÷','(','X','-','.','1','2','3',')']])
    expect(()=>pole.calculate(0,'zero',new D('.1'),['-1','1'])).toThrow(expect.objectContaining({code:'NO SIGN CHNG'}))
  })
})

describe('zoom windows',()=>{
  it('sets standard, decimal, square, trig, fitted and statistics presets',()=>{
    const math=setup('FUNC',[['X','²']])
    expect(zoomPreset(math,'ZStandard')).toEqual(standardWindow('FUNC','RADIAN'))
    const decimal=zoomPreset(math,'ZDecimal')
    expect(new D(decimal.Xmax).minus(decimal.Xmin).div(PLOT_WIDTH-1).toString()).toBe('0.1')
    const square=zoomPreset(math,'ZSquare')
    expect(new D(square.Xmax).minus(square.Xmin).div(PLOT_WIDTH-1).toNumber())
      .toBeCloseTo(new D(square.Ymax).minus(square.Ymin).div(PLOT_HEIGHT-1).toNumber(),10)
    expect(new D(zoomPreset(math,'ZTrig').Xscl).toNumber()).toBeCloseTo(pi.div(2).toNumber(),10)
    expect(new D(zoomPreset(math,'ZoomFit').Ymax).gt(100)).toBe(true)
    expect(()=>zoomPreset(math,'ZoomStat')).toThrow(expect.objectContaining({code:'INVALID DIM'}))
    const stats=zoomPreset(math,'ZoomStat',[{x:new D(3),y:new D(7),p:new D(0)},{x:new D(5),y:new D(10),p:new D(0)}])
    expect(new D(stats.Xmin).lt(3)).toBe(true)
    expect(new D(stats.Ymax).gt(10)).toBe(true)
    expect(()=>windowBox(math.window,new D(0),new D(0),new D(1),new D(2))).toThrow(CalcError)
  })
})
