export type RecordValue = Record<string, unknown>

export function record(value: unknown): RecordValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected a saved state object.')
  }
  return value as RecordValue
}
