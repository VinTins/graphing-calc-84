import { unitMenu } from './cas-units'
import { physicalConstants } from './cas-constants'

const coreTabs = {
  ALGEBRA: ['solve', 'cSolve', 'factor', 'cFactor', 'expand', 'simplify', 'propFrac', 'comDenom', 'zeros', 'nSolve', 'Solve system'],
  CALC: ['d', '∫', 'limit', 'Σ', 'Π', 'taylor', 'deSolve', 'arcLen', '′', '∞'],
  OTHER: ['exact', '►Approx', 'Define', 'DelVar'],
} as const

export const casTabs = {
  ALGEBRA:coreTabs.ALGEBRA,
  CALC:coreTabs.CALC,
  BASE: ['►Hex','►Bin','►Dec','0h','0b','and','or','xor','not','shift','rotate'],
  ENG: ['►Polar','par','tmpCnv','ΔtmpCnv'],
  UNITS: ['►Unit',...unitMenu],
  CONST: Object.keys(physicalConstants),
  OTHER:coreTabs.OTHER,
} as const

export const schema11CasNames = Object.values(coreTabs).flat() as readonly string[]
export const casNames = Object.values(casTabs).flat() as readonly string[]
export const casToken = (name: string): string => name === '′' ? name : 'cas:' + name
export const casLabel = (name: string): string => name.startsWith('►') || name.startsWith('_') ||
  ['Define','DelVar','Solve system','′','∞','0h','0b','and','or','xor'].includes(name) ? name : name + '('
export const casCallNames: Readonly<Record<string, string>> = {
  solve:'solve', cSolve:'csolve', factor:'factor', cFactor:'cfactor', expand:'expand',
  simplify:'simplify', propFrac:'propfrac', comDenom:'comDenom', zeros:'zeros', nSolve:'fsolve',
  'Solve system':'solve', d:'diff', '∫':'integrate', limit:'limit', 'Σ':'sum', 'Π':'product',
  taylor:'taylor', deSolve:'desolve', arcLen:'arclen', exact:'exact',
  not:'bitnot', shift:'gc_shift', rotate:'gc_rotate', par:'par', tmpCnv:'tmpCnv', 'ΔtmpCnv':'tmpCnv',
}
export const casFunctions: Readonly<Record<string, string>> = {
  sin:'sin', cos:'cos', tan:'tan', asin:'asin', acos:'acos', atan:'atan',
  sinh:'sinh', cosh:'cosh', tanh:'tanh', asinh:'asinh', acosh:'acosh', atanh:'atanh',
  log:'log10', ln:'ln', exp:'exp', abs:'abs', '√':'sqrt', '∛':'cbrt', round:'round',
  min:'min', max:'max', lcm:'lcm', gcd:'gcd', remainder:'irem', int:'floor',
  conj:'conj', real:'re', imag:'im', angle:'arg', sum:'sum', prod:'product', not:'not',
}
