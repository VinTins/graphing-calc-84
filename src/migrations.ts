import { blankEquations, initialGraph, initialSurface } from './graph-state'
import { record, type RecordValue } from './state-values'
export { record } from './state-values'

import { initialModes } from './modes'
import { initialStats } from './stats-state'
import { initialMatrices } from './matrix-state'
import { initialSolver } from './solver-state'
import { initialDrawing,initialPrograms } from './program-state'
import { isTemplate } from './templates'
import { initialFinance } from './finance'
import { initialCas } from './cas-state'
import { migrateCasCatalogSelection } from './catalog'
import { casTabs } from './cas-commands'
import { initialEngineering } from './engineering-state'
import { initialPython } from './python-state'
import { initialFormula, initialSessions } from './m16-state'

export const SCHEMA_VERSION = 20

export interface SavedState {
  schemaVersion: number
  slices: RecordValue
}

const migrations: Record<number, (previous: RecordValue) => RecordValue> = {
  0(previous) {
    const { schemaVersion: _version, ...slices } = previous
    return { schemaVersion: 1, slices }
  },
  1(previous) {
    return { schemaVersion: 2, slices: { ...record(previous.slices), modes: initialModes() } }
  },
  2(previous) {
    const slices = record(previous.slices)
    const modes = record(slices.modes)
    if (modes.entry !== 'CLASSIC' && modes.entry !== 'MATHPRINT') throw new Error('Invalid saved entry mode.')
    // Schema 2 could carry Classic from M1. MathPrint templates prove the user switched back.
    const entryExplicit = modes.entry === 'CLASSIC' && hasMathPrintHistory(record(slices.home))
    const entry = entryExplicit ? 'CLASSIC' : 'MATHPRINT'
    return { schemaVersion: 3, slices: { ...slices, modes: { ...modes, entry, entryExplicit } } }
  },
  3(previous) {
    const slices = record(previous.slices)
    const screen = record(slices.screen)
    // The new row precedes the existing clock and language rows.
    const nextScreen = screen.kind === 'mode' && typeof screen.row === 'number' && screen.row >= 13
      ? { ...screen, row: screen.row + 1 } : screen
    return { schemaVersion: 4, slices: {
      ...slices,
      home: { ...record(slices.home), hiddenBefore: 0 },
      modes: { ...record(slices.modes), keepHistory: 'ON' },
      screen: nextScreen,
    } }
  },
  4(previous) {
    return { schemaVersion: 5, slices: { ...record(previous.slices), graph: initialGraph() } }
  },
  5(previous) {
    return {schemaVersion:6,slices:{...record(previous.slices),stats:initialStats()}}
  },
  6(previous) {
    const slices=record(previous.slices)
    const stats=record(slices.stats)
    const view=record(stats.view)
    const fields=view.fields
    // Preserve an unfinished M4 chi-square test with list data when the matrix fields are added.
    const nextView=view.panel==='form'&&view.command==='χ²-Test'&&Array.isArray(fields)&&fields.length===4
      ?{...view,fields:[fields[0],['[B]'],...fields.slice(1)]}:view
    return {schemaVersion:7,slices:{...slices,stats:{...stats,view:nextView},matrix:initialMatrices(),solver:initialSolver()}}
  },
  7(previous) {
    return {schemaVersion:8,slices:{...record(previous.slices),program:initialPrograms()}}
  },
  8(previous) {
    const slices=record(previous.slices)
    return {schemaVersion:9,slices:{...slices,graph:{sequenceOffset:0,...record(slices.graph)},
      program:{...initialDrawing(),finance:initialFinance(),archived:[],...record(slices.program)}}}
  },
  9(previous) {
    const slices=record(previous.slices),screen=record(slices.screen)
    const next=screen.kind==='mode'&&typeof screen.row==='number'&&screen.row>=14?{...screen,row:screen.row+2}:screen
    return {schemaVersion:10,slices:{...slices,modes:{...record(slices.modes),cas:'OFF',exactApprox:'AUTO'},cas:initialCas(),screen:next}}
  },
  10(previous) {
    const slices=record(previous.slices),screen=record(slices.screen)
    const next=screen.kind==='mode'&&typeof screen.row==='number'&&screen.row>=16?{...screen,row:screen.row+1}:screen
    return {schemaVersion:11,slices:{...slices,modes:{...record(slices.modes),showIntegrationConstant:'ON'},screen:next}}
  },
  11(previous) {
    const slices=record(previous.slices),screen=record(slices.screen)
    let next=screen
    if (screen.kind==='mode'&&typeof screen.row==='number'&&screen.row>=17) next={...screen,row:screen.row+1}
    if (screen.kind==='catalog'&&screen.cas===true&&typeof screen.selected==='number')
      next={...screen,selected:migrateCasCatalogSelection(screen.selected)}
    if (screen.kind==='menu'&&screen.group==='cas'&&screen.tab===2)
      next={...screen,tab:Object.keys(casTabs).indexOf('OTHER')}
    return {schemaVersion:12,slices:{...slices,modes:{...record(slices.modes),wordSize:'32-bit'},screen:next}}
  },
  12(previous) {
    const slices=record(previous.slices),program=record(slices.program)
    const upgradeGraph=(value:unknown) => {
      const graph=record(value)
      return {...graph,equations:{...record(graph.equations),'3D':blankEquations('3D')},surface:initialSurface()}
    }
    const graphDatabases=Object.fromEntries(Object.entries(record(program.graphDatabases)).map(([name,value])=>{
      const database=record(value)
      return [name,{...database,graph:upgradeGraph(database.graph)}]
    }))
    return {schemaVersion:13,slices:{...slices,graph:upgradeGraph(slices.graph),program:{...program,graphDatabases}}}
  },
  13(previous) {
    const slices = record(previous.slices)
    const screen = record(slices.screen)
    const next = screen.kind === 'mode' && typeof screen.row === 'number' && screen.row >= 18
      ? { ...screen, row: screen.row + 1 } : screen
    return { schemaVersion: 14, slices: {
      ...slices, modes: { ...record(slices.modes), screenTheme: 'MODERN' }, screen: next,
    } }
  },
  14(previous) {
    const slices = record(previous.slices)
    const screen = record(slices.screen)
    // Existing clock and language rows move down when the new option is inserted.
    const next = screen.kind === 'mode' && typeof screen.row === 'number' && screen.row >= 19
      ? { ...screen, row: screen.row + 1 } : screen
    return { schemaVersion: 15, slices: {
      ...slices, modes: { ...record(slices.modes), longPressSecond: 'ON' }, screen: next,
    } }
  },
  15(previous) {
    const slices=record(previous.slices),program=record(slices.program)
    const upgrade=(value:unknown)=>({...record(value),sliders:{},selectedSlider:null})
    const graphDatabases=Object.fromEntries(Object.entries(record(program.graphDatabases)).map(([name,value])=>{
      const database=record(value)
      return [name,{...database,graph:upgrade(database.graph)}]
    }))
    return {schemaVersion:16,slices:{...slices,graph:upgrade(slices.graph),program:{...program,graphDatabases}}}
  },
  16(previous) {
    return {schemaVersion:17,slices:{...record(previous.slices),engineering:initialEngineering()}}
  },
  17(previous) {
    return {schemaVersion:18,slices:{...record(previous.slices),python:initialPython()}}
  },
  18(previous) {
    return {schemaVersion:19,slices:{...record(previous.slices),formula:initialFormula(),sessions:initialSessions()}}
  },
  19(previous) {
    // Modern Light is appended, so both existing theme values and MODE column indices still apply.
    return { schemaVersion: 20, slices: record(previous.slices) }
  },
}

function hasMathPrintHistory(home: RecordValue): boolean {
  const usesTemplates = (tokens: unknown): boolean => Array.isArray(tokens) &&
    tokens.some(token => typeof token === 'string' && isTemplate(token))
  return usesTemplates(home.input) || (Array.isArray(home.entries) && home.entries.some(usesTemplates)) ||
    (Array.isArray(home.transcript) && home.transcript.some(line => usesTemplates(record(line).tokens)))
}

export function migrateSavedState(value: unknown): SavedState {
  let current = record(value)
  while (current.schemaVersion !== SCHEMA_VERSION) {
    const version = current.schemaVersion
    const migrate = typeof version === 'number' && Number.isInteger(version) && version < SCHEMA_VERSION
      ? migrations[version]
      : undefined
    if (!migrate) throw new Error('This save uses an unsupported version.')
    current = migrate(current)
    if (current.schemaVersion !== Number(version) + 1) {
      throw new Error('The save could not be migrated.')
    }
  }
  return { schemaVersion: SCHEMA_VERSION, slices: record(current.slices) }
}
