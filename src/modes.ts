export const modeRows = [
  { key: 'entry', title: 'Entry', choices: ['MATHPRINT', 'CLASSIC'] },
  { key: 'notation', title: 'Notation', choices: ['NORMAL', 'SCI', 'ENG'] },
  { key: 'digits', title: 'Decimals', choices: ['FLOAT', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] },
  { key: 'angle', title: 'Angle', choices: ['RADIAN', 'DEGREE'] },
  { key: 'graph', title: 'Graph', choices: ['FUNC', 'PAR', 'POL', 'SEQ', '3D'] },
  { key: 'style', title: 'Plot style', choices: ['THICK', 'DOT-THICK', 'THIN', 'DOT-THIN'] },
  { key: 'plot', title: 'Draw order', choices: ['SEQUENTIAL', 'SIMUL'] },
  { key: 'complex', title: 'Number type', choices: ['REAL', 'a+bi', 're^(θi)'] },
  { key: 'split', title: 'Display', choices: ['FULL', 'HORIZONTAL', 'GRAPH-TABLE'] },
  { key: 'fraction', title: 'Fraction type', choices: ['n/d', 'Un/d'] },
  { key: 'answer', title: 'Answers', choices: ['AUTO', 'DEC', 'FRAC-APPROX'] },
  { key: 'diagnostics', title: 'Stat diagnostics', choices: ['OFF', 'ON'] },
  { key: 'wizards', title: 'Stat wizards', choices: ['ON', 'OFF'] },
  { key: 'keepHistory', title: 'Keep history after CLEAR', choices: ['ON', 'OFF'] },
  { key: 'cas', title: 'CAS', choices: ['OFF','ON'] },
  { key: 'exactApprox', title: 'Exact/Approx', choices: ['AUTO','EXACT','APPROX'] },
  { key: 'showIntegrationConstant', title: 'Show +C', choices: ['ON','OFF'] },
  { key: 'wordSize', title: 'Word size', choices: ['8-bit','16-bit','32-bit','64-bit'] },
  { key: 'screenTheme', title: 'Screen theme', choices: ['MODERN', 'CLASSIC LCD', 'MODERN LIGHT'] },
  { key: 'longPressSecond', title: 'Long-press for 2nd', choices: ['ON', 'OFF'] },
] as const

type ModeRow = typeof modeRows[number]
export type Modes = { [Row in ModeRow as Row['key']]: Row['choices'][number] } & {
  entryExplicit: boolean
  clock: { shown: boolean; offset: number; timeFormat: '12h' | '24h'; dateFormat: 'MDY' | 'DMY' | 'YMD' }
}

export const initialModes = (entry: Modes['entry'] = 'MATHPRINT'): Modes => ({
  entry, entryExplicit: false, notation: 'NORMAL', digits: 'FLOAT', angle: 'RADIAN',
  graph: 'FUNC', style: 'THICK', plot: 'SEQUENTIAL', complex: 'REAL',
  split: 'FULL', fraction: 'n/d', answer: 'AUTO', diagnostics: 'OFF', wizards: 'ON', keepHistory: 'ON',
  cas:'OFF', exactApprox:'AUTO', showIntegrationConstant:'ON', wordSize:'32-bit', screenTheme:'MODERN', longPressSecond:'ON',
  clock: { shown: false, offset: 0, timeFormat: '12h', dateFormat: 'MDY' },
})

export function selectedModeColumn(row: number, modes: Modes): number {
  const group = modeRows[row]
  return group ? (group.choices as readonly string[]).indexOf(modes[group.key]) : 0
}

export const modeRowCount = modeRows.length + 2
