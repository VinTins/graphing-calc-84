export const casTabs = {
  ALGEBRA: ['solve', 'cSolve', 'factor', 'cFactor', 'expand', 'simplify', 'propFrac', 'comDenom', 'zeros', 'nSolve', 'Solve system'],
  CALC: ['d', '∫', 'limit', 'Σ', 'Π', 'taylor', 'deSolve', 'arcLen', '′', '∞'],
  OTHER: ['exact', '►Approx', 'Define', 'DelVar'],
} as const

export const casNames = Object.values(casTabs).flat() as readonly string[]
export const casToken = (name: string): string => name === '′' ? name : 'cas:' + name
export const casLabel = (name: string): string => ['►Approx', 'Define', 'DelVar', 'Solve system', '′', '∞'].includes(name) ? name : name + '('
export const casCallNames: Readonly<Record<string, string>> = {
  solve:'solve', cSolve:'csolve', factor:'factor', cFactor:'cfactor', expand:'expand',
  simplify:'simplify', propFrac:'propfrac', comDenom:'comDenom', zeros:'zeros', nSolve:'fsolve',
  'Solve system':'solve', d:'diff', '∫':'integrate', limit:'limit', 'Σ':'sum', 'Π':'product',
  taylor:'taylor', deSolve:'desolve', arcLen:'arclen', exact:'exact',
}
export const casFunctions: Readonly<Record<string, string>> = {
  sin:'sin', cos:'cos', tan:'tan', asin:'asin', acos:'acos', atan:'atan',
  sinh:'sinh', cosh:'cosh', tanh:'tanh', asinh:'asinh', acosh:'acosh', atanh:'atanh',
  log:'log10', ln:'ln', exp:'exp', abs:'abs', '√':'sqrt', '∛':'cbrt', round:'round',
  min:'min', max:'max', lcm:'lcm', gcd:'gcd', remainder:'irem', int:'floor',
  conj:'conj', real:'re', imag:'im', angle:'arg', sum:'sum', prod:'product', not:'not',
}
