export const probabilityFields = {
  randInt: ['lower', 'upper', 'n'],
  randNorm: ['μ', 'σ', 'n'],
  randBin: ['trials', 'p', 'n'],
  randIntNoRep: ['lower', 'upper', 'n'],
} as const

export type SampleFunction = keyof typeof probabilityFields

export interface ProbabilityWizard {
  name: SampleFunction
  fields: string[][]
  selected: number
  cursor: number
}

export function sampler(token: string): SampleFunction | undefined {
  const name = token.slice(0, -1)
  return token.endsWith('(') && Object.hasOwn(probabilityFields, name) ? name as SampleFunction : undefined
}

export function newWizard(name: SampleFunction): ProbabilityWizard {
  return { name, fields: [[], [], []], selected: 0, cursor: 0 }
}
