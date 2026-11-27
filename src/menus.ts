import type { Template } from './templates'

export interface MenuItem {
  label: string
  token?: string
  template?: Template
}
interface Tab { title: string; items: readonly MenuItem[] }

const token = (value: string, label = value): MenuItem => ({ label, token: value })
const template = (label: string, kind: Template, classic: string): MenuItem =>
  ({ label, template: kind, token: classic })
const names = (...tokens: string[]): MenuItem[] => tokens.map(value => token(value))

const fraction = template('n/d', 'mp:frac', 'fractionBar')
const mixed = template('Un/d', 'mp:mixed', 'mixedBar')
const toggle = token('►F◄D')
const mixedToggle = token('n/d◄►Un/d')
const abs = template('abs(', 'mp:abs', 'abs(')
const nth = template('ˣ√', 'mp:root', 'nthRoot')
const derive = template('nDeriv(', 'mp:deriv', 'nDeriv(')
const integrate = template('fnInt(', 'mp:int', 'fnInt(')
const sum = template('Σ(', 'mp:sum', 'Σ(')
const log = template('logBASE(', 'mp:log', 'logBASE(')

const fracTab = { title: 'FRAC', items: [fraction, mixed, toggle, mixedToggle] }
const references = (prefix: string, indexes: (number | string)[], end = '') =>
  indexes.map(index => token(prefix + index + end))

export const menus = {
  math: [
    {
      title: 'MATH',
      items: [
        ...names('►Frac', '►Dec', '³', '∛('), nth, ...names('fMin(', 'fMax('),
        derive, integrate, sum, log, token('piecewise('), { label: 'Numeric Solver…' },
      ],
    },
    {
      title: 'NUM',
      items: [
        abs, ...names('round(', 'iPart(', 'fPart(', 'int(', 'min(', 'max(', 'lcm(', 'gcd(', 'remainder('),
        mixedToggle, toggle, mixed, fraction,
      ],
    },
    { title: 'CMPLX', items: names('conj(', 'real(', 'imag(', 'angle(', 'abs(', '►Rect', '►Polar') },
    { title: 'PROB', items: names('rand', 'nPr', 'nCr', '!', 'randInt(', 'randNorm(', 'randBin(', 'randIntNoRep(') },
    fracTab,
  ],
  test: [
    { title: 'TEST', items: names('=', '≠', '>', '≥', '<', '≤') },
    { title: 'LOGIC', items: names('and', 'or', 'xor', 'not(') },
  ],
  angle: [{ title: 'ANGLE', items: [
    ...names('°', '′'), token('rad', 'ʳ'), ...names('►DMS', 'R►Pr(', 'R►Pθ(', 'P►Rx(', 'P►Ry('),
  ] }],
  frac: [fracTab],
  func: [{ title: 'FUNC', items: [
    abs, derive, integrate, sum, template('√(', 'mp:sqrt', '√('), nth, log, ...names('nPr', 'nCr', '!'),
  ] }],
  mtrx: [{ title: 'MTRX', items: references('[', 'ABCDEFGHIJ'.split(''), ']') }],
  yvar: [{ title: 'YVAR', items: references('Y', [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) }],
} satisfies Record<string, readonly Tab[]>

export type MenuGroup = keyof typeof menus

export const menuIndex = (key: string): number => {
  if (/^[1-9]$/u.test(key)) return Number(key) - 1
  if (key === '0') return 9
  if (/^[A-Z]$/u.test(key)) return key.charCodeAt(0) - 55
  return -1
}

export const menuLabel = (index: number): string =>
  index < 9 ? String(index + 1) : index === 9 ? '0' : String.fromCharCode(index + 55)
