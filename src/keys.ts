export interface Key {
  id: string
  label: string
  second?: string
  alpha?: string
  group?: 'number' | 'operator' | 'second' | 'alpha' | 'arrow' | 'enter'
}

const key = (id: string, label: string, second?: string, alpha?: string, group?: Key['group']): Key =>
  ({ id, label, second, alpha, group })

export const keyRows: readonly Key[][] = [
  [
    key('y-equations', 'Y=', 'STAT PLOT', 'F1'),
    key('window', 'WINDOW', 'TBLSET', 'F2'),
    key('zoom', 'ZOOM', 'FORMAT', 'F3'),
    key('trace', 'TRACE', 'CALC', 'F4'),
    key('graph', 'GRAPH', 'TABLE', 'F5'),
  ],
  [key('second', '2nd', undefined, undefined, 'second'), key('mode', 'MODE', 'QUIT'), key('delete', 'DEL', 'INS')],
  [key('alpha', 'ALPHA', 'A-LOCK', undefined, 'alpha'), key('variable', 'X,T,θ,n', 'LINK'), key('stat', 'STAT', 'LIST')],
  [key('math', 'MATH', 'TEST', 'A'), key('apps', 'APPS', 'ANGLE', 'B'), key('program', 'PRGM', 'DRAW', 'C'), key('vars', 'VARS', 'DISTR'), key('clear', 'CLEAR')],
  [key('inverse', 'x⁻¹', 'MATRIX', 'D'), key('sin', 'SIN', 'SIN⁻¹', 'E'), key('cos', 'COS', 'COS⁻¹', 'F'), key('tan', 'TAN', 'TAN⁻¹', 'G'), key('power', '^', 'π', 'H', 'operator')],
  [key('square', 'x²', '√', 'I'), key('comma', ',', 'EE', 'J'), key('open', '(', '{', 'K'), key('close', ')', '}', 'L'), key('divide', '÷', 'e', 'M', 'operator')],
  [key('log', 'LOG', '10^x', 'N'), key('7', '7', 'u', 'O', 'number'), key('8', '8', 'v', 'P', 'number'), key('9', '9', 'w', 'Q', 'number'), key('multiply', '×', '[', 'R', 'operator')],
  [key('ln', 'LN', 'e^x', 'S'), key('4', '4', 'L4', 'T', 'number'), key('5', '5', 'L5', 'U', 'number'), key('6', '6', 'L6', 'V', 'number'), key('subtract', '−', ']', 'W', 'operator')],
  [key('store', 'STO→', 'RCL', 'X'), key('1', '1', 'L1', 'Y', 'number'), key('2', '2', 'L2', 'Z', 'number'), key('3', '3', 'L3', 'θ', 'number'), key('add', '+', 'MEM', '"', 'operator')],
  [key('on', 'ON', 'OFF'), key('0', '0', 'CATALOG', 'space', 'number'), key('decimal', '.', 'i', ':', 'number'), key('negate', '(−)', 'ANS', '?', 'number'), key('enter', 'ENTER', 'ENTRY', 'SOLVE', 'enter')],
]

export const arrows: readonly Key[] = [
  key('up', '↑', undefined, undefined, 'arrow'),
  key('left', '←', undefined, undefined, 'arrow'),
  key('right', '→', undefined, undefined, 'arrow'),
  key('down', '↓', undefined, undefined, 'arrow'),
]

export const keys = new Map([...keyRows.flat(), ...arrows].map(item => [item.id, item]))
