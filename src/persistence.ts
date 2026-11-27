import { openDB, type DBSchema } from 'idb'
import { SCHEMA_VERSION, type SavedState } from './migrations'
import type { PersistableStore } from './state-store'

export const DATABASE_NAME = 'graphing-calc-84'
export const SAVE_DELAY = 300

interface CalculatorDB extends DBSchema {
  data: {
    key: 'snapshot' | 'persist-requested'
    value: SavedState | true
  }
}

export interface SaveOptions {
  name?: string
  clock?: Window
  storage?: StorageManager
  onError?(message: string): void
}

export async function openPersistence(store: PersistableStore, options: SaveOptions = {}) {
  const db = await openDB<CalculatorDB>(options.name ?? DATABASE_NAME, 1, {
    upgrade(database) { database.createObjectStore('data') },
    blocking() { db.close() },
  })
  let unreadable: unknown
  let revision = 0
  let savedRevision = 0
  let pending: { revision: number; result: Promise<boolean> } | undefined
  let timer: number | ReturnType<typeof setTimeout> | undefined
  const clock = options.clock

  const original = await db.get('data', 'snapshot')
  if (original !== undefined) {
    try {
      store.restore(original)
      // Persist the migrated representation without clearing the previous save first.
      if (original === true || original.schemaVersion !== SCHEMA_VERSION) revision++
    } catch {
      unreadable = original
      options.onError?.('Saved data needs a compatible version or a backup restore.')
    }
  }

  if (options.storage?.persist) {
    const storage = options.storage
    void (async () => {
      if (await db.get('data', 'persist-requested')) return
      await db.put('data', true, 'persist-requested')
      await storage.persist()
    })().catch(() => undefined)
  }

  function flush(): Promise<boolean> {
    clearTimeout(timer)
    timer = undefined
    if (unreadable !== undefined) return Promise.resolve(false)
    if (savedRevision === revision) return Promise.resolve(true)
    if (pending?.revision === revision) return pending.result
    const writing = revision
    const transaction = db.transaction('data', 'readwrite')
    const write = transaction.store.put(store.snapshot(), 'snapshot')
    // Start committing before a pagehide listener returns and the page can freeze.
    transaction.commit?.()
    const result = Promise.all([write, transaction.done]).then(
      () => {
        savedRevision = Math.max(savedRevision, writing)
        return true
      },
      () => {
        options.onError?.('Could not save calculator data. Export a backup from MEM.')
        return false
      },
    ).finally(() => {
      if (pending?.revision === writing) pending = undefined
    })
    pending = { revision: writing, result }
    return result
  }

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(() => { void flush() }, SAVE_DELAY)
  }

  const unsubscribe = store.subscribe(() => {
    revision++
    schedule()
  })
  const pageHide = () => { void flush() }
  const visibilityChange = () => {
    if (clock?.document.visibilityState === 'hidden') pageHide()
  }
  clock?.addEventListener('pagehide', pageHide)
  clock?.document.addEventListener('visibilitychange', visibilityChange)
  if (revision) schedule()

  return {
    flush,
    backup(): string {
      return JSON.stringify(unreadable ?? store.snapshot(), null, 2)
    },
    restore(json: string): void {
      store.restore(JSON.parse(json) as unknown)
      unreadable = undefined
    },
    allowReset(): void {
      unreadable = undefined
    },
    close(): void {
      clearTimeout(timer)
      unsubscribe()
      clock?.removeEventListener('pagehide', pageHide)
      clock?.document.removeEventListener('visibilitychange', visibilityChange)
      db.close()
    },
  }
}

export type Persistence = Awaited<ReturnType<typeof openPersistence>>
