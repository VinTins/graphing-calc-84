export type DeferredMilestone = 3 | 4 | 5 | 6 | 7
type Layer = 'normal' | 'second' | 'alpha'

export const deferredKeys: Readonly<Record<Layer, Readonly<Partial<Record<string, DeferredMilestone>>>>> = {
  normal: {
    stat: 4, program: 6, apps: 7, vars: 7,
  },
  second: {
    'y-equations': 4,
    variable: 7, stat: 4, program: 7, vars: 4, inverse: 5,
    '1': 4, '2': 4, '3': 4, '4': 4, '5': 4, '6': 4,
    multiply: 5, subtract: 5, store: 7, '0': 6,
  },
  alpha: { enter: 5 },
}

export function unavailableMessage(milestone: DeferredMilestone): string {
  return 'NOT YET AVAILABLE – coming in M' + milestone
}
