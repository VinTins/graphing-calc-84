import { distributionFields } from './distributions'

export const probabilityFields = {
  randInt: ['lower', 'upper', 'n'],
  randNorm: ['μ', 'σ', 'n'],
  randBin: ['trials', 'p', 'n'],
  randIntNoRep: ['lower', 'upper', 'n'],
  seq: ['Expression','Variable','Start','End','Step'],
  ...distributionFields,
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
  const defaults:Partial<Record<SampleFunction,Record<string,string[]>>>={
    normalpdf:{μ:['0'],σ:['1']},normalcdf:{μ:['0'],σ:['1']},invNorm:{μ:['0'],σ:['1'],Tail:['LEFT']},
    ShadeNorm:{μ:['0'],σ:['1']},seq:{Step:['1']},
  }
  const fields=probabilityFields[name].map(label=>defaults[name]?.[label]??[])
  return {name,fields,selected:0,cursor:0}
}
