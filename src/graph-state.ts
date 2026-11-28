import type { Modes } from './modes'
import { D, isSavedNumber, pi } from './numbers'
import type { Slice } from './state-store'
import { record } from './state-values'
import { validStructures } from './templates'
import { isToken, isVariable } from './tokens'
import { validSliderRange, type SliderRange } from './graph-coefficients'

export type GraphMode = Modes['graph']
export const graphModes = ['FUNC', 'PAR', 'POL', 'SEQ', '3D'] as const
export const equationLabels: Readonly<Record<GraphMode, readonly string[]>> = {
  FUNC: Array.from('1234567890', i => 'Y' + i),
  PAR: Array.from({ length: 6 }, (_, i) => ['X' + (i + 1) + 'T', 'Y' + (i + 1) + 'T']).flat(),
  POL: Array.from({ length: 6 }, (_, i) => 'r' + (i + 1)),
  SEQ: ['u(n)', 'u(nMin)', 'v(n)', 'v(nMin)', 'w(n)', 'w(nMin)'],
  '3D': Array.from('123456789', i => 'z' + i),
}
export const graphColors = ['#72b9ff', '#ff828a', '#60dfad', '#e7be63', '#dda0fc', '#f59a68', '#ecf0f0'] as const
export const graphStyles = ['thin', 'thick', 'shade↑', 'shade↓', 'path', 'animate', 'dot', 'dot-thick'] as const

export interface Equation {
  tokens: string[]
  enabled: boolean
  style: number
  color: number
}
export type WindowValues = Record<string, string>

const axesFields = ['Xmin', 'Xmax', 'Xscl', 'Ymin', 'Ymax', 'Yscl']
export const windowFields: Readonly<Record<GraphMode, readonly string[]>> = {
  FUNC: [...axesFields, 'Xres'],
  PAR: ['Tmin', 'Tmax', 'Tstep', ...axesFields],
  POL: ['θmin', 'θmax', 'θstep', ...axesFields],
  SEQ: ['nMin', 'nMax', 'PlotStart', 'PlotStep', ...axesFields],
  '3D': ['Xmin','Xmax','Ymin','Ymax','Zmin','Zmax','Grid'],
}
export const maxSurfaceGrid = 64
export const surfaceZoomItems = ['Zoom In','Zoom Out','Reset View','ZStandard','ZoomFit'] as const
export const tableFields = ['TblStart', 'ΔTbl', 'Indpnt', 'Depend'] as const
export const zoomItems = ['ZBox','Zoom In','Zoom Out','ZDecimal','ZSquare','ZStandard','ZTrig','ZInteger','ZoomStat','ZoomFit'] as const
export const memoryZoomItems = ['ZPrevious','ZoomSto','ZoomRcl','SetFactors'] as const

export const formatFields = [
  { key:'coordinates', label:'Coordinates', values:['RectGC','PolarGC'] },
  { key:'coordVisible', label:'Show coordinates', values:['CoordOn','CoordOff'] },
  { key:'grid', label:'Grid', values:['GridOff','GridDot','GridLine'] },
  { key:'gridColor', label:'Grid color', values:['Gray','Blue','Green','White'] },
  { key:'axes', label:'Axes', values:['Light','Blue','Green','AxesOff'] },
  { key:'labels', label:'Axis labels', values:['LabelOff','LabelOn'] },
  { key:'expressions', label:'Expression', values:['ExprOn','ExprOff'] },
  { key:'border', label:'Border color', values:['Gray','Blue','Green','White'] },
  { key:'background', label:'Background', values:['Off','Dark','Light'] },
  { key:'asymptotes', label:'Detect asymptotes', values:['On','Off'] },
  { key:'sequence', label:'Sequence axes', values:['Time','Web','uv','vw','uw'] },
] as const
type FormatRow = typeof formatFields[number]
export type GraphFormat = { [Row in FormatRow as Row['key']]: Row['values'][number] }

export const calcActions = ['value','zero','minimum','maximum','intersect','dy/dx','∫f(x)dx','dx/dt','dy/dt','dr/dθ'] as const
export type CalcAction = typeof calcActions[number]
export const calcForMode: Readonly<Record<GraphMode, readonly CalcAction[]>> = {
  FUNC: ['value','zero','minimum','maximum','intersect','dy/dx','∫f(x)dx'],
  PAR: ['value','dy/dx','dy/dt','dx/dt'],
  POL: ['value','dy/dx','dr/dθ'],
  SEQ: ['value'],
  '3D': [],
}

export const panels = ['equations','window','zoom','format','tableSetup','table','plot','calc','factors','styles','tools'] as const
export type GraphPanel = typeof panels[number]
export interface GraphView {
  panel: GraphPanel
  row: number
  column: number
  cursor: number
  draft: string[] | null
}

const plotIntent = ['free','trace','box','in','out','integer','calculate','result'] as const
export type PlotIntent = typeof plotIntent[number]
export interface PlotState {
  intent: PlotIntent
  curve: number
  parameter: string
  x: string
  y: string
  visible: boolean
  anchor?: [string, string]
  operation?: CalcAction
  bounds: string[]
  curves: number[]
  result?: { label: string; amount: string; integral?: [string, string] }
}

export interface TableState {
  start: string
  step: string
  independent: 'Auto' | 'Ask'
  dependent: 'Auto' | 'Ask'
  manual: string[]
  revealed: string[]
}

export interface GraphState {
  equations: Record<GraphMode, Equation[]>
  windows: Partial<Record<GraphMode, WindowValues>>
  previous: Partial<Record<GraphMode, WindowValues>>
  zoomMemory: Partial<Record<GraphMode, WindowValues>>
  factors: [string, string]
  format: GraphFormat
  table: TableState
  sequenceOffset: number
  view: GraphView
  plot: PlotState | null
  surface: SurfaceView
  sliders: Record<string, SliderRange>
  selectedSlider: string|null
}

export interface SurfaceTrace { curve:number; ix:number; iy:number; x:string; y:string; z:string|null }
export interface SurfaceView { yaw:number; pitch:number; zoom:number; wireframe:boolean; trace:SurfaceTrace|null }
export const initialSurface = (): SurfaceView => ({yaw:20,pitch:20,zoom:1,wireframe:false,trace:null})

export function graphView(panel: GraphPanel, overrides: Partial<GraphView> = {}): GraphView {
  return { panel, row:0, column:0, cursor:0, draft:null, ...overrides }
}

export function standardWindow(mode: GraphMode, angle: Modes['angle']): WindowValues {
  const window: WindowValues = { Xmin:'-10', Xmax:'10', Xscl:'1', Ymin:'-10', Ymax:'10', Yscl:'1' }
  if (mode === 'FUNC') window.Xres = '1'
  if (mode === 'PAR' || mode === 'POL') {
    const p = mode === 'PAR' ? 'T' : 'θ'
    const turn = angle === 'DEGREE' ? new D(360) : pi.times(2)
    window[p + 'min'] = '0'
    window[p + 'max'] = turn.toString()
    window[p + 'step'] = turn.div(48).toString()
  }
  if (mode === 'SEQ') Object.assign(window, { nMin:'1', nMax:'10', PlotStart:'1', PlotStep:'1' })
  if (mode === '3D') Object.assign(window, { Zmin:'-10', Zmax:'10', Grid:'20', Xres:'1' })
  return window
}

export function activeWindow(graph: GraphState, modes: Modes): WindowValues {
  if (modes.graph === '3D') return {...standardWindow('3D',modes.angle),...graph.windows['3D']}
  return graph.windows[modes.graph] ?? standardWindow(modes.graph, modes.angle)
}

export function blankEquations(mode:GraphMode):Equation[] {
  return equationLabels[mode].map((_,row)=>({tokens:[],enabled:true,style:0,color:curveForRow(mode,row)%graphColors.length}))
}

export const initialGraph = (): GraphState => ({
  equations: Object.fromEntries(graphModes.map(mode => [mode, blankEquations(mode)])) as Record<GraphMode, Equation[]>,
  windows: {}, previous: {}, zoomMemory:{}, factors:['4','4'],
  format: {
    coordinates:'RectGC', coordVisible:'CoordOn', grid:'GridOff', gridColor:'Gray', axes:'Light',
    labels:'LabelOff', expressions:'ExprOn', border:'Gray', background:'Off', asymptotes:'On', sequence:'Time',
  },
  table: { start:'0', step:'1', independent:'Auto', dependent:'Auto', manual:[], revealed:[] },
  view: graphView('equations'), plot:null, sequenceOffset:0, surface:initialSurface(),
  sliders:{}, selectedSlider:null,
})

export const grouped = (mode: GraphMode): boolean => mode === 'PAR' || mode === 'SEQ'
export const curveForRow = (mode: GraphMode, row: number): number => grouped(mode) ? Math.floor(row / 2) : row
export const rowForCurve = (mode: GraphMode, curve: number): number => grouped(mode) ? curve * 2 : curve
export const curveName = (mode: GraphMode, curve: number): string =>
  mode === 'PAR' ? 'X/Y' + (curve + 1) + 'T' : equationLabels[mode][rowForCurve(mode,curve)] ?? ''
export const parameterName: Readonly<Record<GraphMode,string>> = { FUNC:'X',PAR:'T',POL:'θ',SEQ:'n','3D':'X' }

export function enabledCurves(graph: GraphState, mode: GraphMode): number[] {
  const equations = graph.equations[mode]
  return equations.flatMap((equation, row) => {
    const curve = curveForRow(mode, row)
    if (!equation.enabled || !equation.tokens.length || row !== rowForCurve(mode,curve)) return []
    if (mode === 'PAR' && !equations[row + 1].tokens.length) return []
    return [curve]
  })
}

function savedReal(value: unknown): string {
  if (!isSavedNumber(value) || value.includes(';') || value.startsWith('[')) throw new Error('Invalid saved graph number.')
  return value
}

function savedIndex(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error('Invalid saved graph index.')
  }
  return value
}

function savedArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid saved graph array.')
  return value
}

function savedTokens(value: unknown): string[] {
  const tokens = savedArray(value)
  if (!tokens.every(isToken) || !validStructures(tokens)) throw new Error('Invalid saved graph expression.')
  return [...tokens]
}

function choice<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new Error('Invalid saved graph setting.')
  }
  return value as T
}

function windowMap(value: unknown): GraphState['windows'] {
  return Object.fromEntries(Object.entries(record(value)).map(([name, saved]) => {
    const mode = choice(name, graphModes)
    const values = record(saved)
    const window=Object.fromEntries(windowFields[mode].map(key => [key, savedReal(values[key])]))
    if (mode==='3D' && (!new D(window.Grid).isInteger()||new D(window.Grid).lt(1)||new D(window.Grid).gt(maxSurfaceGrid)))
      throw new Error('Invalid saved surface grid.')
    return [mode,window]
  }))
}

function readSurface(value:unknown):SurfaceView {
  const data=record(value)
  const finite=(value:unknown,min:number,max:number) => {
    if (typeof value!=='number'||!Number.isFinite(value)||value<min||value>max) throw new Error('Invalid saved surface camera.')
    return value
  }
  if (typeof data.wireframe!=='boolean') throw new Error('Invalid saved surface style.')
  const point=data.trace===null?null:record(data.trace)
  return {yaw:finite(data.yaw,0,360),pitch:finite(data.pitch,-89,89),zoom:finite(data.zoom,.25,8),wireframe:data.wireframe,
    trace:point&&{curve:savedIndex(point.curve,0,8),ix:savedIndex(point.ix,0,maxSurfaceGrid),iy:savedIndex(point.iy,0,maxSurfaceGrid),
      x:savedReal(point.x),y:savedReal(point.y),z:point.z===null?null:savedReal(point.z)}}
}

function pair(value: unknown): [string,string] {
  const entries = savedArray(value).map(savedReal)
  if (entries.length !== 2) throw new Error('Invalid saved graph bounds.')
  return [entries[0],entries[1]]
}

function readPlot(value: unknown): PlotState | null {
  if (value === null) return null
  const data = record(value)
  if (typeof data.visible !== 'boolean') throw new Error('Invalid saved cursor.')
  const saved: PlotState = {
    intent: choice(data.intent, plotIntent), curve:savedIndex(data.curve,0,12),
    parameter:savedReal(data.parameter), x:savedReal(data.x), y:savedReal(data.y), visible:data.visible,
    bounds:savedArray(data.bounds).map(savedReal), curves:savedArray(data.curves).map(i => savedIndex(i,0,9)),
  }
  if (saved.bounds.length > 2 || saved.curves.length > 2) throw new Error('Invalid saved graph calculation.')
  if (data.anchor !== undefined) saved.anchor = pair(data.anchor)
  if (data.operation !== undefined) saved.operation = choice(data.operation, calcActions)
  if (data.result !== undefined) {
    const result = record(data.result)
    if (typeof result.label !== 'string') throw new Error('Invalid saved graph result.')
    saved.result = { label:result.label, amount:savedReal(result.amount) }
    if (result.integral !== undefined) saved.result.integral = pair(result.integral)
  }
  return saved
}

function readView(value: unknown): GraphView {
  const view = record(value)
  const panel = choice(view.panel, panels)
  const draft = view.draft === null ? null : savedTokens(view.draft)
  const rows: Record<GraphPanel, number> = {
    equations:11, window:9, zoom:9, format:formatFields.length-1, tableSetup:3,
    table:999999, plot:0, calc:6, factors:1, styles:11, tools:3,
  }
  const row = savedIndex(view.row, panel==='table'?-999999:0, rows[panel])
  const columns: Record<GraphPanel, number> = {
    equations:2, window:0, zoom:1, format:panel==='format'?formatFields[row].values.length-1:0,
    tableSetup:row>=2?1:0, table:12, plot:0, calc:0, factors:0, styles:1, tools:0,
  }
  const column = savedIndex(view.column, 0, columns[panel])
  if (panel==='zoom' && column===1 && row>=memoryZoomItems.length) throw new Error('Invalid saved zoom menu.')
  return {panel,row,column,draft,cursor:savedIndex(view.cursor,0,draft?.length??1000000)}
}

export const graphSlice: Slice<GraphState> = {
  initial: initialGraph,
  read(value) {
    const data = record(value)
    const equations = record(data.equations)
    const savedEquations = Object.fromEntries(graphModes.map(mode => {
      const items = savedArray(equations[mode])
      if (items.length !== equationLabels[mode].length) throw new Error('Invalid saved equation count.')
      return [mode, items.map(item => {
        const equation = record(item)
        if (typeof equation.enabled !== 'boolean') throw new Error('Invalid equation selection.')
        return { tokens:savedTokens(equation.tokens), enabled:equation.enabled,
          style:savedIndex(equation.style,0,graphStyles.length - 1), color:savedIndex(equation.color,0,graphColors.length-1) }
      })]
    })) as GraphState['equations']
    const format = record(data.format)
    const table = record(data.table)
    const revealed = savedArray(table.revealed)
    if (!revealed.every(item => typeof item === 'string')) throw new Error('Invalid saved table cells.')
    const sliders=Object.fromEntries(Object.entries(record(data.sliders)).map(([name,value])=>{
      const saved=record(value)
      const range={min:savedReal(saved.min),max:savedReal(saved.max),step:savedReal(saved.step)}
      if (!isVariable(name)||name==='X'||!validSliderRange(range)) throw new Error('Invalid saved slider range.')
      return [name,range]
    }))
    const selectedSlider=data.selectedSlider
    if (selectedSlider!==null&&(!isVariable(typeof selectedSlider==='string'?selectedSlider:undefined)||selectedSlider==='X'))
      throw new Error('Invalid saved slider selection.')
    return {
      equations:savedEquations, windows:windowMap(data.windows), previous:windowMap(data.previous),
      zoomMemory:windowMap(data.zoomMemory), factors:pair(data.factors),
      format:Object.fromEntries(formatFields.map(field => [field.key, choice(format[field.key], field.values)])) as GraphFormat,
      table:{start:savedReal(table.start),step:savedReal(table.step),independent:choice(table.independent,['Auto','Ask']),
        dependent:choice(table.dependent,['Auto','Ask']), manual:savedArray(table.manual).map(savedReal), revealed:[...revealed]},
      view:readView(data.view), plot:readPlot(data.plot),sequenceOffset:savedIndex(data.sequenceOffset,0,2),surface:readSurface(data.surface),
      sliders,selectedSlider:typeof selectedSlider==='string'?selectedSlider:null,
    }
  },
}
