import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import {
  activeWindow, curveName, enabledCurves, equationLabels, parameterName, rowForCurve, standardWindow,
  type CalcAction, type GraphMode, type GraphState, type WindowValues,
} from './graph-state'
import { evaluate,prepareGraphExpression,prepareSurfaceExpression,type MathMemory } from './math'
import type { StatsState } from './stats-state'
import { numericOperation } from './math-functions'
import type { Modes } from './modes'
import { asReal, D, decode, pi, real, trig, type Value, zero } from './numbers'
import { readSystemVariable } from './system-variables'
import type { PlotFrame } from './graph-touch'
import { defaultCoefficient, graphCoefficients } from './graph-coefficients'
import { graphRelation, type Relation } from './graph-relations'

export interface Point { x: Decimal; y: Decimal; p: Decimal }
export interface TableColumn { name: string; curve: number; component: 'x' | 'y' | 'term' }
export const PLOT_WIDTH = 290
export const PLOT_HEIGHT = 160
export const plotWidth = (modes:Modes): number => modes.split==='GRAPH-TABLE'?144:PLOT_WIDTH
export const plotHeight = (modes:Modes): number => modes.split==='HORIZONTAL'?80:PLOT_HEIGHT
export const plotFrame = (modes:Modes):PlotFrame => ({left:15,top:45,width:plotWidth(modes),height:plotHeight(modes)})

export interface GraphHit { curve:number; parameter:Decimal; boundary?:Point }

const pairedAxes = {uv:[0,1],vw:[1,2],uw:[0,2]} as const

export class EquationError extends CalcError {
  constructor(cause: CalcError, readonly mode: GraphMode, readonly row: number) {
    super(cause.code, cause.position)
  }
}

export class GraphMath {
  readonly mode: GraphMode
  readonly window: WindowValues
  private readonly terms = new Map<string, Decimal>()
  private readonly active = new Set<string>()
  private readonly initial = new Map<number, Decimal[]>()
  private readonly lastTerm = new Map<number, number>()
  private readonly evaluators=new Map<string,(parameter:Decimal)=>Value>()
  private readonly memory:MathMemory
  private readonly functionMemory:MathMemory
  readonly relations=new Map<number,Relation>()
  private readonly relationEvaluators=new Map<number,(x:Decimal,y:Decimal)=>Decimal>()

  constructor(readonly graph: GraphState, readonly modes: Modes, memory: MathMemory, private readonly stats?:StatsState) {
    this.mode = modes.graph
    this.window = activeWindow(graph,modes)
    let variables=memory.variables
    if (this.mode==='FUNC') {
      for (const curve of enabledCurves(graph,'FUNC')) {
        const relation=graphRelation(graph.equations.FUNC[curve].tokens)
        if (relation) this.relations.set(curve,relation)
      }
      const missing=graphCoefficients(graph,variables).filter(name=>variables[name]===undefined)
      if (missing.length) variables={...variables,...Object.fromEntries(missing.map(name=>[name,defaultCoefficient]))}
    }
    this.memory={...memory,lists:stats?.lists??memory.lists}
    this.functionMemory=variables===memory.variables?this.memory:{...this.memory,variables}
  }

  curves(): number[] {
    const curves = enabledCurves(this.graph,this.mode)
    const axes = this.sequenceAxes()
    if (axes) return axes.every(curve=>curves.includes(curve)) ? [axes[0]] : []
    return curves.filter(curve=>!this.relations.has(curve))
  }

  relationValue(curve:number,x:Decimal,y:Decimal):Decimal {
    try {
      let evaluate=this.relationEvaluators.get(curve)
      if (!evaluate) {
        const relation=this.relations.get(curve)
        if (!relation) throw new CalcError('UNDEFINED',0)
        const left=prepareSurfaceExpression(relation.left,this.functionMemory,this.modes,this.reference)
        const right=prepareSurfaceExpression(relation.right,this.functionMemory,this.modes,this.reference)
        evaluate=(x,y)=>asReal(left(x,y),0).minus(asReal(right(x,y),0))
        this.relationEvaluators.set(curve,evaluate)
      }
      return evaluate(x,y)
    } catch (cause) {
      if (cause instanceof CalcError) throw new EquationError(cause,'FUNC',curve)
      throw cause
    }
  }

  safeRelationValue(curve:number,x:Decimal,y:Decimal):Decimal|undefined {
    try {
      const value=this.relationValue(curve,x,y)
      if (value.isFinite()) return value
    } catch (error) {
      if (!(error instanceof CalcError)&&!(error instanceof RangeError)) throw error
    }
  }

  snapRelation(curve:number,point:Point):Point {
    const dx=new D(this.window.Xmax).minus(this.window.Xmin).div(10000)
    const dy=new D(this.window.Ymax).minus(this.window.Ymin).div(10000)
    let {x,y}=point
    for (let i=0;i<5;i++) {
      const value=this.safeRelationValue(curve,x,y)
      if (!value||value.isZero()) break
      const sx=this.safeRelationValue(curve,x.plus(dx),y),sy=this.safeRelationValue(curve,x,y.plus(dy))
      if (!sx||!sy) break
      const gx=sx.minus(value),gy=sy.minus(value)
      const size=gx.times(gx).plus(gy.times(gy))
      if (!size.isFinite()||size.isZero()) break
      const factor=value.div(size)
      const nextX=x.minus(dx.times(gx).times(factor)),nextY=y.minus(dy.times(gy).times(factor))
      if (!nextX.isFinite()||!nextY.isFinite()||nextX.minus(x).abs().gt(dx.times(1000))||
          nextY.minus(y).abs().gt(dy.times(1000))) break
      x=nextX;y=nextY
    }
    return {x,y,p:x}
  }

  private sequenceAxes(): readonly [number,number] | undefined {
    const format=this.graph.format.sequence
    return this.mode==='SEQ'&&format!=='Time'&&format!=='Web'?pairedAxes[format]:undefined
  }

  validateWindow(): void {
    const w = this.window
    if (new D(w.Xmax).lte(w.Xmin) || new D(w.Ymax).lte(w.Ymin) ||
        new D(w.Xscl).lt(0) || new D(w.Yscl).lt(0) ||
        !new D(w.Xmax).minus(w.Xmin).isFinite() || !new D(w.Ymax).minus(w.Ymin).isFinite()) {
      throw new CalcError('WINDOW RANGE',0)
    }
    if (this.mode === 'FUNC' && (!new D(w.Xres).isInteger() || new D(w.Xres).lt(1) || new D(w.Xres).gt(8))) {
      throw new CalcError('WINDOW RANGE',0)
    }
    if (this.mode !== 'FUNC') {
      const [lo,hi,step] = this.domain()
      if (!lo.isFinite() || !hi.isFinite() || !step.isFinite() || hi.lt(lo) || step.lte(0) ||
          ((this.mode === 'PAR' || this.mode === 'POL') && lo.plus(step).eq(lo))) {
        throw new CalcError('WINDOW RANGE',0)
      }
      if (this.mode === 'SEQ' && (![w.nMin,w.nMax,w.PlotStart,w.PlotStep].every(value => new D(value).isInteger()) ||
          new D(w.nMin).lt(0) || new D(w.nMax).lt(1) || new D(w.PlotStart).lt(1))) {
        throw new CalcError('WINDOW RANGE',0)
      }
    }
  }

  domain(width = plotWidth(this.modes)): [Decimal,Decimal,Decimal] {
    const w = this.window
    if (this.mode === 'FUNC'||this.mode==='3D') {
      const min = new D(w.Xmin)
      const max = new D(w.Xmax)
      return [min, max, max.minus(min).div(Math.max(1,width - 1)).times(w.Xres)]
    }
    if (this.mode === 'SEQ') return [new D(w.nMin), new D(w.nMax), new D(w.PlotStep)]
    const p = parameterName[this.mode]
    return [new D(w[p+'min']),new D(w[p+'max']),new D(w[p+'step'])]
  }

  initialParameter(): Decimal {
    const [min,max] = this.domain()
    if (this.mode !== 'FUNC') return min
    return min.lte(0) && max.gte(0) ? zero : min.plus(max).div(2)
  }

  expression(tokens: readonly string[]): Decimal {
    return asReal(this.evaluateValue(tokens),0)
  }

  evaluateValue(tokens:readonly string[]):Value {
    const result=evaluate(tokens,this.memory,this.modes,this.reference)
    if(result.done)throw new CalcError('DATA TYPE',0)
    return decode(result.value)
  }

  /** Resolve graph variables from numeric expressions and from the equation editor. */
  reference = (name: string, input: Decimal): Value | undefined => {
    const system=readSystemVariable(name,this.graph,this.modes,this.stats)
    if(system!==undefined)return system
    if(/^[uvw]\(nMin\)$/u.test(name)) {
      const row='uvw'.indexOf(name[0])*2+1
      if(!this.graph.equations.SEQ[row].tokens.length)return undefined
      const first=new D((this.graph.windows.SEQ??standardWindow('SEQ',this.modes.angle)).nMin)
      return this.evaluateEquation('SEQ',row,first)
    }
    for (const mode of ['FUNC','PAR','POL'] as const) {
      const row = equationLabels[mode].indexOf(name)
      if (row >= 0) {
        if (!this.graph.equations[mode][row].tokens.length) return undefined
        return this.evaluateEquation(mode,row,input)
      }
    }
    const sequence = ['u','v','w'].indexOf(name)
    return sequence < 0 ? undefined : real(this.sequence(sequence,input))
  }

  private evaluateEquation(mode: GraphMode, row: number, p: Decimal): Value {
    const tokens = this.graph.equations[mode][row]?.tokens
    if (!tokens?.length) throw new EquationError(new CalcError('UNDEFINED',0),mode,row)
    const key = mode + ':' + row + (mode === 'SEQ' ? ':' + p.toString() : '')
    if (this.active.has(key) || this.active.size >= 100) throw new CalcError('MEMORY',0)
    this.active.add(key)
    try {
      const lookup=mode+':'+row
      let evaluate=this.evaluators.get(lookup)
      if(!evaluate) {
        evaluate=prepareGraphExpression(tokens,mode==='FUNC'?this.functionMemory:this.memory,
          this.modes,this.reference,parameterName[mode])
        this.evaluators.set(lookup,evaluate)
      }
      return evaluate(p)
    } catch (cause) {
      if (cause instanceof EquationError) throw cause
      if (cause instanceof CalcError) throw new EquationError(cause,mode,row)
      throw cause
    } finally {
      this.active.delete(key)
    }
  }

  private sequence(curve: number, n: Decimal): Decimal {
    const min = new D((this.graph.windows.SEQ ?? standardWindow('SEQ',this.modes.angle)).nMin)
    if (!n.isInteger() || n.lt(min)) throw new CalcError('DOMAIN',0)
    const key = curve + ':' + n.toString()
    const cached = this.terms.get(key)
    if (cached !== undefined) return cached
    const row = rowForCurve('SEQ',curve)
    const tokens = this.graph.equations.SEQ[row].tokens
    if (!tokens.some(token => token === 'u' || token === 'v' || token === 'w')) {
      const answer = this.sequenceValue(curve,n,min)
      this.terms.set(key,answer)
      return answer
    }
    const distance = n.minus(min)
    if (distance.gt(8000)) throw new CalcError('ITERATIONS',0)
    const end = distance.toNumber()
    const start = this.lastTerm.get(curve) ?? -1
    // Fill earlier terms before accessing recurrence references.
    for (let offset = start + 1; offset <= end; offset++) {
      const term = min.plus(offset)
      const termKey = curve + ':' + term.toString()
      if (!this.terms.has(termKey)) this.terms.set(termKey,this.sequenceValue(curve,term,min))
      this.lastTerm.set(curve,offset)
    }
    const answer = this.terms.get(key)
    if (!answer) throw new CalcError('UNDEFINED',0)
    return answer
  }

  private sequenceValue(curve: number, n: Decimal, min: Decimal): Decimal {
    let seeds = this.initial.get(curve)
    const row = rowForCurve('SEQ',curve)
    if (!seeds) {
      const hasSeed = this.graph.equations.SEQ[row+1].tokens.length
      const value = hasSeed ? this.evaluateEquation('SEQ',row+1,min) : []
      seeds = (Array.isArray(value) ? value : [value]).map(item => asReal(item,0))
      if (seeds.length > 2) throw new EquationError(new CalcError('INVALID DIM',0),'SEQ',row+1)
      this.initial.set(curve,seeds)
    }
    const step = n.minus(min)
    if (step.lt(seeds.length)) return seeds[step.toNumber()]
    return asReal(this.evaluateEquation('SEQ',row,n.minus(this.graph.sequenceOffset)),0)
  }

  point(curve: number, p: Decimal): Point {
    const row = rowForCurve(this.mode,curve)
    if (this.mode === 'PAR') return { p,
      x:asReal(this.evaluateEquation('PAR',row,p),0),
      y:asReal(this.evaluateEquation('PAR',row+1,p),0),
    }
    if (this.mode === 'POL') {
      const r = asReal(this.evaluateEquation('POL',row,p),0)
      return { p, x:r.times(trig('cos',real(p),this.modes,0).re), y:r.times(trig('sin',real(p),this.modes,0).re) }
    }
    if (this.mode === 'SEQ') {
      const format = this.graph.format.sequence
      const axes=this.sequenceAxes()
      if (axes) return {p,x:this.sequence(axes[0],p),y:this.sequence(axes[1],p)}
      const y = this.sequence(curve,p)
      return { p, x:format === 'Web' ? this.sequence(curve,p.minus(1)) : p, y }
    }
    return { p,x:p,y:asReal(this.evaluateEquation('FUNC',row,p),0) }
  }

  safePoint(curve: number, parameter: Decimal): Point | undefined {
    try { return this.point(curve,parameter) } catch (error) {
      if (error instanceof CalcError || error instanceof RangeError) return undefined
      throw error
    }
  }

  sample(curve: number, width = plotWidth(this.modes)): (Point | undefined)[] {
    return this.sampleParameters(width).map(parameter=>this.safePoint(curve,parameter))
  }

  sampleParameters(width = plotWidth(this.modes)): Decimal[] {
    const [start,stop,step] = this.domain(width)
    if (!step.isFinite() || step.lte(0) || stop.lt(start)) return []
    const first = this.mode === 'SEQ' ? start.plus(new D(this.window.PlotStart).minus(1)) : start
    if (stop.lt(first)) return []
    const count = stop.minus(first).div(step).plus('1e-10').floor()
    const stride = D.max(1,count.div(1799).ceil())
    const size = count.div(stride).floor().toNumber() + 1
    if (!Number.isSafeInteger(size) || size < 1) return []
    const delta=step.times(stride)
    const parameters = Array.from({length:size}, (_,i) => first.plus(delta.times(i)))
    if(this.mode==='FUNC'&&!parameters.at(-1)?.eq(stop))parameters.push(stop)
    return parameters
  }

  columns(): TableColumn[] {
    return enabledCurves(this.graph,this.mode).flatMap((curve): TableColumn[] => {
      if (this.relations.has(curve)) return []
      const row = rowForCurve(this.mode,curve)
      const name = equationLabels[this.mode][row]
      if (this.mode === 'PAR') return [{name,curve,component:'x'},{name:equationLabels.PAR[row+1],curve,component:'y'}]
      return [{name,curve,component:this.mode === 'POL' || this.mode === 'SEQ' ? 'term' : 'y'}]
    })
  }

  tableInput(row: number): Decimal | undefined {
    const table = this.graph.table
    const temp = table.manual[row]
    return table.independent === 'Auto' ? new D(table.start).plus(new D(table.step).times(row)) :
      temp === undefined ? undefined : new D(temp)
  }

  cell(column: TableColumn, p: Decimal): Decimal {
    if (column.component === 'term') {
      return this.mode === 'SEQ' ? this.sequence(column.curve,p)
        : asReal(this.evaluateEquation('POL',column.curve,p),0)
    }
    return this.point(column.curve,p)[column.component]
  }

  calculate(curve: number, action: CalcAction, parameter: Decimal,
    bounds: readonly string[] = [], choices: readonly number[] = []): { point: Point; value: Decimal } {
    if (action === 'value') {
      const point = this.point(curve,parameter)
      const value=this.mode==='POL'?asReal(this.evaluateEquation('POL',curve,parameter),0):point.y
      return {point,value}
    }
    if (action === 'dy/dx' || action === 'dx/dt' || action === 'dy/dt' || action === 'dr/dθ') {
      const h = D.max('0.0001',parameter.abs().times('1e-8'))
      const a = parameter.minus(h)
      const b = parameter.plus(h)
      if (action === 'dr/dθ') {
        const low = asReal(this.evaluateEquation('POL',curve,a),0)
        const high = asReal(this.evaluateEquation('POL',curve,b),0)
        return {point:this.point(curve,parameter),value:high.minus(low).div(h.times(2))}
      }
      const left = this.point(curve,a)
      const right = this.point(curve,b)
      const dy = right.y.minus(left.y)
      const dx = right.x.minus(left.x)
      const denominator = action === 'dy/dx' ? dx : h.times(2)
      if (denominator.isZero()) throw new CalcError('DIVIDE BY 0',0)
      return {point:this.point(curve,parameter),value:(action === 'dx/dt' ? dx : dy).div(denominator)}
    }
    const [min,max] = this.domain()
    const left = new D(bounds[0] ?? min)
    const right = new D(bounds[1] ?? max)
    if (right.lte(left) && action !== '∫f(x)dx') throw new CalcError('BOUND',0)
    if (!['∫f(x)dx','intersect'].includes(action) && (parameter.lt(left) || parameter.gt(right))) throw new CalcError('BAD GUESS',0)
    const fn = (x: Decimal) => this.point(curve,x).y
    if (action === '∫f(x)dx') {
      const area = asReal(numericOperation('fnInt',x => real(fn(x)),[real(left),real(right)],0),0)
      return {point:this.point(curve,right),value:area}
    }
    if (action === 'minimum' || action === 'maximum') {
      const [a,b] = localBounds(fn,left,right,parameter,action === 'maximum')
      const x = asReal(numericOperation(action === 'minimum' ? 'fMin' : 'fMax',x => real(fn(x)),
        [real(a),real(b),real('1e-9')],0),0)
      const point = this.point(curve,x)
      return {point,value:point.y}
    }
    const first = choices[0] ?? curve
    const second = choices[1]
    if (action === 'intersect' && (second === undefined || second === first)) throw new CalcError('ARGUMENT',0)
    const difference = action === 'intersect' ? (x: Decimal) => this.point(first,x).y.minus(this.point(second,x).y) : fn
    const x = zeroNear(difference,left,right,parameter)
    const point = this.point(action === 'intersect' ? first : curve,x)
    if (action === 'zero') point.y = zero
    return {point,value:point.y}
  }

  label(curve: number): string { return curveName(this.mode,curve) }
}

function sampleNumber(fn:(x:Decimal)=>Decimal,x:Decimal): Decimal | undefined {
  try { const y=fn(x); return y.isFinite() ? y : undefined } catch (error) {
    if (error instanceof CalcError) return undefined
    throw error
  }
}

function localBounds(fn:(x:Decimal)=>Decimal,left:Decimal,right:Decimal,guess:Decimal,maximum:boolean): [Decimal,Decimal] {
  const step = right.minus(left).div(80)
  const points = Array.from({length:81}, (_,i) => left.plus(step.times(i)))
  const values = points.map(p => sampleNumber(fn,p))
  const candidates = points.flatMap((_,i) => {
    if (i===0 || i===80) return []
    const a=values[i-1], b=values[i], c=values[i+1]
    if (a===undefined || b===undefined || c===undefined) return []
    return (maximum ? b.gte(a) && b.gte(c) : b.lte(a) && b.lte(c)) ? [i] : []
  })
  if (!candidates.length) return [left,right]
  const nearest = candidates.reduce((best,index) => points[index].minus(guess).abs().lt(points[best].minus(guess).abs()) ? index : best)
  return [points[nearest-1],points[nearest+1]]
}

function zeroNear(fn:(x:Decimal)=>Decimal,left:Decimal,right:Decimal,guess:Decimal): Decimal {
  const step = right.minus(left).div(180)
  const sampled = Array.from({length:181},(_,i) => left.plus(step.times(i)))
  if (guess.gt(left) && guess.lt(right)) sampled.push(guess)
  sampled.sort((a,b) => a.cmp(b))
  const candidates: {lo:Decimal; hi:Decimal; vlo:Decimal}[] = []
  let previous: {x:Decimal;y:Decimal} | undefined
  for (const x of sampled) {
    const y=sampleNumber(fn,x)
    if (y?.abs().lt('1e-11')) candidates.push({lo:x,hi:x,vlo:y})
    else if (y && previous && !previous.y.isZero() && y.isNeg() !== previous.y.isNeg()) {
      candidates.push({lo:previous.x,hi:x,vlo:previous.y})
    }
    previous = y ? {x,y} : undefined
  }
  candidates.sort((a,b) => a.lo.plus(a.hi).div(2).minus(guess).abs().cmp(b.lo.plus(b.hi).div(2).minus(guess).abs()))
  for (const candidate of candidates) {
    let {lo,hi,vlo} = candidate
    if (lo.eq(hi)) return lo
    for (let iteration=0; iteration<55; iteration++) {
      const x=lo.plus(hi).div(2)
      const value=sampleNumber(fn,x)
      if (!value || x.eq(lo) || x.eq(hi)) break
      if (value.abs().lt('1e-11')) return x
      if (value.isNeg() === vlo.isNeg()) {lo=x; vlo=value}
      else hi=x
    }
    const midpoint=lo.plus(hi).div(2)
    const y=sampleNumber(fn,midpoint)
    if (y?.abs().lt('1e-7')) return midpoint
  }
  throw new CalcError('NO SIGN CHNG',0)
}

export function windowBox(window:WindowValues,x1:Decimal,x2:Decimal,y1:Decimal,y2:Decimal): WindowValues {
  if (x1.eq(x2) || y1.eq(y2)) throw new CalcError('ZOOM',0)
  return {...window,Xmin:D.min(x1,x2).toString(),Xmax:D.max(x1,x2).toString(),Ymin:D.min(y1,y2).toString(),Ymax:D.max(y1,y2).toString()}
}

export function centered(window:WindowValues,x:Decimal,y:Decimal,halfX:Decimal,halfY:Decimal): WindowValues {
  return windowBox(window,x.minus(halfX),x.plus(halfX),y.minus(halfY),y.plus(halfY))
}

export function zoomPreset(calculator:GraphMath, name:string): WindowValues {
  const window = calculator.window
  const origin = new D(0)
  const x = new D(window.Xmin).plus(window.Xmax).div(2)
  const y = new D(window.Ymin).plus(window.Ymax).div(2)
  const width=plotWidth(calculator.modes)-1, height=plotHeight(calculator.modes)-1
  const fraction=/^ZFrac1\/(2|3|4|5|8|10)$/u.exec(name)
  if(fraction) {
    const scale=new D(1).div(fraction[1]).div(2)
    return centered({...window,Xscl:'1',Yscl:'1'},origin,origin,scale.times(width),scale.times(height))
  }
  switch (name) {
    case 'ZDecimal': return centered({...window,Xscl:'1',Yscl:'1'},origin,origin,new D(width).div(20),new D(height).div(20))
    case 'ZSquare': {
      const halfX=new D(window.Xmax).minus(window.Xmin).div(2)
      const halfY=new D(window.Ymax).minus(window.Ymin).div(2)
      const units=D.max(halfX.div(width),halfY.div(height))
      return centered(window,x,y,units.times(width),units.times(height))
    }
    case 'ZStandard': return standardWindow(calculator.mode,calculator.modes.angle)
    case 'ZQuadrant1': return {...window,Xmin:'0',Ymin:'0',Xmax:'10',Ymax:'10',Xscl:'1',Yscl:'1'}
    case 'ZTrig': {
      const scale=calculator.modes.angle==='DEGREE' ? new D(90) : pi.div(2)
      return centered({...window,Xscl:scale.toString(),Yscl:'1'},origin,origin,scale.times(4),new D(4))
    }
    case 'ZoomFit': {
      const ys=calculator.curves().flatMap(curve=>calculator.sample(curve).flatMap(point=>point ? [point.y] : []))
      if (!ys.length) return window
      const [ymin,ymax]=fit(ys)
      return {...window,Ymin:ymin.toString(),Ymax:ymax.toString()}
    }
    default: throw new CalcError('ZOOM',0)
  }
}

function fit(values:Decimal[]): [Decimal,Decimal] {
  const low=values.reduce((a,b)=>D.min(a,b))
  const high=values.reduce((a,b)=>D.max(a,b))
  const margin=low.eq(high) ? D.max('1',low.abs().times('.05')) : high.minus(low).times('.05')
  return [low.minus(margin),high.plus(margin)]
}
