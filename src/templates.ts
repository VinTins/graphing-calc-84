export const FIELD = 'mp:next'
export const END = 'mp:end'

export const templates = {
  'mp:pow': { slots: 1, glyph: '^(', name: '^' },
  'mp:frac': { slots: 2, glyph: 'frac(', name: 'n/d' },
  'mp:mixed': { slots: 3, glyph: 'mixed(', name: 'Un/d' },
  'mp:sqrt': { slots: 1, glyph: '√(', name: 'sqrt' },
  'mp:root': { slots: 2, glyph: 'root(', name: 'root' },
  'mp:abs': { slots: 1, glyph: 'abs(', name: 'abs' },
  'mp:log': { slots: 2, glyph: 'logBASE(', name: 'logBASE' },
  'mp:sum': { slots: 4, glyph: 'Σ(', name: 'sum' },
  'mp:deriv': { slots: 3, glyph: 'nDeriv(', name: 'nDeriv' },
  'mp:int': { slots: 4, glyph: 'fnInt(', name: 'fnInt' },
  'mp:piece1': { slots: 2, glyph: 'piecewise(', name: 'piecewise' },
  'mp:piece2': { slots: 4, glyph: 'piecewise(', name: 'piecewise' },
  'mp:piece3': { slots: 6, glyph: 'piecewise(', name: 'piecewise' },
  'mp:piece4': { slots: 8, glyph: 'piecewise(', name: 'piecewise' },
  'mp:piece5': { slots: 10, glyph: 'piecewise(', name: 'piecewise' },
} as const

export type Template = keyof typeof templates

export function isTemplate(token: string | undefined): token is Template {
  return token !== undefined && Object.hasOwn(templates, token)
}

export function newTemplate(kind: Template): string[] {
  return [kind, ...Array<string>(templates[kind].slots - 1).fill(FIELD), END]
}

export function isStructure(token: string | undefined): boolean {
  return isTemplate(token) || token === FIELD || token === END
}

interface Bounds { start: number; end: number; dividers: number[] }

function bounds(tokens: readonly string[], start: number): Bounds {
  const dividers = []
  let depth = 0
  for (let index = start + 1; index < tokens.length; index++) {
    const token = tokens[index]
    if (isTemplate(token)) depth++
    else if (token === END) {
      if (!depth) return { start, end: index, dividers }
      depth--
    } else if (token === FIELD && !depth) {
      dividers.push(index)
    }
  }
  return { start, end: tokens.length - 1, dividers }
}

function enclosing(tokens: readonly string[], cursor: number): number[] {
  const stack: number[] = []
  for (let index = 0; index < cursor; index++) {
    if (isTemplate(tokens[index])) stack.push(index)
    else if (tokens[index] === END) stack.pop()
  }
  return stack
}

export function verticalTemplateMove(tokens: readonly string[], cursor: number, direction: number): number | undefined {
  for (const start of enclosing(tokens, cursor).reverse()) {
    const { dividers, end } = bounds(tokens, start)
    if (!dividers.length) continue
    const boundaries = [start, ...dividers, end]
    const current = boundaries.findIndex(separator => separator >= cursor) - 1
    const step = tokens[start].startsWith('mp:piece') ? 2 : 1
    const target = current + direction * step
    if (target >= 0 && target < boundaries.length - 1) {
      return Math.min(boundaries[target] + cursor - boundaries[current], boundaries[target + 1])
    }
  }
  return undefined
}

export function templateSpan(tokens: readonly string[], cursor: number): Bounds | undefined {
  if (isTemplate(tokens[cursor])) return bounds(tokens, cursor)
  if (tokens[cursor] !== END && tokens[cursor] !== FIELD) return
  const start = enclosing(tokens, cursor).at(-1)
  return start === undefined ? undefined : bounds(tokens, start)
}

export function validStructures(tokens: readonly string[]): boolean {
  const remaining: number[] = []
  for (const token of tokens) {
    if (isTemplate(token)) remaining.push(templates[token].slots - 1)
    else if (token === FIELD) {
      const fields = remaining.pop()
      if (!fields) return false
      remaining.push(fields - 1)
    } else if (token === END && remaining.pop() !== 0) return false
  }
  return remaining.length === 0
}
