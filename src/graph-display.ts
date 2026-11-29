import type Decimal from 'decimal.js'
import type { MemoryState } from './calculator-state'
import { distributionDensity, evaluateDistribution, isDistribution, shadeSpec } from './distributions'
import { formatAnswer } from './format'
import { CalcError } from './errors'
import { graphPrompt, plotTools } from './graph-controller'
import { GraphMath, plotFrame, type GraphHit, type Point } from './graph-math'
import {
  activeWindow, calcForMode, equationLabels, formatFields, graphColors, graphStyles, memoryZoomItems,
  parameterName, rowForCurve, surfaceZoomItems, tableFields, windowFields, zoomItems, type GraphState,
} from './graph-state'
import { expressionRows } from './mathprint-layout'
import { menuLabel } from './menus'
import type { MatrixValues } from './matrix-state'
import type { Modes } from './modes'
import { angle, D, asReal, real } from './numbers'
import { buildStatPlot, plotIndices, type PlotSeries } from './stat-plots'
import type { StatsState } from './stats-state'
import { inputText } from './tokens'
import { SurfaceDisplay, traceLabels } from './surface-display'
import { closestOnSegment, type Position, type PlotFrame } from './graph-touch'
import { RelationGrid, strictBoundary, type RelationMesh, type RelationOperator } from './graph-relations'
import { drawCaretBar, drawScreenTabs, drawSelection, graphPaper, lightGraphCurves, modernScreen, screenPalette, setScreenFont } from './screen-theme'

export const HORIZONTAL_HOME_TOP=161

type ProjectedPoint=Point&{px:number;py:number}
type ProjectedSeries=(ProjectedPoint|null|undefined)[]
interface PlottedRelation { operator:RelationOperator; mesh:RelationMesh }
interface PlotCache {
  equations: GraphState['equations']
  windows: GraphState['windows']
  sequenceOffset: number
  format: GraphState['format']
  modes: Modes
  memory: MemoryState
  stats: StatsState
  matrices:MatrixValues
  width: number
  window: GraphMath['window']
  points: Map<number,ProjectedSeries>
  relations: Map<number,PlottedRelation>
  refine?:()=>void
  statPlots: PlotSeries[]
  density?: {points:Point[];area:string}
  started: number
}

export function graphStatus(graph:GraphState,modes:Modes): string {
  const {view,plot}=graph
  if (modes.graph==='3D') {
    if (view.panel==='plot') return graph.surface.trace?'3D TRACE '+traceLabels(graph.surface.trace,modes)
      .map((value,i)=>'xyz'[i]+'='+value).join(' '):'3D GRAPH'
    if (view.panel==='format') return '3D FORMAT '+(view.column===0?'Shaded':'Wireframe')
    if (view.panel==='zoom') return '3D ZOOM '+(surfaceZoomItems[view.row]??'')
  }
  if (view.panel==='plot'&&plot) {
    return graphPrompt(plot,modes.graph) || (plot.result ? plot.result.label+' = '+formatAnswer(plot.result.amount,modes) :
      plot.intent==='trace' ? 'TRACE' : 'GRAPH')
  }
  if (view.panel==='equations') {
    return (equationLabels[modes.graph][view.row]??'Y=')+' '+inputText(graph.equations[modes.graph][view.row]?.tokens??[])
  }
  if (view.panel==='window') return 'WINDOW '+(windowFields[modes.graph][view.row]??'')
  if (view.panel==='tableSetup') return 'TBLSET '+(tableFields[view.row]??'')
  if (view.panel==='format') return 'FORMAT '+(formatFields[view.row]?.label??'')
  if (view.panel==='zoom') return (view.column?'MEMORY ':'ZOOM ')+((view.column?memoryZoomItems:zoomItems)[view.row]??'')
  if (view.panel==='calc') return 'CALCULATE '+(calcForMode[modes.graph][view.row]??'')
  if (view.panel==='table') return 'TABLE'
  if (view.panel==='tools') return 'F5 '+(plotTools[view.row]??'')
  return view.panel==='styles'?'GRAPH STYLE':'ZOOM FACTORS'
}

export class GraphDisplay {
  private get palette() { return screenPalette(this.ctx) }
  private cache?: PlotCache
  private scheduled?:PlotCache
  private readonly surface:SurfaceDisplay
  get pending():boolean {return !!this.cache?.refine}

  constructor(private readonly ctx:CanvasRenderingContext2D, private readonly measure:(text:string,size:number)=>number,
    private readonly onRefine:()=>void, private readonly stillImage = false) {this.surface=new SurfaceDisplay(ctx)}

  nearest(position:Position):GraphHit|undefined {
    const cache=this.cache
    if (!cache) return
    const frame=plotFrame(cache.modes)
    let best:GraphHit|undefined,limit=12
    for (const [curve,series] of cache.points) {
      let previous:ProjectedPoint|null=null
      for (const sample of series) {
        if (sample===undefined) continue
        if (sample===null) {previous=null;continue}
        const end={x:sample.px,y:sample.py}
        const start=previous&&Math.abs(previous.py-sample.py)<frame.height*2?previous:sample
        const near=closestOnSegment(position,{x:start.px,y:start.py},end)
        if (near.distance<limit) {
          limit=near.distance
          const parameter=start.p.plus(sample.p.minus(start.p).times(near.t))
          best={curve,parameter}
        }
        previous=sample
      }
    }
    const w=cache.window
    const width=new D(w.Xmax).minus(w.Xmin),height=new D(w.Ymax).minus(w.Ymin)
    const project=(p:Position)=>({x:frame.left+p.x*frame.width,y:frame.top+p.y*frame.height})
    for (const [curve,{mesh}] of cache.relations) for (const path of mesh.boundary) {
      for (let i=1;i<path.length;i++) {
        const near=closestOnSegment(position,project(path[i-1]),project(path[i]))
        if (near.distance<limit) {
          limit=near.distance
          const x=new D(w.Xmin).plus(width.times((near.point.x-frame.left)/frame.width))
          const y=new D(w.Ymax).minus(height.times((near.point.y-frame.top)/frame.height))
          best={curve,parameter:x,boundary:{x,y,p:x}}
        }
      }
    }
    for (const series of cache.statPlots) for (const [index,point] of series.points.entries()) {
      const x=frame.left+point.x.minus(w.Xmin).div(width).toNumber()*frame.width
      const y=frame.top+new D(w.Ymax).minus(point.y).div(height).toNumber()*frame.height
      const distance=Math.hypot(position.x-x,position.y-y)
      if (distance<limit) {limit=distance;best={curve:series.index+10,parameter:new D(index)}}
    }
    return best
  }

  paint(graph:GraphState,modes:Modes,memory:MemoryState,stats:StatsState,matrices:MatrixValues): void {
    const panel=graph.view.panel
    if (modes.graph==='3D'&&panel==='plot') this.surface.paint(graph,modes,memory,matrices,stats)
    else if (panel==='plot') this.plot(graph,modes,memory,stats,matrices)
    else if (panel==='table'&&modes.split==='GRAPH-TABLE') this.plot(graph,modes,memory,stats,matrices,'table')
    else {
      const titles={equations:'Y=   '+modes.graph,window:'WINDOW',zoom:'ZOOM   MEMORY',
        format:'FORMAT',tableSetup:'TBLSET',table:'TABLE',calc:'CALCULATE',factors:'ZOOM FACTORS',styles:'GRAPH STYLE',tools:'GRAPH TOOLS'}
      if (panel==='zoom'&&modes.graph!=='3D') {
        drawScreenTabs(this.ctx,['ZOOM','MEMORY'],graph.view.column)
        this.ctx.fillStyle=this.palette.rule
        this.ctx.fillRect(15,31,290,1)
      } else this.header(titles[panel])
      if (panel==='equations') this.equations(graph,modes)
      else if (panel==='zoom') this.menu(graph.view.row,modes.graph==='3D'?surfaceZoomItems:graph.view.column?memoryZoomItems:zoomItems)
      else if (panel==='calc') this.menu(graph.view.row,calcForMode[modes.graph])
      else if (panel==='tools') this.menu(graph.view.row,plotTools)
      else if (panel==='format'&&modes.graph==='3D') {
        this.row(54,'Shaded',graph.view.column===0,graph.surface.wireframe?undefined:'On')
        this.row(76,'Wireframe',graph.view.column===1,graph.surface.wireframe?'On':undefined)
      } else if (panel==='format') this.format(graph,modes)
      else if (panel==='table') this.table(graph,modes,memory,stats,matrices,{left:12,top:43,width:296,height:188})
      else this.form(graph,modes,panel)
    }
  }

  paintHorizontalHome(graph:GraphState,modes:Modes,memory:MemoryState,stats:StatsState,matrices:MatrixValues,topActive:boolean): void {
    this.plot(graph,modes,memory,stats,matrices,topActive?'graph':'home')
    this.label('HOME',15,HORIZONTAL_HOME_TOP-3,{size:10,color:topActive?this.palette.muted:this.palette.accent,bold:true})
    this.ctx.fillStyle=this.palette.rule
    this.ctx.fillRect(15,HORIZONTAL_HOME_TOP,290,1)
  }

  private label(value:string,x:number,y:number,style: {color?:string;size?:number;bold?:boolean;right?:boolean;max?:number} = {}): void {
    const ctx=this.ctx
    setScreenFont(ctx, style.size ?? 14, style.bold ? 600 : 400)
    ctx.fillStyle=style.color??this.palette.text
    ctx.textAlign=style.right?'right':'left'
    if (style.max!==undefined) ctx.fillText(value,x,y,style.max)
    else ctx.fillText(value,x,y)
    ctx.textAlign='left'
  }

  private header(title:string, tab?:string): void {
    this.label(title,15,21,{size:12,bold:true,color:this.palette.muted})
    if (tab) this.label(tab,305,21,{size:11,right:true,color:this.palette.accent,bold:true})
    this.ctx.fillStyle=this.palette.rule
    this.ctx.fillRect(15,31,290,1)
  }

  private row(y:number,label:string,selected:boolean,right?:string): void {
    if (selected) drawSelection(this.ctx,11,y-16,298,20)
    this.label(label,18,y,{size:15,max:right?112:287})
    if (right) this.label(right,303,y,{color:selected?this.palette.result:this.palette.accent,size:14,right:true,max:178})
  }

  private menu(row:number,options:readonly string[]): void {
    const start=Math.max(0,row-8)
    options.slice(start,start+9).forEach((name,index)=>this.row(52+index*21,menuLabel(index+start)+':'+name,row===index+start))
    if (options.length>start+9) this.label('↓',304,231,{size:12,right:true,color:this.palette.muted})
  }

  private equations(graph:GraphState,modes:Modes): void {
    const {view}=graph
    const names=modes.graph==='SEQ'&&graph.sequenceOffset?equationLabels.SEQ.map(name=>
      name.replace('(n)','(n+'+graph.sequenceOffset+')')):equationLabels[modes.graph]
    const equations=graph.equations[modes.graph]
    const start=Math.max(0,view.row-5)
    let top=39
    for (let index=start;index<equations.length && top<=224;index++) {
      const equation=equations[index]
      const selected=view.row===index
      const style=graphStyles[equation.style]
      const box=expressionRows(equation.tokens,selected&&view.column===2?view.cursor:undefined,this.measure,213,modes.entry==='MATHPRINT',14)
      const active=box.find(item=>item.caret)??box[0]
      const height=Math.max(22,Math.ceil(active.above+active.below+6))
      const y=top+active.above+1
      if (selected) drawSelection(this.ctx,11,top,298,height-1)
      const brush=this.palette.curves[equation.color]
      this.label(modes.graph==='3D'?'▧':style.startsWith('dot')?'·':style.startsWith('shade')?'▧':style==='thick'?'━':'─',14,y,{color:brush,bold:true})
      this.label(names[index]+(equation.enabled?'=':':'),33,y,
        {color:equation.enabled?this.palette.result:selected?this.palette.input:this.palette.muted,size:13,max:55,bold:true})
      if (selected && view.column < 2) {
        this.ctx.fillStyle=this.palette.accent
        this.ctx.fillRect(view.column===0?16:33,y+3,view.column===0?10:50,2)
      }
      this.ctx.save()
      this.ctx.beginPath()
      this.ctx.rect(91,top,214,240-top)
      this.ctx.clip()
      this.ctx.fillStyle=this.palette.text
      const x=94-(active.caret?Math.max(0,active.caret.x+10-210):0)
      active.draw(this.ctx,x,y)
      if (active.caret) drawCaretBar(this.ctx,x+active.caret.x,y+active.caret.y,active.caret.size)
      this.ctx.restore()
      top+=height
    }
    if (top>224 || start>0) this.label('↕',307,228,{right:true,color:this.palette.muted,size:11})
  }

  private form(graph:GraphState,modes:Modes,panel:'window'|'factors'|'tableSetup'|'styles'): void {
    const {view}=graph
    const window=activeWindow(graph,modes)
    const style=graph.equations[modes.graph][view.row]
    const specs=panel==='window'?windowFields[modes.graph].map(key=>[key,formatAnswer(window[key],modes)]):
      panel==='factors'?[['XFact',graph.factors[0]],['YFact',graph.factors[1]]]:
      panel==='styles'?(modes.graph==='3D'?[['Color',String((style?.color??0)+1)]]:[['Style',graphStyles[style?.style??0]],['Color',String((style?.color??0)+1)]]):
      tableFields.map((key,i)=>[key,i===0?formatAnswer(graph.table.start,modes):
        i===1?formatAnswer(graph.table.step,modes):i===2?graph.table.independent:graph.table.dependent])
    const selected=panel==='styles'?view.column:view.row
    const start=Math.max(0,selected-8)
    specs.slice(start,start+9).forEach(([name,value],index)=>{
      const current=index+start===selected
      const y=53+index*21
      if (panel==='tableSetup'&&index+start>=2) {
        this.row(y,name,current)
        for (const [column,option] of ['Auto','Ask'].entries()) {
          const x=173+column*68
          if (current&&view.column===column) {
            this.ctx.strokeStyle=this.palette.muted
            this.ctx.strokeRect(x-4,y-13,49,17)
          }
          this.label(option,x,y,{color:option===value?this.palette.accent:current?this.palette.input:this.palette.muted})
        }
      } else this.row(y,name,current,current&&view.draft?inputText(view.draft):value)
    })
    if (panel==='styles') {
      this.ctx.fillStyle=this.palette.curves[style?.color??0]
      this.ctx.fillRect(222,modes.graph==='3D'?62:98,82,4)
    }
  }

  private format(graph:GraphState,modes:Modes): void {
    const spec=graph.view
    const fields=modes.graph==='SEQ'?formatFields:formatFields.slice(0,-1)
    const start=Math.max(0,spec.row-4)
    fields.slice(start,start+5).forEach((field,index)=>{
      const y=48+index*38
      const selected=spec.row===start+index
      if (selected) drawSelection(this.ctx,11,y-12,298,32)
      this.label(field.label,18,y,{size:11,color:selected?this.palette.input:this.palette.muted,bold:true})
      let x=18
      field.values.forEach((value,column)=>{
        const width=this.measure(value,12)
        if (spec.row===start+index&&spec.column===column) {
          this.ctx.fillStyle=this.palette.accent
          this.ctx.fillRect(x,y+17,width,2)
        }
        this.label(value,x,y+14,{size:12,color:graph.format[field.key]===value?this.palette.result:selected?this.palette.input:this.palette.muted})
        x+=width+11
      })
    })
  }

  private sample(graph:GraphState,modes:Modes,memory:MemoryState,stats:StatsState,matrices:MatrixValues,width:number,
    px:(n:Decimal)=>number,py:(n:Decimal)=>number): PlotCache {
    const cached=this.cache
    if (cached?.equations===graph.equations&&cached.windows===graph.windows&&cached.format===graph.format&&cached.sequenceOffset===graph.sequenceOffset&&
        cached.modes===modes&&cached.memory===memory&&cached.stats===stats&&cached.matrices===matrices&&cached.width===width) return cached
    const engine=new GraphMath(graph,modes,{...memory,matrices},stats)
    const curves=engine.curves(),parameters=engine.sampleParameters(width)
    // Draw a sparse first pass at the real sample coordinates, then fill in the remaining points.
    const budget=132,steps=Math.max(1,Math.ceil(parameters.length*curves.length/budget))
    const points=new Map<number,ProjectedSeries>(curves.map(curve=>[curve,Array<ProjectedPoint|null|undefined>(parameters.length)]))
    const sample=(curve:number,index:number)=>{
      const point=engine.safePoint(curve,parameters[index])
      points.get(curve)![index]=point?{...point,px:px(point.x),py:py(point.y)}:null
    }
    const missing:number[]=[]
    for(let i=0;i<parameters.length;i++) {
      if(i%steps===0||i===parameters.length-1)for(const curve of curves)sample(curve,i)
      else if(curves.length)missing.push(i)
    }
    const statPlots=plotIndices(stats).flatMap(index=>{
      try {return [buildStatPlot(stats,index,engine.window)]}
      catch(error) {if(error instanceof CalcError)return [];throw error}
    })
    const density=this.sampleDensity(stats,engine,width)
    const relations=new Map<number,PlottedRelation>(), refineRelations:(()=>void)[]=[]
    const columns=Math.max(8,Math.floor(16/Math.sqrt(engine.relations.size||1)))
    for (const [curve,{operator}] of engine.relations) {
      const value=(x:Decimal,y:Decimal)=>engine.safeRelationValue(curve,x,y)
      const mesh=new RelationGrid(engine.window,value,operator,columns,Math.round(columns*.75)).sample()
      const refined=new RelationGrid(engine.window,value,operator)
      relations.set(curve,{operator,mesh})
      for (let row=0;row<=refined.rows;row++) refineRelations.push(()=>{
        refined.sampleRow(row)
        if (row===refined.rows) relations.set(curve,{operator,mesh:refined.mesh()})
      })
    }
    const result:PlotCache={equations:graph.equations,windows:graph.windows,format:graph.format,sequenceOffset:graph.sequenceOffset,
      modes,memory,stats,matrices,width,window:engine.window,points,relations,statPlots,density,started:Date.now()}
    let refined=0
    const explicitCount=missing.length*curves.length,total=explicitCount+refineRelations.length
    if(total)result.refine=()=>{
      const start=performance.now()
      do {
        if (refined<explicitCount) {
          const index=missing[Math.floor(refined/curves.length)],curve=curves[refined%curves.length]
          sample(curve,index)
        } else refineRelations[refined-explicitCount]()
        refined++
      } while(refined<total&&performance.now()-start<9)
      if(refined===total)result.refine=undefined
    }
    this.cache=result
    return result
  }

  private scheduleRefinement(cache:PlotCache):void {
    if(!cache.refine||this.scheduled===cache)return
    this.scheduled=cache
    requestAnimationFrame(()=>{
      if(this.scheduled===cache)this.scheduled=undefined
      if(this.cache!==cache||!cache.refine)return
      cache.refine()
      this.onRefine()
    })
  }

  private sampleDensity(stats:StatsState,engine:GraphMath,width:number): PlotCache['density'] {
    const shade=stats.shade
    if(!shade||!isDistribution(shade.function))return undefined
    const spec=shadeSpec(shade)
    if(!spec)return undefined
    const {kind,parameters}=spec
    const min=new D(engine.window.Xmin), max=new D(engine.window.Xmax)
    const size=Math.ceil(width/2)
    const points=Array.from({length:size+1},(_,i)=>{
      const x=min.plus(max.minus(min).times(i).div(size))
      let y=new D(0)
      try {y=distributionDensity(kind,x,parameters)} catch(error) {if(!(error instanceof CalcError))throw error}
      return {x,y,p:x}
    })
    try {return {points,area:shade.area??asReal(evaluateDistribution(shade.function,shade.arguments.map(real),0),0).toString()}}
    catch {return undefined}
  }

  private table(graph:GraphState,modes:Modes,memory:MemoryState,stats:StatsState,matrices:MatrixValues,area:PlotFrame,layout:'full'|'focused'|'follows'='full'): void {
    const engine=new GraphMath(graph,modes,{...memory,matrices},stats)
    const all=engine.columns()
    const {view,table}=graph
    const column=Math.min(view.column,all.length)
    const count=layout==='full'?3:1
    const offset=Math.max(0,column-count)
    const columns=all.slice(offset,offset+count)
    const cellWidth=area.width/Math.max(2,columns.length+1)
    const rowCount=Math.floor((area.height-18)/19)
    const follows=layout==='follows'
    const start=follows?Math.floor(new D(graph.plot?.parameter??table.start).minus(table.start).div(table.step).toNumber())-2:
      (view.row<0?view.row:Math.max(0,view.row-rowCount+1))
    const labels=[parameterName[modes.graph],...columns.map(col=>col.name)]
    for (let i=0;i<labels.length;i++) this.label(labels[i],area.left+i*cellWidth+5,area.top+11,{size:11,color:this.palette.accent,bold:true,max:cellWidth-6})
    this.ctx.fillStyle=this.palette.rule
    this.ctx.fillRect(area.left,area.top+15,area.width,1)
    for (let i=0;i<rowCount;i++) {
      const row=start+i
      const value=engine.tableInput(row)
      const values=[value?.toString()??'']
      for (const [index,col] of columns.entries()) {
        if (!value || (table.dependent==='Ask'&&!table.revealed.includes(modes.graph+':'+row+':'+(offset+index+1)))) {
          values.push('')
          continue
        }
        try {values.push(engine.cell(col,value).toString())}
        catch (error) {
          if (error instanceof CalcError || error instanceof RangeError) values.push('ERR')
          else throw error
        }
      }
      for (let n=0;n<values.length;n++) {
        const current=n===0?0:offset+n
        const x=area.left+n*cellWidth
        const y=area.top+31+i*19
        const selected=!follows&&row===view.row&&column===current
        if (selected) drawSelection(this.ctx,x,y-14,cellWidth,17)
        const value=values[n]
        const label=selected&&view.draft?inputText(view.draft):value==='ERR'?value:value?formatAnswer(value,modes):''
        this.label(label,x+5,y,{size:layout==='full'?13:10,max:cellWidth-7})
      }
    }
  }

  private plot(graph:GraphState,modes:Modes,memory:MemoryState,stats:StatsState,matrices:MatrixValues,focus:'graph'|'table'|'home'='graph'): void {
    const {format}=graph
    const plot=focus==='table'?null:graph.plot
    const title=focus==='table'?'TABLE':plot?.intent==='trace'?'TRACE':plot?.operation?'CALC':'GRAPH'
    this.header(title,modes.graph)
    const split=modes.split==='GRAPH-TABLE'
    const horizontal=modes.split==='HORIZONTAL'
    const frame=plotFrame(modes)
    const w=activeWindow(graph,modes)
    const ctx=this.ctx
    const xi=new D(w.Xmin), xa=new D(w.Xmax), yi=new D(w.Ymin), ya=new D(w.Ymax)
    const dx=xa.minus(xi),dy=ya.minus(yi)
    if (dx.lte(0)||dy.lte(0)) return
    const px=(x:Decimal)=>frame.left+clip(x.minus(xi).div(dx).toNumber())*frame.width
    const py=(y:Decimal)=>frame.top+clip(ya.minus(y).div(dy).toNumber())*frame.height
    ctx.save()
    ctx.beginPath()
    ctx.rect(frame.left,frame.top,frame.width,frame.height)
    ctx.clip()
    const light = format.background==='Light' && modes.screenTheme==='MODERN'
    const plotPalette = format.background === 'Dark' && modes.screenTheme === 'MODERN LIGHT' ? modernScreen : this.palette
    const colors = light ? {Gray:'#59635D',Light:'#414A45',Blue:'#24578A',Green:'#285D39',White:'#FFFFFF'}
      : {Gray:plotPalette.border,Light:plotPalette.axis,Blue:plotPalette.curves[0],Green:plotPalette.curves[2],White:plotPalette.result}
    const brushes=light?lightGraphCurves:plotPalette.curves
    ctx.fillStyle = graphPaper(ctx, format.background)
    ctx.fillRect(frame.left,frame.top,frame.width,frame.height)
    const xx=ticks(xi,xa,new D(w.Xscl))
    const yy=ticks(yi,ya,new D(w.Yscl))
    ctx.strokeStyle=format.gridColor==='Gray'&&!light?plotPalette.grid:colors[format.gridColor]
    ctx.fillStyle=ctx.strokeStyle
    if (format.grid==='GridLine') {
      for (const value of xx) this.line(px(value),frame.top,px(value),frame.top+frame.height)
      for (const value of yy) this.line(frame.left,py(value),frame.left+frame.width,py(value))
    } else if (format.grid==='GridDot') {
      for (const x of xx) for (const y of yy) ctx.fillRect(px(x),py(y),1,1)
    }
    if (format.axes!=='AxesOff') {
      ctx.strokeStyle=colors[format.axes]
      const x=px(new D(0)), y=py(new D(0))
      this.line(frame.left,y,frame.left+frame.width,y)
      this.line(x,frame.top,x,frame.top+frame.height)
      for (const point of xx) this.line(px(point),y-2,px(point),y+2)
      for (const point of yy) this.line(x-2,py(point),x+2,py(point))
      if (format.labels==='LabelOn') {
        this.label('x',frame.left+frame.width-9,Math.max(frame.top+10,Math.min(y-4,frame.top+frame.height-5)),{size:9,color:light?'#414A45':plotPalette.muted})
        this.label('y',Math.max(frame.left+2,Math.min(x+5,frame.left+frame.width-8)),frame.top+9,{size:9,color:light?'#414A45':plotPalette.muted})
      }
    }
    if (modes.graph==='SEQ'&&format.sequence==='Web') {
      ctx.strokeStyle=colors.Gray
      const low=D.min(xi,yi), high=D.max(xa,ya)
      this.line(px(low),py(low),px(high),py(high))
    }

    const cache=this.sample(graph,modes,memory,stats,matrices,frame.width,px,py)
    this.scheduleRefinement(cache)
    const {points,relations,statPlots,density,started}=cache
    this.drawRelations(relations,frame,graph,brushes)
    const jumpHeight=dy.times(2)
    let animated=0
    for (const [curve,series] of points) {
      const equation=graph.equations[modes.graph][rowForCurve(modes.graph,curve)]
      const style=graphStyles[equation.style===0 ? (modes.style==='THICK'?1:modes.style==='DOT-THICK'?7:modes.style==='DOT-THIN'?6:0) : equation.style]
      const colored=brushes[equation.color]
      const drawing=style==='animate'||style==='path'
      const index=drawing?animated++:0
      const wait=modes.plot==='SEQUENTIAL'?index*800:0
      const progress=Math.min(1,Math.max(0,(Date.now()-started+200-wait)/800))
      const cutoff=drawing&&!this.stillImage?Math.ceil(series.length*progress):series.length
      ctx.strokeStyle=colored
      ctx.fillStyle=colored
      ctx.lineWidth=style==='thick'||style==='dot-thick'?2:1
      const integral=plot?.curve===curve?plot.result?.integral:undefined
      if (style==='shade↑'||style==='shade↓'||integral) {
        const left=integral?D.min(...integral):xi
        const right=integral?D.max(...integral):xa
        const edge=integral?py(new D(0)):style==='shade↑'?frame.top:frame.top+frame.height
        const portion=series.filter((point):point is ProjectedPoint=>!!point&&point.x.gte(left)&&point.x.lte(right))
        if (portion.length>1) {
          ctx.beginPath()
          ctx.moveTo(portion[0].px,edge)
          for (const point of portion) ctx.lineTo(point.px,point.py)
          ctx.lineTo(portion.at(-1)!.px,edge)
          ctx.closePath()
          ctx.globalAlpha=.24
          ctx.fill()
          ctx.globalAlpha=1
        }
      }
      let prior:ProjectedPoint|undefined
      ctx.beginPath()
      for (const point of series.slice(0,cutoff)) {
        // Undefined means still waiting for a sample. Null is a sampled discontinuity.
        if(point===undefined)continue
        if(point===null) {prior=undefined;continue}
        const x=point.px,y=point.py
        const jumped=prior && format.asymptotes==='On' && prior.y.isNeg()!==point.y.isNeg() && point.y.minus(prior.y).abs().gt(jumpHeight)
        if (style==='dot'||style==='dot-thick'||(modes.graph==='SEQ'&&format.sequence==='Time')) {
          const size=style==='dot-thick'?3:2
          ctx.fillRect(x-size/2,y-size/2,size,size)
        } else if (!prior||jumped) ctx.moveTo(x,y)
        else {
          if (modes.graph==='SEQ'&&format.sequence==='Web') ctx.lineTo(x,prior.py)
          ctx.lineTo(x,y)
        }
        prior=point
      }
      ctx.stroke()
      if (style==='path'&&prior) ctx.fillRect(prior.px-2,prior.py-2,4,4)
    }
    for (const series of statPlots) this.drawStatPlot(series,px,py,brushes[series.plot.color])
    if(density&&stats.shade) this.drawDensity(density.points,stats.shade,px,py,brushes)
    if (plot?.visible) {
      const x=px(new D(plot.x)),y=py(new D(plot.y))
      ctx.strokeStyle=light?'#674414':plotPalette.accent
      ctx.lineWidth=1
      if (plot.anchor) {
        const ax=px(new D(plot.anchor[0])), ay=py(new D(plot.anchor[1]))
        ctx.strokeRect(Math.min(x,ax),Math.min(y,ay),Math.abs(x-ax),Math.abs(y-ay))
      }
      for (const value of plot.bounds) {
        ctx.setLineDash([3,3])
        this.line(px(new D(value)),frame.top,px(new D(value)),frame.top+frame.height)
        ctx.setLineDash([])
      }
      this.line(x-5,y,x+5,y)
      this.line(x,y-5,x,y+5)
    }
    ctx.restore()
    ctx.strokeStyle=colors[format.border]
    ctx.lineWidth=1
    ctx.strokeRect(frame.left,frame.top,frame.width,frame.height)

    if (split) this.table(graph,modes,memory,stats,matrices,{left:167,top:43,width:138,height:177},focus==='table'?'focused':'follows')

    if (!plot) return
    const prompt=graphPrompt(plot,modes.graph)
    if (plot.visible&&plot.curve>=10) {
      const series=statPlots.find(item=>item.index===plot.curve-10)
      if(series) this.label('Plot'+(series.index+1)+' '+series.plot.type,18,42,{size:10,color:this.palette.accent,max:split?142:290})
    } else if (format.expressions==='ExprOn'&&plot.visible&&(points.size||relations.size)) {
      const name=new GraphMath(graph,modes,{...memory,matrices},stats).label(plot.curve)
      const equation=graph.equations[modes.graph][rowForCurve(modes.graph,plot.curve)]
      this.label(name+(relations.has(plot.curve)?'  ':'=')+inputText(equation?.tokens??[]),18,42,
        {size:10,color:this.palette.accent,max:split?142:290})
    }
    const footer=plot.result?plot.result.label+'='+formatAnswer(plot.result.amount,modes):
      prompt+(graph.view.draft?' '+inputText(graph.view.draft):'') || (density?'area='+formatAnswer(density.area,modes):'')
    const coords=plot.visible&&format.coordVisible==='CoordOn'?this.coordinates(plot.x,plot.y,plot.parameter,graph,modes):''
    this.label(footer||coords,15,horizontal?137:225,{size:11,color:this.palette.accent,max:290})
    if (footer&&coords) this.label(coords,15,horizontal?148:237,{size:10,color:this.palette.muted,max:290})
  }

  private drawRelations(relations:ReadonlyMap<number,PlottedRelation>,frame:PlotFrame,graph:GraphState,brushes:readonly string[]):void {
    if (!relations.size) return
    const ctx=this.ctx
    const shape=(parts:Position[][],closed:boolean)=>{
      const path=new Path2D()
      for (const points of parts) {
        for (const [i,{x,y}] of points.entries()) {
          const px=frame.left+x*frame.width,py=frame.top+y*frame.height
          if (i===0) path.moveTo(px,py)
          else path.lineTo(px,py)
        }
        if (closed) path.closePath()
      }
      return path
    }
    const shades:Path2D[]=[]
    for (const [curve,{mesh}] of relations) {
      if (!mesh.shading.length) continue
      const area=shape(mesh.shading,true)
      ctx.fillStyle=brushes[graph.equations.FUNC[curve].color]
      ctx.globalAlpha=.25
      ctx.fill(area)
      shades.push(area)
    }
    ctx.globalAlpha=1
    for (let i=0;i<shades.length;i++) for (let j=i+1;j<shades.length;j++) {
      ctx.save()
      ctx.clip(shades[i])
      ctx.clip(shades[j])
      ctx.fillStyle='#050609'
      ctx.globalAlpha=.7
      ctx.fillRect(frame.left,frame.top,frame.width,frame.height)
      ctx.restore()
    }
    ctx.save()
    ctx.lineWidth=1.5
    ctx.lineCap='butt'
    for (const [curve,{operator,mesh}] of relations) {
      ctx.strokeStyle=brushes[graph.equations.FUNC[curve].color]
      ctx.setLineDash(strictBoundary(operator)?[4,3]:[])
      ctx.stroke(shape(mesh.boundary,false))
    }
    ctx.restore()
  }

  private drawDensity(points:Point[],shade:NonNullable<StatsState['shade']>,px:(x:Decimal)=>number,py:(y:Decimal)=>number,brushes:readonly string[]):void {
    const spec=shadeSpec(shade)
    if(!spec||!points.length)return
    const ctx=this.ctx
    ctx.strokeStyle=brushes[Math.max(0,(spec.color??10)-10)%graphColors.length]
    ctx.fillStyle=ctx.strokeStyle
    ctx.lineWidth=1.4
    const ranges:[[Decimal,Decimal],...[Decimal,Decimal][]]=[[spec.lower,spec.upper]]
    if(shade.second)ranges.push([new D(shade.second[0]),new D(shade.second[1])])
    for(const [lower,upper] of ranges) {
      const selected=points.filter(point=>point.x.gte(lower)&&point.x.lte(upper))
      if(selected.length<2)continue
      const bottom=py(new D(0))
      ctx.beginPath()
      ctx.moveTo(px(selected[0].x),bottom)
      selected.forEach(point=>ctx.lineTo(px(point.x),py(point.y)))
      ctx.lineTo(px(selected.at(-1)!.x),bottom)
      ctx.closePath()
      ctx.globalAlpha=.35
      ctx.fill()
      ctx.globalAlpha=1
    }
    ctx.beginPath()
    points.forEach((point,index)=>index===0?ctx.moveTo(px(point.x),py(point.y)):ctx.lineTo(px(point.x),py(point.y)))
    ctx.stroke()
  }

  private drawStatPlot(series:PlotSeries,px:(x:Decimal)=>number,py:(y:Decimal)=>number,color:string):void {
    const ctx=this.ctx
    ctx.strokeStyle=color
    ctx.fillStyle=ctx.strokeStyle
    ctx.lineWidth=1
    if(series.bars) {
      const base=py(new D(0))
      for(const bar of series.bars) {
        if(bar.count.isZero())continue
        const left=px(bar.min), y=py(bar.count), width=px(bar.max)-left
        ctx.globalAlpha=.3
        ctx.fillRect(left,y,width,base-y)
        ctx.globalAlpha=1
        ctx.strokeRect(left,y,width,base-y)
      }
    } else if(series.box) {
      const {minimum,q1,median,q3,maximum,outliers}=series.box
      const y=py(series.points[0].y), height=10
      ctx.strokeRect(px(q1),y-height/2,px(q3)-px(q1),height)
      this.line(px(median),y-height/2,px(median),y+height/2)
      this.line(px(minimum),y,px(q1),y)
      this.line(px(q3),y,px(maximum),y)
      for(const x of [minimum,maximum]) this.line(px(x),y-height/3,px(x),y+height/3)
      for(const x of outliers) ctx.strokeRect(px(x)-2,y-2,4,4)
    } else {
      if(series.plot.type==='xyLine') {
        ctx.beginPath()
        series.points.forEach((point,i)=>i===0?ctx.moveTo(px(point.x),py(point.y)):ctx.lineTo(px(point.x),py(point.y)))
        ctx.stroke()
      }
      for(const point of series.points) {
        const x=px(point.x),y=py(point.y)
        if(series.plot.mark==='Square') ctx.strokeRect(x-2,y-2,4,4)
        else if(series.plot.mark==='Cross') {this.line(x-3,y,x+3,y);this.line(x,y-3,x,y+3)}
        else ctx.fillRect(x-1,y-1,3,3)
      }
    }
  }

  private line(x1:number,y1:number,x2:number,y2:number): void {
    const ctx=this.ctx
    // Align axis and grid strokes with the high-DPI backing pixels.
    const half = .5 / ctx.getTransform().a
    if (x1 === x2) x1 = x2 = Math.floor(x1) + half
    if (y1 === y2) y1 = y2 = Math.floor(y1) + half
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()
  }

  private coordinates(x:string,y:string,p:string,graph:GraphState,modes:Modes): string {
    const pretty=(value:string)=>formatAnswer(value,modes)
    if (graph.format.coordinates==='PolarGC') {
      return 'r='+pretty(D.hypot(x,y).toString())+'  θ='+pretty(angle(D.atan2(y,x),modes).toString())
    }
    const parameter=modes.graph==='FUNC'?'':parameterName[modes.graph]+'='+pretty(p)+'  '
    return parameter+'X='+pretty(x)+'  Y='+pretty(y)
  }
}

function clip(x:number):number {return Number.isFinite(x)?Math.max(-50,Math.min(51,x)):0}

function ticks(min:Decimal,max:Decimal,step:Decimal): Decimal[] {
  if (step.lte(0)) return []
  const first=min.div(step).ceil().times(step)
  const count=max.minus(first).div(step).floor().plus(1)
  if (count.lt(1)) return []
  const skip=D.max(1,count.div(96).ceil())
  const size=count.div(skip).ceil().toNumber()
  if (!Number.isSafeInteger(size)) return []
  return Array.from({length:size},(_,index)=>first.plus(step.times(skip).times(index)))
}
