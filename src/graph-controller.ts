import type { CalculatorStore, Screen } from './calculator-state'
import type { Modifier } from './calculator'
import { fUpperQuantile, quantile, shadeWindow } from './distributions'
import { CalcError } from './errors'
import { centered, EquationError, GraphMath, plotHeight, plotWidth, windowBox, zoomPreset, type GraphHit, type Point } from './graph-math'
import {
  activeWindow, calcForMode, curveForRow, formatFields, graphColors, graphStyles,
  graphView, initialSurface, maxSurfaceGrid, memoryZoomItems, parameterName, standardWindow, surfaceZoomItems, tableFields, windowFields, zoomItems,
  type GraphMode, type GraphPanel, type GraphState, type GraphView, type PlotState, type WindowValues,
} from './graph-state'
import { menuIndex } from './menus'
import { D } from './numbers'
import { buildStatPlot, plotIndices, zoomStatistics } from './stat-plots'
import type { TestCurve } from './stat-tests'
import { isStructure, newTemplate, templateSpan, verticalTemplateMove, type Template } from './templates'
import type { StatsState } from './stats-state'
import { moveCamera, SurfaceMath } from './surface-math'
import { gestureWindow, type Position } from './graph-touch'
import { defaultSliderRange, graphCoefficients, normalizeSliderRange, sliderValue, type SliderRange } from './graph-coefficients'

type EditKey = { token?: string; template?: Template; prefix?: string[] }
const charts: Readonly<Record<string,GraphPanel>> = { 'y-equations':'equations',window:'window',zoom:'zoom' }
const chartSecond: Readonly<Record<string,GraphPanel>> = {window:'tableSetup',zoom:'format',trace:'calc',graph:'table'}
const plotTools = ['Trace','Calculate','Table','Zoom'] as const
export { plotTools }

export function numericTokens(number: string): string[] {
  return Array.from(number.replace('e+','e'),char=>char==='-'?'neg':char==='e'?'EE':char)
}

export function graphPrompt(plot: PlotState, mode: GraphMode): string {
  if (plot.intent === 'box') return plot.anchor ? 'Second corner?' : 'First corner?'
  if (plot.intent === 'in' || plot.intent === 'out' || plot.intent === 'integer') return 'Center?'
  if (plot.intent !== 'calculate') return ''
  if (plot.operation === 'intersect') return ['First curve?','Second curve?','Guess?'][plot.curves.length]
  if (plot.operation === '∫f(x)dx') return plot.bounds.length ? 'Upper Limit?' : 'Lower Limit?'
  if (['zero','minimum','maximum'].includes(plot.operation ?? '')) {
    return ['Left Bound?','Right Bound?','Guess?'][plot.bounds.length]
  }
  return parameterName[mode] + '='
}

export class GraphController {
  constructor(
    private readonly store: CalculatorStore,
    private readonly key: (id: string, modifier: Modifier) => EditKey,
    private readonly notice: (message: string) => void,
  ) {}

  private get state(): GraphState { return this.store.state.graph }
  private get mode(): GraphMode { return this.store.state.modes.graph }
  private get window(): WindowValues { return activeWindow(this.state,this.store.state.modes) }
  private get view(): GraphView { return this.state.view }
  private get engine(): GraphMath {
    const {modes,memory,stats,matrix}=this.store.state
    return new GraphMath(this.state,modes,{...memory,matrices:matrix.values},stats)
  }

  private get surfaceEngine(): SurfaceMath {
    const {modes,memory,stats,matrix}=this.store.state
    return new SurfaceMath(this.state,modes,{...memory,lists:stats.lists,matrices:matrix.values},stats)
  }

  moveSurface(yaw:number,pitch:number,scale=1):void {
    if (this.mode!=='3D'||this.store.state.screen.kind!=='graph'||this.view.panel!=='plot') return
    const current=this.state.surface,next=moveCamera(current,yaw,pitch,scale)
    if (current.yaw!==next.yaw||current.pitch!==next.pitch||current.zoom!==next.zoom) this.save({surface:next})
  }

  touchWindow():WindowValues|undefined {
    const intent=this.state.plot?.intent
    if (this.mode!=='3D'&&this.store.state.screen.kind==='graph'&&this.view.panel==='plot'&&
        (intent==='free'||intent==='trace'||intent==='result')) return this.window
  }

  moveByTouch(base:WindowValues,from:Position,to:Position,scale:number,remember:boolean):boolean {
    const current=this.touchWindow(),window=gestureWindow(base,from,to,scale)
    if (!current||!window||['Xmin','Xmax','Ymin','Ymax'].every(key=>new D(window[key]).eq(current[key]))) return false
    const plot=this.state.plot!
    this.save({windows:{...this.state.windows,[this.mode]:window},
      ...(remember?{previous:{...this.state.previous,[this.mode]:base}}:{}),
      plot:{...plot,intent:'free',visible:false,bounds:[],curves:[],operation:undefined,result:undefined}})
    return true
  }

  previousByTouch():void {
    if (this.touchWindow()&&this.state.previous[this.mode]) this.selectZoom('ZPrevious')
  }

  traceByTouch(hit:GraphHit):void {
    if (!this.touchWindow()) return
    const point=hit.boundary?this.engine.snapRelation(hit.curve,hit.boundary):
      hit.curve>=10?this.statPoint(hit.curve,hit.parameter):this.engine.safePoint(hit.curve,hit.parameter)
    if (!point) return
    this.save({plot:{intent:'trace',curve:hit.curve,parameter:point.p.toString(),x:point.x.toString(),
      y:point.y.toString(),visible:true,bounds:[],curves:[]},view:{...this.view,draft:null,cursor:0}})
  }

  selectSlider(name:string):void {
    if (this.mode==='FUNC'&&this.touchWindow()&&name!==this.state.selectedSlider&&
        graphCoefficients(this.state,this.store.state.memory.variables).includes(name)) this.save({selectedSlider:name})
  }

  setSlider(name:string,value:string,range?:SliderRange):boolean {
    const {memory,stats,matrix,modes}=this.store.state
    if (this.mode!=='FUNC'||!this.touchWindow()||!graphCoefficients(this.state,memory.variables).includes(name)) return false
    const limits=range?normalizeSliderRange(range):this.state.sliders[name]??defaultSliderRange
    if (!limits) return false
    const amount=sliderValue(value,limits)
    if (amount===undefined) return false
    if (!range&&memory.variables[name]===amount) return true
    const nextMemory={...memory,variables:{...memory.variables,[name]:amount}}
    const graph={...this.state,sliders:{...this.state.sliders,[name]:limits},selectedSlider:name}
    if (graph.plot?.visible&&graph.plot.curve<10&&graph.plot.intent==='trace') {
      const engine=new GraphMath(graph,modes,{...nextMemory,matrices:matrix.values},stats)
      const p=new D(graph.plot.parameter),point=engine.relations.has(graph.plot.curve)?undefined:engine.safePoint(graph.plot.curve,p)
      graph.plot=point?{...graph.plot,x:point.x.toString(),y:point.y.toString()}:{...graph.plot,intent:'free',visible:false}
    }
    this.store.patch({graph,memory:nextMemory})
    return true
  }

  private traces(engine:GraphMath):number[] {
    return [...plotIndices(this.store.state.stats).map(index=>index+10),...engine.curves()]
  }

  private statPoint(curve:number,parameter:InstanceType<typeof D>,window=this.window):Point|undefined {
    const {points}=buildStatPlot(this.store.state.stats,curve-10,window)
    const index=D.max(0,D.min(points.length-1,parameter.round())).toNumber()
    return points[index]
  }

  drawDistribution(shade:NonNullable<StatsState['shade']>):void {
    if (this.mode==='3D') {this.notice('Choose a 2D graph mode to draw a distribution.');return}
    const window={...this.window,...shadeWindow(shade)}
    const stats={...this.store.state.stats,shade}
    const previous={...this.state.previous,[this.mode]:this.window}
    const plot:PlotState={intent:'free',curve:0,parameter:'0',x:'0',y:'0',visible:false,bounds:[],curves:[]}
    this.store.patch({stats,screen:{kind:'graph'},graph:{...this.state,plot,previous,
      windows:{...this.state.windows,[this.mode]:window},view:graphView('plot')}})
  }

  drawTestCurve(curve:TestCurve):void {
    const name=({normal:'ShadeNorm',t:'Shade_t',chi:'Shadeχ²',f:'ShadeF'} as const)[curve.kind]
    const least=curve.kind==='chi'||curve.kind==='f'?'0':'-1e99', most='1e99'
    let lower=curve.side===1?curve.stat.toString():least,upper=curve.side===-1?curve.stat.toString():most
    let second:[string,string]|undefined
    if(curve.side===0) {
      if(curve.kind==='f') {
        const tail=D.max('1e-90',D.min('.499999999999',curve.p.div(2)))
        upper=quantile('f',tail,curve.parameter).toString()
        try {second=[fUpperQuantile(tail,curve.parameter).toString(),most]}
        catch(error) {if(!(error instanceof CalcError)||error.code!=='OVERFLOW')throw error}
      } else {
        const edge=curve.stat.abs()
        upper=edge.neg().toString()
        second=[edge.toString(),most]
      }
      lower=least
    }
    this.drawDistribution({function:name,arguments:[lower,upper,...curve.parameter.map(String)],second,area:curve.p.toString()})
  }

  shortcut(id:string, modifier:Modifier, screen:Screen): boolean {
    try {
      if (modifier === 'normal') {
        if (id==='graph' || id==='trace') { this.showPlot(id==='graph'?'free':'trace'); return true }
        if (Object.hasOwn(charts,id)) { this.open(charts[id]); return true }
      }
      if (modifier === 'second' && Object.hasOwn(chartSecond,id)) {
        if (this.mode==='3D' && id!=='zoom') {this.notice('Use TRACE for 3D coordinates.');return true}
        this.open(chartSecond[id]); return true
      }
      if ((modifier==='alpha' || modifier==='lock') && id==='graph') {
        if (screen.kind==='graph'&&this.mode==='3D'&&this.view.panel==='plot') this.open('format')
        else if (screen.kind==='graph'&&this.state.plot&&this.mode!=='3D') this.open('tools')
        else this.notice('Open GRAPH to use F5 graph tools.')
        return true
      }
    } catch (cause) {
      this.fail(cause)
      return true
    }
    return false
  }

  acceptsMenu(): boolean {
    if (this.mode==='3D') return this.view.panel==='equations'||this.view.panel==='window'
    return this.view.panel==='equations' || this.view.panel==='window' || this.view.panel==='factors' ||
      this.view.panel==='tableSetup' || this.view.panel==='table' || this.view.panel==='plot'
  }

  insert(item: EditKey): void {
    try {
      if (this.view.panel==='equations') this.editEquation(item)
      else if (this.view.panel==='table' && (this.state.table.independent!=='Ask' || this.view.column!==0)) return
      else this.editDraft(item)
    } catch (error) { this.fail(error) }
  }

  insertTokens(tokens:readonly string[]):void {
    if(this.view.panel==='equations') {
      const {row,cursor}=this.view
      const input=[...this.state.equations[this.mode][row].tokens]
      input.splice(cursor,0,...tokens)
      this.changeEquation(row,input,cursor+tokens.length)
    } else {
      const input=[...this.view.draft??[]],cursor=this.view.cursor
      input.splice(cursor,0,...tokens)
      this.editView({draft:input,cursor:cursor+tokens.length})
    }
  }

  press(id:string, modifier:Modifier): void {
    try {
      switch (this.view.panel) {
        case 'equations': this.equations(id,modifier); break
        case 'window': case 'factors': case 'tableSetup': this.numberForm(id,modifier); break
        case 'styles': this.style(id); break
        case 'format': this.format(id); break
        case 'zoom': this.zoom(id); break
        case 'calc': this.calcMenu(id); break
        case 'table': this.table(id,modifier); break
        case 'plot': this.plot(id,modifier); break
        case 'tools': this.tools(id); break
      }
    } catch (error) { this.fail(error) }
  }

  private save(changes:Partial<GraphState>, screen?:Screen): void {
    this.store.patch({graph:{...this.state,...changes},...(screen ? {screen} : {})})
  }

  private open(panel:GraphPanel, overrides: Partial<GraphView> = {}): void {
    const previous = this.view
    if (this.store.state.screen.kind==='graph' && previous.panel!==panel && this.isForm(previous.panel)) this.commitForm()
    const view = graphView(panel,{column:panel==='equations'?2:0,...overrides})
    if (panel==='format') view.column=this.mode==='3D'?Number(this.state.surface.wireframe):formatFields[0].values.indexOf(this.state.format.coordinates)
    this.save({view},{kind:'graph'})
  }

  private back(): void { this.store.patch({screen:{kind:'home'}}) }

  private fail(cause:unknown): void {
    if (!(cause instanceof CalcError) && !(cause instanceof RangeError)) throw cause
    const error=cause instanceof CalcError? cause : new CalcError('MEMORY',0)
    let view=this.view
    if (error instanceof EquationError && error.mode===this.mode && ['SYNTAX','ARGUMENT','MEMORY'].includes(error.code)) {
      const tokens=this.state.equations[this.mode][error.row].tokens
      view=graphView('equations',{row:error.row,column:2,cursor:Math.min(error.position,tokens.length)})
    } else if (error.code==='WINDOW RANGE' && !this.isForm(view.panel)) view=graphView('window')
    else if (view.draft) view={...view,cursor:Math.min(error.position,view.draft.length)}
    this.save({view},{kind:'error',code:error.code,at:error.position,selected:0,fromGraph:true})
  }

  private editView(changes:Partial<GraphView>): void { this.save({view:{...this.view,...changes}}) }

  private changeEquation(row:number, tokens:string[], cursor:number): void {
    const mode=this.mode
    const equations=this.state.equations[mode]
    const next=[...equations]
    next[row]={...next[row],tokens}
    this.save({equations:{...this.state.equations,[mode]:next},view:{...this.view,row,column:2,cursor}})
  }

  private changeCurve(row:number, change:Partial<{enabled:boolean;style:number;color:number}>): void {
    const curve=curveForRow(this.mode,row)
    const next=this.state.equations[this.mode].map((equation,index)=>
      curveForRow(this.mode,index)===curve ? {...equation,...change} : equation)
    this.save({equations:{...this.state.equations,[this.mode]:next}})
  }

  private insertAt(tokens:string[], cursor:number, item:EditKey, overwrite=false): { tokens:string[]; cursor:number } {
    const input=[...tokens]
    const prefix=item.prefix ?? []
    if (item.template) {
      input.splice(cursor,0,...prefix,...newTemplate(item.template))
      return {tokens:input,cursor:cursor + prefix.length + 1}
    }
    if (item.token) {
      input.splice(cursor,overwrite && !isStructure(input[cursor])?1:0,item.token)
      return {tokens:input,cursor:cursor+1}
    }
    return {tokens,cursor}
  }

  private removed(tokens:string[], cursor:number): { tokens:string[]; cursor:number } {
    if (cursor>=tokens.length) return {tokens,cursor}
    const span=templateSpan(tokens,cursor)
    const start=span?.start ?? cursor
    return {tokens:[...tokens.slice(0,start),...tokens.slice((span?.end ?? cursor)+1)],cursor:start}
  }

  private editEquation(item:EditKey): void {
    const {row,cursor}=this.view
    const original=this.state.equations[this.mode][row].tokens
    const edit=this.insertAt(original,Math.min(cursor,original.length),item,true)
    if (edit.tokens!==original) this.changeEquation(row,edit.tokens,edit.cursor)
  }

  private equations(id:string, modifier:Modifier): void {
    const {row,column,cursor}=this.view
    const equations=this.state.equations[this.mode]
    const active=equations[row]
    if (!active) {this.open('equations'); return}
    const tokens=active.tokens
    if (id==='clear') {
      if (column===2) this.changeEquation(row,[],0)
      else this.editView({column:2,cursor:tokens.length})
    } else if (id==='delete' && column===2) {
      const next=this.removed(tokens,cursor)
      this.changeEquation(row,next.tokens,next.cursor)
    } else if (id==='enter') {
      if (column===0) this.open('styles',{row})
      else if (column===1) this.changeCurve(row,{enabled:!active.enabled})
      else this.editView({row:(row+1)%equations.length,cursor:0})
    } else if (id==='left' || id==='right') {
      if (column!==2 || (id==='left' && cursor===0)) this.editView({column:Math.max(0,Math.min(2,column+(id==='left'?-1:1))),cursor:0})
      else this.editView({cursor:Math.max(0,Math.min(tokens.length,cursor+(id==='left'?-1:1)))})
    } else if (id==='up' || id==='down') {
      const step=id==='up'?-1:1
      const next=column===2?verticalTemplateMove(tokens,cursor,step):undefined
      if (next!==undefined) this.editView({cursor:next})
      else {
        const target=(row+step+equations.length)%equations.length
        this.editView({row:target,cursor:Math.min(cursor,equations[target].tokens.length)})
      }
    } else this.editEquation(this.key(id,modifier))
  }

  private style(id:string): void {
    const {row,column}=this.view
    const equation=this.state.equations[this.mode][row]
    if (!equation || id==='clear' || id==='enter') {this.open('equations',{row,column:0}); return}
    if (this.mode==='3D') {
      if (id==='right'||id==='left') this.changeCurve(row,{color:(equation.color+(id==='right'?1:-1)+graphColors.length)%graphColors.length})
      return
    }
    if (id==='up'||id==='down') this.editView({column:1-column})
    if (id==='right'||id==='left') {
      const change=id==='right'?1:-1
      if (column===0) this.changeCurve(row,{style:(equation.style+change+graphStyles.length)%graphStyles.length})
      else this.changeCurve(row,{color:(equation.color+change+graphColors.length)%graphColors.length})
    }
  }

  private isForm(panel:GraphPanel): boolean {
    return panel==='window'||panel==='factors'||panel==='tableSetup'
  }

  private formLength(): number {
    return this.view.panel==='window'?windowFields[this.mode].length :
      this.view.panel==='tableSetup'?tableFields.length : 2
  }

  private formValue(): string {
    const {panel,row}=this.view
    if (panel==='window') return this.window[windowFields[this.mode][row]]
    if (panel==='factors') return this.state.factors[row]
    return row===0 ? this.state.table.start : this.state.table.step
  }

  private editDraft(item:EditKey): void {
    const previous=this.view.draft ?? []
    const next=this.insertAt(previous,this.view.draft ? this.view.cursor : 0,item)
    if (next.tokens!==previous) this.editView({draft:next.tokens,cursor:next.cursor})
  }

  private editNumeric(id:string,modifier:Modifier): void {
    const {draft,cursor,panel}=this.view
    if (id==='clear') this.editView({draft:null,cursor:0})
    else if (id==='delete' && draft) {
      const next=this.removed(draft,cursor)
      this.editView({draft:next.tokens,cursor:next.cursor})
    } else if (id==='left'||id==='right') {
      const input=draft ?? (this.isForm(panel)?numericTokens(this.formValue()):[])
      const from=draft?cursor:input.length
      this.editView({draft:input,cursor:Math.max(0,Math.min(input.length,from+(id==='left'?-1:1)))})
    } else this.editDraft(this.key(id,modifier))
  }

  private commitForm(): void {
    const {panel,row,draft}=this.view
    if (!draft) return
    const value=this.engine.expression(draft)
    const numeric=value.toString()
    const view={...this.view,draft:null,cursor:0}
    if (panel==='window') {
      const field=windowFields[this.mode][row]
      if (field==='Grid'&&(!value.isInteger()||value.lt(1)||value.gt(maxSurfaceGrid))) throw new CalcError('WINDOW RANGE',0)
      this.save({windows:{...this.state.windows,[this.mode]:{...this.window,[field]:numeric}},view,
        ...(this.mode==='3D'?{surface:{...this.state.surface,trace:null}}:{})})
    } else if (panel==='factors') {
      if (value.lte(1)) throw new CalcError('DOMAIN',0)
      const factors:[string,string]=[...this.state.factors]
      factors[row]=numeric
      this.save({factors,view})
    } else if (panel==='tableSetup' && row<2) {
      if (row===1 && value.isZero()) throw new CalcError('INCREMENT',0)
      this.save({table:{...this.state.table,[row===0?'start':'step']:numeric,revealed:[]},view})
    }
  }

  private numberForm(id:string,modifier:Modifier): void {
    const {panel,row}=this.view
    if (id==='up'||id==='down'||id==='enter') {
      this.commitForm()
      if (id==='enter' && panel==='tableSetup' && row>=2) {
        const key=row===2?'independent':'dependent'
        const value=this.view.column===0?'Auto':'Ask'
        if (value!==this.state.table[key]) this.save({table:{...this.state.table,[key]:value,revealed:[]}})
        return
      }
      const size=this.formLength()
      const next=(row+(id==='up'?-1:1)+size)%size
      const option=next===2?this.state.table.independent:this.state.table.dependent
      this.editView({row:next,column:panel==='tableSetup'&&next>=2&&option==='Ask'?1:0,draft:null,cursor:0})
    } else if (panel==='tableSetup' && row>=2 && (id==='right'||id==='left')) {
      this.editView({column:id==='right'?1:0})
    } else if (panel!=='tableSetup'||row<2) this.editNumeric(id,modifier)
  }

  private get formatCount(): number {return formatFields.length-(this.mode==='SEQ'?0:1)}

  private format(id:string): void {
    const {row,column}=this.view
    if (this.mode==='3D') {
      if (id==='clear') this.showPlot('free')
      else if (id==='left'||id==='right'||id==='up'||id==='down') this.editView({column:1-column})
      else if (id==='enter') this.save({surface:{...this.state.surface,wireframe:column===1}})
      return
    }
    const field=formatFields[row]
    if (id==='clear') { this.showPlot('free'); return }
    if (id==='up'||id==='down') {
      const next=(row+(id==='up'?-1:1)+this.formatCount)%this.formatCount
      const group=formatFields[next]
      const selected=(group.values as readonly string[]).indexOf(this.state.format[group.key])
      this.editView({row:next,column:selected})
    } else if (id==='left'||id==='right') {
      if (!field) return
      this.editView({column:(column+(id==='left'?-1:1)+field.values.length)%field.values.length})
    } else if (id==='enter'&&field) {
      this.save({format:{...this.state.format,[field.key]:field.values[column]}})
    }
  }

  private showPlot(intent:PlotState['intent'], window?:WindowValues): void {
    if (this.store.state.screen.kind==='graph' && this.isForm(this.view.panel)) this.commitForm()
    const graph=window ? {...this.state,windows:{...this.state.windows,[this.mode]:window}} : this.state
    const {modes,memory,stats,matrix}=this.store.state
    if (this.mode==='3D') {
      const math=new SurfaceMath(graph,modes,{...memory,lists:stats.lists,matrices:matrix.values},stats)
      const curves=math.curves(),middle=Math.floor(math.grid/2)
      for (const curve of curves) math.trace(curve,middle,middle)
      const prior=graph.surface.trace
      const selected=curves[(curves.indexOf(prior?.curve??-1)+1)%curves.length]
      const trace=intent==='trace'&&selected!==undefined?math.trace(selected,middle,middle):null
      this.save({windows:graph.windows,surface:{...graph.surface,trace},view:graphView('plot')},{kind:'graph'})
      return
    }
    const engine=new GraphMath(graph,modes,{...memory,matrices:matrix.values},stats)
    engine.validateWindow()
    const p=engine.initialParameter()
    const curves=engine.curves()
    for (const index of curves) {
      try { engine.point(index,p) } catch (error) {
        if (!(error instanceof CalcError) || ['SYNTAX','ARGUMENT','MEMORY'].includes(error.code)) throw error
      }
    }
    for (const index of engine.relations.keys()) {
      const middle=new D(engine.window.Ymin).plus(engine.window.Ymax).div(2)
      try {engine.relationValue(index,p,middle)} catch (error) {
        if (!(error instanceof CalcError)||['SYNTAX','ARGUMENT','MEMORY'].includes(error.code)) throw error
      }
    }
    for (const index of plotIndices(stats)) buildStatPlot(stats,index,engine.window)
    const available=intent==='trace'?this.traces(engine):curves
    const curve=available.includes(this.state.plot?.curve ?? -1)?this.state.plot!.curve : available[0] ?? 0
    const w=engine.window
    const displayPoint=intent==='trace' || intent==='calculate'
    const centering=intent==='in'||intent==='out'||intent==='integer'||intent==='box'
    const prior=this.state.plot
    const x=centering&&prior?.visible?new D(prior.x):new D(w.Xmin).plus(w.Xmax).div(2)
    const y=centering&&prior?.visible?new D(prior.y):new D(w.Ymin).plus(w.Ymax).div(2)
    const traced=displayPoint?(curve>=10?this.statPoint(curve,new D(0),w):engine.safePoint(curve,p)):undefined
    const relationOnlyTrace=intent==='trace'&&!available.length&&engine.relations.size>0
    if (relationOnlyTrace) this.notice('Tap a relation boundary to trace it.')
    const plot:PlotState={intent:relationOnlyTrace?'free':intent,curve,
      parameter:(traced?.p??p).toString(),x:(traced?.x??x).toString(),y:(traced?.y??y).toString(),
      visible:intent!=='free'&&!relationOnlyTrace,bounds:[],curves:[]}
    this.save({windows:graph.windows,plot,view:graphView('plot')},{kind:'graph'})
  }

  private applyZoom(window:WindowValues): void {
    const old=this.window
    this.showPlot('free',window)
    this.save({previous:{...this.state.previous,[this.mode]:old}})
  }

  private zoom(id:string): void {
    const {row,column}=this.view
    const items=this.mode==='3D'?surfaceZoomItems:column===0?zoomItems:memoryZoomItems
    if (id==='left'||id==='right') {if(this.mode!=='3D')this.editView({column:1-column,row:0});return}
    if (id==='clear') {this.back();return}
    if (id==='up'||id==='down') {
      this.editView({row:(row+(id==='up'?-1:1)+items.length)%items.length})
      return
    }
    const item=items[id==='enter'?row:menuIndex(id)]
    if (!item) return
    this.selectZoom(item)
  }

  selectZoom(item:string):void {
    try {this.runZoom(item)}
    catch(error) {this.fail(error)}
  }

  private runZoom(item:string):void {
    if (this.mode==='3D') {
      if (!surfaceZoomItems.some(choice=>choice===item)) { this.notice('Use the 3D ZOOM menu.');return }
      if (item==='ZoomFit') { this.applyZoom(this.surfaceEngine.fitWindow());return }
      const surface=item==='Reset View'||item==='ZStandard'?{...initialSurface(),wireframe:this.state.surface.wireframe}:
        moveCamera(this.state.surface,0,0,item==='Zoom In'?1.25:.8)
      this.showPlot('free',item==='ZStandard'?standardWindow('3D',this.store.state.modes.angle):undefined)
      this.save({surface:{...surface,trace:null}})
      return
    }
    if (item==='ZPrevious'||item==='ZoomRcl') {
      const window=(item==='ZPrevious'?this.state.previous:this.state.zoomMemory)[this.mode]
      if (!window) throw new CalcError('UNDEFINED',0)
      this.applyZoom(window)
    } else if (item==='ZoomSto') {
      this.save({zoomMemory:{...this.state.zoomMemory,[this.mode]:{...this.window}}})
      this.showPlot('free')
    } else if (item==='SetFactors') this.open('factors')
    else if (item==='ZBox'||item==='Zoom In'||item==='Zoom Out'||item==='ZInteger') {
      this.showPlot(item==='ZBox'?'box':item==='Zoom In'?'in':item==='Zoom Out'?'out':'integer')
    } else if (item==='ZoomStat') this.applyZoom(zoomStatistics(this.store.state.stats,this.window))
    else this.applyZoom(zoomPreset(this.engine,item))
  }

  private tools(id:string): void {
    if (id==='clear') { this.showPlot('free'); return }
    if (id==='up'||id==='down') { this.editView({row:(this.view.row+(id==='up'?-1:1)+plotTools.length)%plotTools.length});return }
    const selected=id==='enter'?this.view.row:menuIndex(id)
    if (selected===0) this.showPlot('trace')
    if (selected===1) this.open('calc')
    if (selected===2) this.open('table')
    if (selected===3) this.open('zoom')
  }

  private calcMenu(id:string): void {
    const items=calcForMode[this.mode]
    if (id==='clear') {this.showPlot('free');return}
    if (id==='up'||id==='down') {this.editView({row:(this.view.row+(id==='up'?-1:1)+items.length)%items.length});return}
    const action=items[id==='enter'?this.view.row:menuIndex(id)]
    if (!action) return
    const engine=this.engine
    if (!engine.curves().length) throw new CalcError('INVALID',0)
    if (action==='intersect'&&engine.curves().length<2) throw new CalcError('ARGUMENT',0)
    const previous=this.state.plot
    this.showPlot('calculate')
    const plot=this.state.plot!
    let position=plot.parameter
    if (previous?.visible && engine.curves().includes(previous.curve)) {
      const [lo,hi]=engine.domain()
      const p=new D(previous.parameter)
      if (p.gte(lo)&&p.lte(hi)) position=previous.parameter
    }
    this.save({plot:{...this.withParameter(plot,new D(position),engine),operation:action}})
  }

  private withParameter(plot:PlotState,p:InstanceType<typeof D>,engine=this.engine): PlotState {
    const point=plot.curve>=10?this.statPoint(plot.curve,p,engine.window):engine.safePoint(plot.curve,p)
    return {...plot,parameter:(point?.p??p).toString(),x:(point?.x ?? (this.mode==='FUNC'||this.mode==='SEQ'?p:new D(plot.x))).toString(),
      y:point?.y.toString() ?? plot.y,visible:true}
  }

  private movePlot(plot:PlotState,id:string,modifier:Modifier): void {
    const engine=this.engine
    const direction=id==='left'||id==='down'?-1:1
    const available=plot.intent==='trace'?this.traces(engine):engine.curves()
    const traced=['trace','calculate','result'].includes(plot.intent)&&available.length>0
    const horizontal=id==='left'||id==='right'
    if (traced) {
      if (horizontal) {
        if (plot.curve>=10) {
          this.save({plot:this.withParameter(plot,new D(plot.parameter).plus(direction),engine)})
          return
        }
        const [min,max,step]=engine.domain()
        const next=new D(plot.parameter).plus(step.times(direction*(modifier==='alpha'?5:1)))
        const intent=plot.intent==='result'?'trace':plot.intent
        const outside=next.lt(min)||next.gt(max)
        const pan=outside&&intent==='trace'&&this.mode==='FUNC'
        const offset=max.minus(min).div(2).times(direction)
        const windows=pan?{...this.state.windows,FUNC:{...engine.window,
          Xmin:min.plus(offset).toString(),Xmax:max.plus(offset).toString()}}:this.state.windows
        const p=pan?next:D.min(max,D.max(min,next))
        this.save({windows,plot:{...this.withParameter(plot,p,engine),result:undefined,intent},
          view:{...this.view,draft:null,cursor:0}})
      } else {
        const curves=available.filter(item=>plot.operation!=='intersect'||plot.curves.length!==1||item!==plot.curves[0])
        const index=(curves.indexOf(plot.curve)+direction+curves.length)%curves.length
        const next={...plot,curve:curves[index] ?? plot.curve,result:undefined,intent:plot.intent==='result'?'trace' as const:plot.intent}
        const p=next.curve>=10?new D(0):plot.curve>=10?engine.initialParameter():new D(plot.parameter)
        this.save({plot:this.withParameter(next,p,engine)})
      }
      return
    }
    const lower=new D(horizontal?engine.window.Xmin:engine.window.Ymin)
    const upper=new D(horizontal?engine.window.Xmax:engine.window.Ymax)
    const start=new D(horizontal?plot.x:plot.y)
    const step=upper.minus(lower).div((horizontal?plotWidth(engine.modes):plotHeight(engine.modes))-1)
    const next=D.min(upper,D.max(lower,start.plus(step.times(direction*(modifier==='alpha'?5:1)))))
    this.save({plot:{...plot,[horizontal?'x':'y']:next.toString(),visible:true}})
  }

  private plot(id:string,modifier:Modifier): void {
    if (this.mode==='3D') {this.surfacePlot(id);return}
    const plot=this.state.plot
    if (!plot) {this.showPlot('free');return}
    if (id==='clear') {
      if (this.view.draft) this.editView({draft:null,cursor:0})
      else if(this.store.state.stats.shade) {
        const {shade:_drawn,...stats}=this.store.state.stats
        this.store.patch({stats})
      }
      else this.showPlot('free')
    } else if (plot.intent==='trace'&&this.engine.relations.has(plot.curve)) {
      if (id==='left'||id==='right') {
        const engine=this.engine,[min,max,step]=engine.domain()
        const x=D.max(min,D.min(max,new D(plot.x).plus(step.times(id==='left'?-1:1))))
        this.traceByTouch({curve:plot.curve,parameter:x,boundary:{x,y:new D(plot.y),p:x}})
      }
    } else if (['up','down','left','right'].includes(id)) {
      if (this.view.draft && (id==='left'||id==='right')) this.editNumeric(id,modifier)
      else this.movePlot(plot,id,modifier)
    } else if (id==='enter') this.takePlot(plot)
    else if (plot.curve<10&&['trace','calculate','result'].includes(plot.intent)) this.editNumeric(id,modifier)
  }

  private surfacePlot(id:string):void {
    const surface=this.state.surface,trace=surface.trace
    if (id==='clear') { if(trace)this.save({surface:{...surface,trace:null}});return }
    if (id==='add'||id==='subtract') {this.moveSurface(0,0,id==='add'?1.25:.8);return}
    const dx=id==='right'?1:id==='left'?-1:0,dy=id==='up'?1:id==='down'?-1:0
    if (!dx&&!dy) return
    if (!trace) {this.moveSurface(dx*10,dy*10);return}
    const math=this.surfaceEngine
    const clamp=(n:number)=>Math.max(0,Math.min(math.grid,n))
    const next=math.trace(trace.curve,clamp(trace.ix+dx),clamp(trace.iy+dy))
    this.save({surface:{...surface,trace:next}})
  }

  private takePlot(plot:PlotState): void {
    const engine=this.engine
    const p=this.view.draft?engine.expression(this.view.draft):new D(plot.parameter)
    const x=new D(plot.x), y=new D(plot.y)
    const view={...this.view,draft:null,cursor:0}
    if (plot.intent==='box') {
      if (!plot.anchor) this.save({plot:{...plot,anchor:[plot.x,plot.y]},view})
      else this.applyZoom(windowBox(this.window,new D(plot.anchor[0]),x,new D(plot.anchor[1]),y))
      return
    }
    if (plot.intent==='integer') {
      this.applyZoom(centered({...this.window,Xscl:'10',Yscl:'10'},x.round(),y.round(),new D(plotWidth(engine.modes)-1).div(2),new D(plotHeight(engine.modes)-1).div(2)))
      return
    }
    if (plot.intent==='in'||plot.intent==='out') {
      const lengths=[new D(this.window.Xmax).minus(this.window.Xmin).div(2),new D(this.window.Ymax).minus(this.window.Ymin).div(2)]
      const [width,height]=lengths.map((value,i)=>plot.intent==='in'?value.div(this.state.factors[i]):value.times(this.state.factors[i]))
      this.applyZoom(centered(this.window,x,y,width,height))
      return
    }
    if (plot.intent==='trace'||plot.intent==='result') {
      if (this.view.draft) {
        const [min,max]=engine.domain()
        if (p.lt(min)||p.gt(max)) throw new CalcError('BOUND',0)
        this.save({plot:this.withParameter({...plot,intent:'trace',result:undefined},p,engine),view})
      } else if (plot.intent==='trace'&&plot.curve<10&&this.mode==='FUNC'&&engine.safePoint(plot.curve,p)) {
        const {Xmin,Xmax,Ymin,Ymax}=this.window
        const window=centered(this.window,x,y,new D(Xmax).minus(Xmin).div(2),new D(Ymax).minus(Ymin).div(2))
        this.save({windows:{...this.state.windows,FUNC:window},previous:{...this.state.previous,FUNC:this.window}})
      }
      return
    }
    const action=plot.operation
    if (plot.intent!=='calculate'||!action) return
    if (action==='intersect'&&plot.curves.length<2) {
      const curves=[...plot.curves,plot.curve]
      if (curves.length===2 && curves[0]===curves[1]) throw new CalcError('ARGUMENT',0)
      const next=curves.length===1?engine.curves().find(index=>index!==plot.curve) ?? plot.curve:plot.curve
      this.save({plot:this.withParameter({...plot,curves,curve:next},p,engine),view})
      return
    }
    const limitCount=action==='∫f(x)dx'?1:['zero','minimum','maximum'].includes(action)?2:0
    if (plot.bounds.length<limitCount) {
      if (plot.bounds.length===1&&p.lte(plot.bounds[0])) throw new CalcError('BOUND',0)
      this.save({plot:{...this.withParameter(plot,p,engine),bounds:[...plot.bounds,p.toString()]},view})
      return
    }

    const bounds=action==='∫f(x)dx'?[...plot.bounds,p.toString()]:plot.bounds
    const outcome=engine.calculate(plot.curve,action,p,bounds,plot.curves)
    const result:NonNullable<PlotState['result']>={label:action,amount:outcome.value.toString()}
    if (action==='∫f(x)dx') result.integral=[bounds[0],bounds[1]]
    const curve=action==='intersect'?plot.curves[0]:plot.curve
    const {point}=outcome
    const memory=this.store.state.memory
    this.store.patch({
      graph:{...this.state,view,plot:{...plot,intent:'result',result,visible:true,curve,
        parameter:point.p.toString(),x:point.x.toString(),y:point.y.toString()}},
      memory:{...memory,ans:outcome.value.toString(),ansPresentation:undefined,
        variables:{...memory.variables,X:point.x.toString(),Y:point.y.toString(),
          ...(this.mode==='PAR'?{T:point.p.toString()}:this.mode==='POL'?{'θ':point.p.toString()}:{}),
        }},
    })
  }

  private table(id:string,modifier:Modifier): void {
    const {row,column,draft}=this.view
    const table=this.state.table
    const math=this.engine
    const columns=math.columns()
    const manual=table.independent==='Ask'
    if (id==='enter') {
      if (column===0 && manual && draft) {
        const x=math.expression(draft)
        const input=[...table.manual]
        input[row]=x.toString()
        this.save({table:{...table,manual:input,revealed:[]},view:{...this.view,row:Math.min(row+1,input.length),draft:null,cursor:0}})
      } else if (column>0&&table.dependent==='Ask'&&math.tableInput(row)!==undefined) {
        const key=this.mode+':'+row+':'+column
        this.save({table:{...table,revealed:[...new Set([...table.revealed,key])]}})
      }
    } else if (id==='up'||id==='down') {
      const next=row+(id==='up'?-1:1)
      const safe=manual?Math.max(0,Math.min(next,table.manual.length)):Math.max(-999999,Math.min(next,999999))
      this.editView({row:safe,draft:null,cursor:0})
    } else if ((id==='left'||id==='right')&&!draft) {
      this.editView({column:Math.max(0,Math.min(column+(id==='left'?-1:1),columns.length))})
    } else if (id==='clear' && !draft) {
      this.back()
    } else if (manual && column===0) {
      if (id==='delete'&&!draft) {
        this.save({table:{...table,manual:table.manual.filter((_,i)=>i!==row),revealed:[]}})
      } else this.editNumeric(id,modifier)
    }
  }

}
