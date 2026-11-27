import { type CalculatorStore, type HomeState, type Screen, HISTORY_LIMIT } from './calculator-state'
import { keys } from './keys'
import { evaluate, CalcError } from './math'
import { isDigit, isToken } from './tokens'

export type Modifier = 'normal' | 'second' | 'alpha' | 'lock'

export interface MemoryActions {
  backup(): void
  restore(): void
  reset(): void
}

export const menuItems = {
  mem: ['RAM reset', 'Backup', 'Restore'],
  reset: ['No', 'Reset'],
  error: ['Quit', 'Goto'],
} as const

const mainTokens: Readonly<Record<string, string>> = {
  variable: 'X', inverse: '⁻¹', power: '^', square: '²', comma: ',', open: '(',
  close: ')', divide: '÷', multiply: '×', subtract: '-', store: '→', add: '+',
  decimal: '.', negate: 'neg',
}
const secondTokens: Readonly<Record<string, string>> = {
  square: '√(', power: 'π', comma: 'EE', open: '{', close: '}', divide: 'e',
  multiply: '[', subtract: ']', negate: 'Ans',
}
const joinsAns = new Set(['+', '-', '×', '÷', '^', '²', '⁻¹'])

export class Calculator {
  modifier: Modifier = 'normal'

  constructor(
    readonly store: CalculatorStore,
    private readonly memoryActions: MemoryActions,
    private readonly redraw: () => void,
  ) {}

  clearModifier(): void {
    this.modifier = 'normal'
    this.redraw()
  }

  press(id: string): void {
    const screen = this.store.state.screen
    if (screen.kind === 'off') {
      if (id === 'on') this.store.patch({ screen: { kind: 'home' } })
      return
    }
    if (id === 'second') {
      this.modifier = this.modifier === 'second' ? 'normal' : 'second'
    } else if (id === 'alpha') {
      if (this.modifier === 'second') this.modifier = 'lock'
      else if (this.modifier === 'normal') this.modifier = 'alpha'
      else this.modifier = 'normal'
    } else {
      const modifier = this.modifier
      if (modifier !== 'lock') this.modifier = 'normal'
      if (modifier === 'second' && id === 'on') {
        this.store.patch({ screen: { kind: 'off' } })
      } else if (modifier === 'second' && id === 'mode') {
        this.quit(screen)
      } else if (screen.kind === 'home') {
        this.pressHome(id, modifier)
      } else {
        this.pressMenu(screen, id)
      }
    }
    this.redraw()
  }

  private pressHome(id: string, modifier: Modifier): void {
    if (modifier === 'second') {
      if (id === 'delete') this.edit({ insert: !this.store.state.home.insert })
      else if (id === 'add') this.store.patch({ screen: { kind: 'mem', selected: 0 } })
      else if (id === 'enter') this.recall()
      else if (secondTokens[id]) this.type(secondTokens[id])
      return
    }
    if (modifier === 'alpha' || modifier === 'lock') {
      const label = keys.get(id)?.alpha
      const token = label === 'space' ? ' ' : label
      if (isToken(token)) {
        this.type(token)
        return
      }
      if (modifier === 'alpha' || id === 'enter') return
    }
    if (id === 'up' || id === 'down') this.selectHistory(id === 'up' ? -1 : 1)
    else if (id === 'left' || id === 'right') this.move(id === 'left' ? -1 : 1)
    else if (id === 'delete') this.remove()
    else if (id === 'clear') this.clear()
    else if (id === 'enter') this.submit()
    else if (isDigit(id)) this.type(id)
    else if (mainTokens[id]) this.type(mainTokens[id])
  }

  private type(token: string): void {
    const home = this.store.state.home
    const input = [...home.input]
    let cursor = home.cursor
    if (input.length === 0 && joinsAns.has(token)) input[cursor++] = 'Ans'
    input.splice(cursor, home.insert ? 0 : 1, token)
    this.edit({ input, cursor: cursor + 1, selection: null, recallIndex: null })
  }

  private move(direction: number): void {
    const { cursor, input, insert } = this.store.state.home
    const next = Math.max(0, Math.min(input.length, cursor + direction))
    this.edit({ cursor: next, selection: null, insert: next === cursor && insert })
  }

  private remove(): void {
    const { input, cursor } = this.store.state.home
    if (cursor === input.length) return
    this.edit({ input: input.filter((_, index) => index !== cursor), selection: null, recallIndex: null })
  }

  private clear(): void {
    const home = this.store.state.home
    this.edit({
      input: [], cursor: 0, insert: false, selection: null, recallIndex: null,
      transcript: home.input.length === 0 ? [] : home.transcript,
    })
  }

  private selectHistory(direction: number): void {
    const { transcript, selection } = this.store.state.home
    const end = transcript.length * 2
    if (!end) return
    const next = Math.max(0, (selection ?? end) + direction)
    this.edit({ selection: next >= end ? null : next, insert: false })
  }

  private recall(): void {
    const { entries, recallIndex } = this.store.state.home
    if (!entries.length) return
    const index = ((recallIndex ?? entries.length) - 1 + entries.length) % entries.length
    const input = [...entries[index]]
    this.edit({ input, cursor: input.length, recallIndex: index, selection: null, insert: false })
  }

  private submit(): void {
    const { home, memory } = this.store.state
    if (home.selection !== null) {
      const selection = home.selection
      const line = home.transcript[Math.floor(selection / 2)]
      const tokens = selection % 2 === 0 ? line.tokens : numberTokens(line.result)
      const input = [...home.input]
      input.splice(home.cursor, 0, ...tokens)
      this.edit({ input, cursor: home.cursor + tokens.length, selection: null, recallIndex: null })
      return
    }
    const input = home.input.length ? home.input : home.entries.at(-1)
    if (!input) return
    const entries = [...home.entries, [...input]].slice(-HISTORY_LIMIT)
    try {
      const result = evaluate(input, memory)
      const variables = result.target ? { ...memory.variables, [result.target]: result.value } : memory.variables
      this.store.patch({
        home: {
          ...home, entries, input: [], cursor: 0, insert: false, recallIndex: null,
          transcript: [...home.transcript, { tokens: [...input], result: result.value }].slice(-HISTORY_LIMIT),
        },
        memory: { variables, ans: result.value },
      })
    } catch (error) {
      if (!(error instanceof CalcError)) throw error
      this.store.patch({
        home: { ...home, entries, input: [...input], recallIndex: null },
        screen: { kind: 'error', code: error.code, at: error.position, selected: 0 },
      })
    }
  }

  private pressMenu(screen: Exclude<Screen, { kind: 'off' | 'home' }>, id: string): void {
    if (id === 'clear') {
      this.quit(screen)
      return
    }
    const items = menuItems[screen.kind]
    if (id === 'up' || id === 'down') {
      const direction = id === 'up' ? -1 : 1
      this.store.patch({ screen: { ...screen, selected: (screen.selected + direction + items.length) % items.length } })
      return
    }
    const index = id === 'enter' ? screen.selected : isDigit(id) ? Number(id) - 1 : -1
    if (index < 0 || index >= items.length) return
    if (screen.kind === 'mem') {
      if (index === 0) this.store.patch({ screen: { kind: 'reset', selected: 0 } })
      else if (index === 1) this.memoryActions.backup()
      else this.memoryActions.restore()
    } else if (screen.kind === 'reset') {
      if (index === 0) this.store.patch({ screen: { kind: 'mem', selected: 0 } })
      else {
        this.modifier = 'normal'
        this.store.reset()
        this.memoryActions.reset()
      }
    } else if (screen.kind === 'error' && index === 1) {
      const home = this.store.state.home
      this.store.patch({
        home: { ...home, cursor: Math.min(screen.at, home.input.length), insert: false },
        screen: { kind: 'home' },
      })
    } else {
      this.quit(screen)
    }
  }

  private quit(screen: Screen): void {
    this.modifier = 'normal'
    this.store.patch({
      screen: { kind: 'home' },
      ...(screen.kind === 'error' ? {
        home: { ...this.store.state.home, cursor: 0, input: [], insert: false },
      } : {}),
    })
  }

  private edit(fields: Partial<HomeState>): void {
    this.store.patch({ home: { ...this.store.state.home, ...fields } })
  }
}

function numberTokens(value: string): string[] {
  const normalized = value.replace('e+', 'e')
  return Array.from(normalized, char => char === '-' ? 'neg' : char === 'e' ? 'EE' : char)
}
