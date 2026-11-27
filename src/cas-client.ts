import { CalcError, type ErrorName } from './errors'
import type { CasBinding } from './cas-state'

export interface CasRequest {
  expression: string
  degrees: boolean
  numeric: boolean
  numericSolve?: boolean
  preserveForm?: boolean
  components?: boolean
  bindings: CasBinding[]
}
export interface CasReply { result?: string; approximate?: string; engine?: string; components?: [string,string] }
type WorkerLike = Pick<Worker, 'postMessage'|'terminate'|'onmessage'|'onerror'|'onmessageerror'>

export const CAS_TIMEOUT = 10_000

export class CasClient {
  private worker?: WorkerLike
  private nextId = 0
  private pending?: { id: number; timer: ReturnType<typeof setTimeout>; resolve: (reply: CasReply) => void; reject: (error: CalcError) => void }

  constructor(private readonly createWorker: () => WorkerLike = () =>
    new Worker(import.meta.env.BASE_URL + 'cas/worker.js', { name: 'Giac CAS' })) {}

  request(request?: CasRequest): Promise<CasReply> {
    if (this.pending) return Promise.reject(new CalcError('INVALID', 0))
    return new Promise((resolve, reject) => {
      try {
        if (!this.worker) {
          this.worker = this.createWorker()
          this.worker.onmessage = ({ data }) => {
            const pending = this.pending
            if (!pending || pending.id !== data.id) return
            clearTimeout(pending.timer)
            this.pending = undefined
            if (data.error) pending.reject(new CalcError(data.error === 'VERSION'||data.error === 'UNIT' ? data.error : 'SYNTAX', 0))
            else pending.resolve(data)
          }
          this.worker.onerror = event => { event.preventDefault(); this.stop('VERSION') }
          this.worker.onmessageerror = () => this.stop('VERSION')
        }
        const id = ++this.nextId
        this.pending = { id, resolve, reject, timer: setTimeout(() => this.stop('ITERATIONS'), CAS_TIMEOUT) }
        this.worker.postMessage({ id, request })
      } catch {
        this.stop('VERSION')
        reject(new CalcError('VERSION', 0))
      }
    })
  }

  cancel(): void { this.stop('BREAK') }

  private stop(code: ErrorName): void {
    this.worker?.terminate()
    this.worker = undefined
    const pending = this.pending
    this.pending = undefined
    if (pending) {
      clearTimeout(pending.timer)
      pending.reject(new CalcError(code, 0))
    }
  }
}
