import { graphSlice } from './graph-state'
import { catalogFor,type CatalogOrigin } from './catalog'
import { casSlice,isCasExpression } from './cas-state'
import { clockLabels, type ClockDraft } from './clock'
import { errorNames, type ErrorName } from './errors'
import { engineeringSlice, isEngineeringTool, type EngineeringTool } from './engineering-state'
import { matrixSlice } from './matrix-state'
import { formulaSlice, sessionSlice } from './m16-state'
import { presentationStyles, type Presentation } from './format'
import { menus, type MenuGroup } from './menus'
import { record } from './migrations'
import { initialModes, modeRowCount, modeRows, type Modes } from './modes'
import { isSavedNumber } from './numbers'
import { probabilityFields, type ProbabilityWizard, type SampleFunction } from './probability-wizard'
import { programSlice } from './program-state'
import { isProgramName,stringLimit } from './program-commands'
import { pythonSlice } from './python-state'
import { StateStore, type Slice } from './state-store'
import { statsSlice } from './stats-state'
import { solverSlice } from './solver-state'
import { validStructures } from './templates'
import { isToken, isUnrecognizedInput, isVariable } from './tokens'

export const HISTORY_LIMIT = 50
export const CALCULATION_LIMIT = 100

export interface Calculation {
  tokens: string[]
  result: string
  shown?: string
  stringValue?: string
  casResult?:{box:string[];paste?:string}
}

export interface HomeState {
  input: string[]
  cursor: number
  insert: boolean
  entries: string[][]
  transcript: Calculation[]
  hiddenBefore: number
  recallIndex: number | null
  selection: number | null
}

export interface MemoryState {
  ans: string
  variables: Record<string, string>
  seed?: string
  ansPresentation?: Presentation
}

export type Screen =
  | { kind: 'home' }
  | { kind: 'off' }
  | { kind: 'graph' }
  | { kind: 'stats' }
  | { kind: 'matrix' }
  | { kind: 'solver' }
  | { kind:'program' }
  | { kind:'about' }
  | { kind:'engineering';tool:EngineeringTool }
  | { kind:'python' }
  | { kind:'formulas' }
  | { kind:'sessions' }
  | { kind:'programExport';selected:number }
  | { kind:'programFileError';message:string;offset:number }
  | {kind:'drawPen';x:string;y:string;down:boolean}
  | { kind:'catalog';selected:number;origin:CatalogOrigin;cas?:true;help?:{draft:string[];cursor:number} }
  | { kind: 'mem' | 'reset'; selected: number }
  | { kind: 'error'; code: ErrorName; at: number; selected: number; fromGraph?: boolean; fromStats?: boolean; fromMatrix?: boolean; fromSolver?:boolean; fromProgram?:{name:string;line:number} }
  | { kind: 'menu'; group: MenuGroup; tab: number; selected: number; fromGraph?: boolean; fromStats?:boolean; fromProgram?:boolean }
  | { kind: 'mode'; row: number; column: number }
  | ({ kind: 'clock' } & ClockDraft)
  | { kind: 'pieces'; count: number }
  | ({ kind: 'wizard' } & ProbabilityWizard)

const home: Slice<HomeState> = {
  initial: () => ({
    input: [],
    cursor: 0,
    insert: false,
    entries: [],
    transcript: [],
    hiddenBefore: 0,
    recallIndex: null,
    selection: null,
  }),
  read(value) {
    const data = record(value)
    const input = tokens(data.input, true)
    const entries = array(data.entries).map(entry => tokens(entry, true))
    const transcript = array(data.transcript).map(item => {
      const line = record(item)
      if (line.shown !== undefined && typeof line.shown !== 'string') throw new Error('Invalid display text.')
      if(line.stringValue!==undefined&&(typeof line.stringValue!=='string'||line.stringValue.length>stringLimit))throw new Error('Invalid string answer.')
      const savedCas=line.casResult===undefined?undefined:record(line.casResult)
      let casResult:Calculation['casResult']
      if(savedCas) {
        if(!Array.isArray(savedCas.box)||savedCas.box.length>8192||!savedCas.box.every(token=>typeof token==='string'&&token.length<=8192)||
          !validStructures(savedCas.box)||savedCas.paste!==undefined&&!isCasExpression(savedCas.paste))throw new Error('Invalid saved CAS result.')
        casResult={box:[...savedCas.box],...(typeof savedCas.paste==='string'?{paste:savedCas.paste}:{})}
      }
      return { tokens: tokens(line.tokens), result: savedNumber(line.result),
        ...(typeof line.shown === 'string' ? { shown: line.shown } : {}),
        ...(typeof line.stringValue==='string'?{stringValue:line.stringValue}:{}),
        ...(casResult?{casResult}:{}),
      }
    })
    if (typeof data.insert !== 'boolean') throw new Error('Invalid insert state.')
    return {
      input,
      entries,
      transcript,
      hiddenBefore: index(data.hiddenBefore, transcript.length),
      cursor: index(data.cursor, input.length),
      insert: data.insert,
      recallIndex: data.recallIndex === null ? null : index(data.recallIndex, entries.length - 1),
      selection: data.selection === null ? null : index(data.selection, transcript.length * 2 - 1),
    }
  },
}

const memory: Slice<MemoryState> = {
  initial: () => ({ ans: '0', variables: {} }),
  read(value) {
    const data = record(value)
    const variables = Object.fromEntries(Object.entries(record(data.variables)).map(([name, amount]) => {
      if (!isVariable(name) || typeof amount !== 'string' || amount.startsWith('[')) {
        throw new Error('Invalid saved variable.')
      }
      return [name, savedNumber(amount)]
    }))
    const result: MemoryState = { ans: savedNumber(data.ans), variables }
    if (data.seed !== undefined) {
      if (typeof data.seed !== 'string' || !/^[1-9]\d{0,9}$/u.test(data.seed) || Number(data.seed) >= 2147483647) {
        throw new Error('Invalid saved random seed.')
      }
      result.seed = data.seed
    }
    if (data.ansPresentation !== undefined) {
      if (!presentationStyles.includes(data.ansPresentation as Presentation)) throw new Error('Invalid answer format.')
      result.ansPresentation = data.ansPresentation as Presentation
    }
    return result
  },
}

const modes: Slice<Modes> = {
  initial: initialModes,
  read(value) {
    const data = record(value)
    const parsed = Object.fromEntries(modeRows.map(row => {
      const selected = data[row.key]
      if (!(row.choices as readonly unknown[]).includes(selected)) throw new Error('Invalid mode: ' + row.key)
      return [row.key, selected]
    })) as Omit<Modes, 'clock' | 'entryExplicit'>
    const entryExplicit = data.entryExplicit
    if (typeof entryExplicit !== 'boolean' || (parsed.entry === 'CLASSIC' && !entryExplicit)) {
      throw new Error('Invalid entry mode choice.')
    }
    const clock = record(data.clock)
    if (typeof clock.shown !== 'boolean' || typeof clock.offset !== 'number' ||
        !Number.isSafeInteger(clock.offset) || Math.abs(clock.offset) > 8e15 ||
        (clock.timeFormat !== '12h' && clock.timeFormat !== '24h') ||
        (clock.dateFormat !== 'MDY' && clock.dateFormat !== 'DMY' && clock.dateFormat !== 'YMD')) {
      throw new Error('Invalid clock settings.')
    }
    return { ...parsed, entryExplicit, clock: { shown: clock.shown, offset: clock.offset, timeFormat: clock.timeFormat, dateFormat: clock.dateFormat } }
  },
}

const screen: Slice<Screen> = {
  initial: () => ({ kind: 'home' }),
  read(value) {
    const data = record(value)
    if (data.kind === 'home' || data.kind === 'off' || data.kind === 'graph' || data.kind === 'stats' || data.kind==='matrix'||data.kind==='solver'||data.kind==='program'||data.kind==='about') return { kind: data.kind }
    if (data.kind==='engineering'&&isEngineeringTool(data.tool)) return {kind:'engineering',tool:data.tool}
    if (data.kind==='python'||data.kind==='formulas'||data.kind==='sessions') return {kind:data.kind}
    if(data.kind==='catalog'&&(data.origin==='home'||data.origin==='graph'||data.origin==='program')) {
      const help=data.help===undefined?undefined:record(data.help),draft=help?tokens(help.draft):undefined
      return {kind:'catalog',selected:index(data.selected,catalogFor(data.cas===true).length-1),origin:data.origin,
        ...(data.cas===true?{cas:true}:{}),
        ...(help&&draft?{help:{draft,cursor:index(help.cursor,draft.length)}}:{})}
    }
    if (data.kind === 'mem' || data.kind === 'reset') {
      return { kind: data.kind, selected: index(data.selected, data.kind === 'mem' ? 6 : 1) }
    }
    if (data.kind === 'error' && errorNames.includes(data.code as ErrorName)) {
      const fromProgram=data.fromProgram===undefined?undefined:record(data.fromProgram)
      if(fromProgram&&!isProgramName(fromProgram.name))throw new Error('Invalid program error location.')
      return {
        kind: 'error', code: data.code as ErrorName,
        at: index(data.at, Number.MAX_SAFE_INTEGER), selected: index(data.selected, 1),
        ...(data.fromGraph === true ? {fromGraph:true} : {}), ...(data.fromStats === true ? {fromStats:true} : {}),
        ...(data.fromMatrix===true?{fromMatrix:true}:{}),
        ...(data.fromSolver===true?{fromSolver:true}:{}),
        ...(fromProgram?{fromProgram:{name:fromProgram.name as string,line:index(fromProgram.line,9999)}}:{}),
      }
    }
    if(data.kind==='programExport')return {kind:'programExport',selected:index(data.selected,65535)}
    if(data.kind==='programFileError'&&typeof data.message==='string'&&data.message.length<=8192)
      return {kind:'programFileError',message:data.message,offset:index(data.offset,8192)}
    if(data.kind==='drawPen'&&typeof data.down==='boolean') {
      const x=savedNumber(data.x),y=savedNumber(data.y)
      if(/[;\[]/u.test(x+y))throw new Error('Invalid saved pen position.')
      return {kind:'drawPen',x,y,down:data.down}
    }
    if (data.kind === 'menu' && typeof data.group === 'string' && Object.hasOwn(menus, data.group)) {
      const group = data.group as MenuGroup
      const tab = index(data.tab, menus[group].length - 1)
      return { kind: 'menu', group, tab, selected: index(data.selected, group==='list'&&tab===0?998:menus[group][tab].items.length - 1),
        ...(data.fromGraph===true?{fromGraph:true}:{}),...(data.fromStats===true?{fromStats:true}:{}),
        ...(data.fromProgram===true?{fromProgram:true}:{}) }
    }
    if (data.kind === 'mode') {
      const row = index(data.row, modeRowCount - 1)
      const choices = modeRows[row]?.choices.length ?? 1
      return { kind: 'mode', row, column: index(data.column, choices - 1) }
    }
    if (data.kind === 'clock' && Array.isArray(data.values) && data.values.length === 8 &&
        data.values.every(value => typeof value === 'string')) {
      return { kind: 'clock', selected: index(data.selected, clockLabels.length - 1),
        values: [...data.values], ...(data.invalid === true ? { invalid: true } : {}),
      }
    }
    if (data.kind === 'pieces') {
      if (typeof data.count !== 'number' || data.count < 1) throw new Error('Invalid piece count.')
      return { kind: 'pieces', count: index(data.count, 5) }
    }
    if (data.kind === 'wizard' && typeof data.name === 'string' && Object.hasOwn(probabilityFields, data.name)) {
      const name = data.name as SampleFunction
      const fields = array(data.fields).map(field => tokens(field))
      if (fields.length !== probabilityFields[name].length) throw new Error('Invalid probability fields.')
      const selected = index(data.selected, fields.length)
      return { kind: 'wizard', name, fields, selected, cursor: index(data.cursor, fields[selected]?.length ?? 0) }
    }
    throw new Error('Invalid saved screen.')
  },
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid saved list.')
  return value
}

function tokens(value: unknown, allowUnrecognized = false): string[] {
  const list = array(value)
  if (!list.every((token): token is string => isToken(token) || (allowUnrecognized && isUnrecognizedInput(token))) ||
      !validStructures(list)) throw new Error('Invalid saved token.')
  return [...list]
}

function savedNumber(value: unknown): string {
  if (!isSavedNumber(value)) throw new Error('Invalid saved number.')
  return value
}

function index(value: unknown, maximum: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > maximum) {
    throw new Error('Invalid saved position.')
  }
  return value
}

const slices = { home, memory, modes, screen, graph: graphSlice, stats: statsSlice, matrix:matrixSlice,solver:solverSlice,
  program:programSlice,cas:casSlice,engineering:engineeringSlice,python:pythonSlice,
  formula:formulaSlice,sessions:sessionSlice(home,memory) }

export type CalculatorStore = StateStore<typeof slices>
export const createCalculatorStore = (): CalculatorStore => new StateStore(slices)
