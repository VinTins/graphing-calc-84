export type DeferredMilestone = 3 | 4 | 5 | 6 | 7
type Layer = 'normal' | 'second' | 'alpha'

export const deferredKeys: Readonly<Record<Layer, Readonly<Partial<Record<string, DeferredMilestone>>>>> = {
  normal: {
  },
  second: {
    variable: 7, store: 7,
  },
  alpha: {},
}

export function unavailableMessage(milestone: DeferredMilestone): string {
  return 'NOT YET AVAILABLE – coming in M' + milestone
}

export const unsupportedMessage='This command is unavailable in the web app.'
