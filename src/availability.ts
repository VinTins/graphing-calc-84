export type DeferredMilestone = 3 | 4 | 5 | 6 | 7
type Layer = 'normal' | 'second' | 'alpha'

export const deferredKeys: Readonly<Record<Layer, Readonly<Partial<Record<string, DeferredMilestone>>>>> = {
  normal: {
    program: 6, apps: 7, vars: 7,
  },
  second: {
    variable: 7, program: 7, inverse: 5,
    multiply: 5, subtract: 5, store: 7, '0': 6,
  },
  alpha: { enter: 5 },
}

export function unavailableMessage(milestone: DeferredMilestone): string {
  return 'NOT YET AVAILABLE – coming in M' + milestone
}
