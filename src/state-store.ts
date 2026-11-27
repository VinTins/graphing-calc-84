import { migrateSavedState, SCHEMA_VERSION, type SavedState } from './migrations'

export interface Slice<T> {
  initial(): T
  read(value: unknown): T
}

type Registry = Record<string, Slice<unknown>>
type Values<S extends Registry> = { [K in keyof S]: ReturnType<S[K]['initial']> }

export interface PersistableStore {
  snapshot(): SavedState
  restore(value: unknown): void
  subscribe(listener: () => void): () => void
}

export class StateStore<S extends Registry> implements PersistableStore {
  private values: Values<S>
  private otherSlices: Record<string, unknown> = {}
  private listeners = new Set<() => void>()

  constructor(private readonly registry: S) {
    this.values = this.initialValues()
  }

  get state(): Readonly<Values<S>> {
    return this.values
  }

  patch(values: Partial<Values<S>>): void {
    this.values = { ...this.values, ...values }
    this.notify()
  }

  snapshot(): SavedState {
    return structuredClone({
      schemaVersion: SCHEMA_VERSION,
      slices: { ...this.otherSlices, ...this.values },
    })
  }

  restore(value: unknown): void {
    const { slices } = migrateSavedState(value)
    const values = Object.fromEntries(Object.entries(this.registry).map(([key, slice]) => {
      if (!Object.hasOwn(slices, key)) throw new Error('Missing saved slice: ' + key)
      return [key, slice.read(slices[key])]
    })) as Values<S>
    const otherSlices = Object.fromEntries(
      Object.entries(slices).filter(([key]) => !Object.hasOwn(this.registry, key)),
    )
    const preserved = structuredClone(otherSlices)
    this.values = values
    this.otherSlices = preserved
    this.notify()
  }

  reset(): void {
    this.values = this.initialValues()
    this.otherSlices = {}
    this.notify()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private initialValues(): Values<S> {
    return Object.fromEntries(
      Object.entries(this.registry).map(([key, slice]) => [key, slice.initial()]),
    ) as Values<S>
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }
}
