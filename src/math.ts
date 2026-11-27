import { CalcError, errorNames } from './errors'
import { canShowFraction, type Presentation } from './format'
import {
  argumentCount, callFunction, factorial, numericOperation, permutation, RandomState, realTemplate,
} from './math-functions'
import { initialModes, type Modes } from './modes'
import {
  add, angle, asReal, binary, checked, D, decode, div, e, encode, imaginaryUnit, mul, neg,
  pi, pow, radians, real, root, scalar, sub, unary, zero, type Scalar, type Value,
} from './numbers'
import { END, FIELD, isTemplate, templates } from './templates'
import { isDigit, isReference, isVariable } from './tokens'

export { CalcError, errorNames }
export type { ErrorName } from './errors'
export { formatAnswer } from './format'
export { isSavedNumber } from './numbers'

export interface MathMemory {
  ans: string
  variables: Readonly<Record<string, string>>
  seed?: string
  ansPresentation?: Presentation
}

export interface Evaluation {
  value: string
  target?: string
  presentation?: Presentation
  seed?: string
}

interface PositionedToken { token: string; position: number }
interface Part { tokens: PositionedToken[]; end: number }
export type GraphReference = (name: string, input: typeof zero) => Value | undefined
interface Context { modes: Modes; random: RandomState; allowComplex: boolean; reference?: GraphReference }
const comparators = new Set(['=', '≠', '>', '≥', '<', '≤'])
const numericCalls = new Set(['fMin', 'fMax', 'nDeriv', 'fnInt', 'Σ', 'sum'])
const productOps = new Set(['×', '÷', 'fractionBar', 'mixedBar'])
const postfixOps = new Set(['²', '³', '⁻¹', '!', '°', '′', 'rad'])
const conversions = new Set(['►Frac', '►Dec', '►F◄D', 'n/d◄►Un/d', '►Rect', '►Polar', '►DMS'])
const sequenceVariables = new Set(['n', 'u', 'v', 'w'])

class Parser {
  private cursor = 0

  constructor(
    private readonly part: Part,
    private readonly memory: MathMemory,
    private readonly context: Context,
    private readonly locals: Readonly<Record<string, Scalar>> = {},
    private readonly interval = false,
  ) {}

  private get next(): string | undefined { return this.part.tokens[this.cursor]?.token }
  private get position(): number { return this.part.tokens[this.cursor]?.position ?? this.part.end }
  private get modes(): Modes { return this.context.modes }

  private take(): PositionedToken {
    const token = this.part.tokens[this.cursor]
    if (!token) throw new CalcError('SYNTAX', this.position)
    this.cursor++
    return token
  }

  private at(token: string): boolean { return this.next === token }

  private check(value: Value, at: number): Value {
    checked(value, at)
    const outputs = Array.isArray(value) ? value : [value]
    if (!this.context.allowComplex && outputs.some(item => !item.im.isZero())) {
      throw new CalcError('NONREAL ANS', at)
    }
    return value
  }

  evaluate(): Evaluation {
    const value = this.logic()
    const wholeEntry = this.part.tokens.map(item => item.token)
    const containsFraction = wholeEntry.some(token =>
      token === 'mp:frac' || token === 'mp:mixed' || token === 'fractionBar' || token === 'mixedBar')
    let presentation: Presentation | undefined = this.modes.answer === 'AUTO' && containsFraction
      ? this.modes.fraction === 'Un/d' ? 'mixed' : 'fraction'
      : undefined

    if (this.next && conversions.has(this.next)) {
      const { token, position } = this.take()
      if (token === '►Rect') presentation = 'rect'
      else if (token === '►Polar') presentation = 'polar'
      else if (token === '►DMS') {
        asReal(value, position)
        presentation = 'dms'
      } else if (token === '►Dec') presentation = 'decimal'
      else if (token === '►Frac') presentation = this.modes.fraction === 'Un/d' ? 'mixed' : 'fraction'
      else if (token === '►F◄D') {
        const previous = wholeEntry[0] === 'Ans' ? this.memory.ansPresentation : presentation
        presentation = previous === 'fraction' || previous === 'mixed' ? 'decimal' : 'fraction'
      } else {
        const previous = wholeEntry[0] === 'Ans' ? this.memory.ansPresentation : presentation
        presentation = previous === 'mixed' ? 'fraction' : 'mixed'
      }
    }
    if (presentation === 'fraction' || presentation === 'mixed') {
      const values = Array.isArray(value) ? value : [value]
      if (values.some(n => !n.im.isZero() || !canShowFraction(n.re))) presentation = 'decimal'
    }

    const evaluated: Evaluation = { value: encode(value) }
    if (presentation) evaluated.presentation = presentation
    if (this.at('→')) {
      const arrow = this.take()
      const target = this.take()
      if (target.token === 'rand') this.context.random.set(asReal(value, arrow.position), target.position)
      else {
        if (!isVariable(target.token)) throw new CalcError('SYNTAX', target.position)
        if (Array.isArray(value)) throw new CalcError('DATA TYPE', arrow.position)
        evaluated.target = target.token
      }
    }
    this.expectEnd()
    if (this.context.random.changed) evaluated.seed = this.context.random.value
    return evaluated
  }

  private expectEnd(): void {
    if (this.next !== undefined) throw new CalcError('SYNTAX', this.position)
  }

  private logic(): Value {
    let left = this.logicAnd()
    while (this.at('or') || this.at('xor')) {
      const op = this.take()
      left = binary(left, this.logicAnd(), op.position, (x, y) => {
        const a = !asReal(x, op.position).isZero()
        const b = !asReal(y, op.position).isZero()
        return real((op.token === 'xor' ? a !== b : a || b) ? 1 : 0)
      })
    }
    return left
  }

  private logicAnd(): Value {
    let left = this.compare()
    while (this.at('and')) {
      const { position } = this.take()
      left = binary(left, this.compare(), position, (x, y) => {
        const a = asReal(x, position)
        const b = asReal(y, position)
        return real(!a.isZero() && !b.isZero() ? 1 : 0)
      })
    }
    return left
  }

  private compare(): Value {
    let left = this.sum()
    let chain: Value | undefined
    while (this.next && comparators.has(this.next)) {
      const { token, position } = this.take()
      const right = this.sum()
      const comparison = binary(left, right, position, (x, y) => {
        const equal = x.re.eq(y.re) && x.im.eq(y.im)
        if (token === '=') return real(equal ? 1 : 0)
        if (token === '≠') return real(equal ? 0 : 1)
        const order = asReal(x, position).cmp(asReal(y, position))
        const result = token === '>' ? order > 0 : token === '≥' ? order >= 0 : token === '<' ? order < 0 : order <= 0
        return real(result ? 1 : 0)
      })
      if (this.interval) {
        chain = chain === undefined ? comparison : binary(chain, comparison, position, (a, b) => real(a.re.gt(0) && b.re.gt(0) ? 1 : 0))
        left = right
      } else {
        left = comparison
      }
    }
    return chain ?? left
  }

  private sum(): Value {
    let left = this.product()
    while (this.at('+') || this.at('-')) {
      const { token, position } = this.take()
      left = this.check(binary(left, this.product(), position, token === '+' ? add : sub), position)
    }
    return left
  }

  private product(): Value {
    let left = this.combinatoric()
    while (true) {
      if (this.next && productOps.has(this.next)) {
        const { token, position } = this.take()
        const right = this.combinatoric()
        if (token === 'mixedBar') {
          if (!this.at('fractionBar')) throw new CalcError('SYNTAX', this.position)
          this.take()
          left = this.mixed(left, right, this.combinatoric(), position)
        } else if (token === '×') left = this.check(binary(left, right, position, mul), position)
        else left = this.check(binary(left, right, position, (a, b) => div(a, b, position)), position)
      } else if (this.startsImplicitFactor(this.next)) {
        const position = this.position
        left = this.check(binary(left, this.combinatoric(), position, mul), position)
      } else {
        return left
      }
    }
  }

  private startsImplicitFactor(token: string | undefined): boolean {
    if (token === 'neg') {
      const previous = this.part.tokens[this.cursor - 1]?.token
      return !isDigit(previous) && previous !== '.'
    }
    return !!token && (
      isVariable(token) || isDigit(token) || isReference(token) || sequenceVariables.has(token) ||
      token === '.' || token.endsWith('(') || token === 'π' || token === 'i' || token === 'e' ||
      token === 'Ans' || token === 'rand' || token === '{' || (isTemplate(token) && token !== 'mp:pow')
    )
  }

  private combinatoric(): Value {
    let left = this.signedPower()
    while (this.at('nCr') || this.at('nPr')) {
      const { token, position } = this.take()
      left = this.check(binary(left, this.signedPower(), position,
        (a, b) => permutation(a, b, token === 'nCr', position)), position)
    }
    return left
  }

  private signedPower(): Value {
    let negative = false
    while (this.at('neg')) {
      this.take()
      negative = !negative
    }
    const value = this.power()
    return negative ? unary(value, neg) : value
  }

  private power(): Value {
    let left = this.postfix()
    while (this.at('^') || this.at('mp:pow') || this.at('nthRoot')) {
      const { token, position } = this.take()
      const right = token === 'mp:pow'
        ? this.readPart(this.fields(END, FIELD)[0])
        : this.signedPostfix()
      left = this.check(binary(left, right, position,
        (x, y) => token === 'nthRoot' ? root(x, y, position) : pow(x, y, position)), position)
    }
    return left
  }

  private signedPostfix(): Value {
    let negative = false
    while (this.at('neg')) {
      this.take()
      negative = !negative
    }
    const value = this.postfix()
    return negative ? unary(value, neg) : value
  }

  private postfix(): Value {
    let value = this.atom()
    while (this.next && postfixOps.has(this.next)) {
      const { token, position } = this.take()
      if (token === '°' || token === '′' || token === 'rad') {
        value = this.convertAngle(value, token, position)
      } else {
        value = unary(value, n => {
          if (token === '⁻¹') return div(real(1), n, position)
          if (token === '!') return factorial(n, position)
          return pow(n, real(token === '²' ? 2 : 3), position)
        })
      }
      this.check(value, position)
    }
    return value
  }

  private convertAngle(value: Value, token: string, at: number): Value {
    if (token === 'rad') return unary(value, n => real(angle(asReal(n, at), this.modes)))
    if (token === '′') return unary(value, n => this.fromDegrees(asReal(n, at).div(60)))
    let minutes = zero
    let seconds = zero
    if (this.hasNumericSuffix('′')) {
      minutes = this.anglePart()
      if (this.hasNumericSuffix('"')) seconds = this.anglePart()
    } else if (this.hasNumericSuffix('"')) seconds = this.anglePart()
    return unary(value, n => {
      const deg = asReal(n, at)
      const extra = minutes.div(60).plus(seconds.div(3600))
      return this.fromDegrees(deg.isNeg() ? deg.minus(extra) : deg.plus(extra))
    })
  }

  private fromDegrees(value: typeof zero): Scalar {
    return real(this.modes.angle === 'DEGREE' ? value : radians(value, { ...this.modes, angle: 'DEGREE' }))
  }

  private hasNumericSuffix(suffix: string): boolean {
    let end = this.cursor
    while (isDigit(this.part.tokens[end]?.token) || this.part.tokens[end]?.token === '.') end++
    return end > this.cursor && this.part.tokens[end]?.token === suffix
  }

  private anglePart(): typeof zero {
    const first = this.take()
    const value = asReal(this.number(first.token, first.position), first.position)
    this.take()
    return value
  }

  private atom(): Value {
    const { token, position } = this.take()
    if (isDigit(token) || token === '.') return this.number(token, position)
    if (token === 'Ans') return decode(this.memory.ans)
    if (isReference(token) || (token !== 'n' && sequenceVariables.has(token) && this.context.reference)) {
      return this.graphValue(token, position)
    }
    if (isVariable(token) || sequenceVariables.has(token)) {
      const stored = this.memory.variables[token]
      return this.locals[token] ?? (stored === undefined ? real(0) : decode(stored))
    }
    if (token === 'π') return real(pi.toSignificantDigits(14))
    if (token === 'e') return real(e.toSignificantDigits(14))
    if (token === 'i') return imaginaryUnit
    if (token === '(') {
      const value = this.logic()
      if (this.at(')')) this.take()
      else this.expectEnd()
      return value
    }
    if (token === '{') {
      const parts = this.fields('}', ',')
      if (!parts.some(field => field.tokens.length) || parts.length > 999) throw new CalcError('INVALID DIM', position)
      return parts.map(field => scalar(this.readPart(field), field.end))
    }
    if (token === 'rand') {
      if (!this.at('(')) return callFunction('rand', [], this.modes, this.context.random, position)
      this.take()
      return this.call('rand', this.fields(')', ',', true), position)
    }
    if (isTemplate(token)) {
      if (token === 'mp:pow') throw new CalcError('SYNTAX', position)
      const fields = this.fields(END, FIELD)
      argumentCount(fields, position, templates[token].slots)
      if (token === 'mp:frac' || token === 'mp:mixed') {
        const values = fields.map(field => realTemplate(this.readPart(field), field.end))
        const answer = token === 'mp:frac'
          ? div(values[0], values[1], position)
          : this.mixed(values[0], values[1], values[2], position)
        return this.check(answer, position)
      }
      return this.call(templates[token].name, fields, position, token.startsWith('mp:piece'))
    }
    if (token.endsWith('(')) return this.call(token.slice(0, -1), this.fields(')', ',', true), position)
    throw new CalcError('SYNTAX', position)
  }

  private graphValue(name: string, at: number): Value {
    if (!this.context.reference) throw new CalcError('UNDEFINED', at)
    const independent = name.endsWith('T') ? 'T' : name.startsWith('r') ? 'θ' : sequenceVariables.has(name) ? 'n' : 'X'
    const stored = this.memory.variables[independent]
    let input = asReal(this.locals[independent] ?? (stored === undefined ? real(0) : decode(stored)), at)
    if (this.at('(')) {
      this.take()
      const args = this.fields(')', ',', true)
      argumentCount(args, at, 1)
      input = asReal(this.readPart(args[0]), at)
    }
    const value = this.context.reference(name, input)
    if (value === undefined) throw new CalcError('UNDEFINED', at)
    return this.check(value, at)
  }

  private mixed(whole: Value, top: Value, bottom: Value, at: number): Scalar {
    const w = asReal(whole, at)
    const n = asReal(top, at)
    const d = asReal(bottom, at)
    if (d.isZero()) throw new CalcError('DIVIDE BY 0', at)
    if (!w.isInteger() || n.lt(0) || d.lt(0)) throw new CalcError('DOMAIN', at)
    const fraction = n.div(d)
    return real(w.isNeg() ? w.minus(fraction) : w.plus(fraction))
  }

  private readPart(part: Part, locals = this.locals, interval = false): Value {
    const parser = new Parser(part, this.memory, this.context, locals, interval)
    const value = parser.logic()
    parser.expectEnd()
    return value
  }

  private fields(close: string, separator: string, autoClose = false): Part[] {
    const parts: Part[] = []
    let tokens: PositionedToken[] = []
    const stack: string[] = []
    while (this.next !== undefined) {
      const item = this.take()
      if (!stack.length && item.token === close) return [...parts, { tokens, end: item.position }]
      if (!stack.length && item.token === separator) {
        parts.push({ tokens, end: item.position })
        tokens = []
        continue
      }
      if (item.token === stack.at(-1)) stack.pop()
      else if (isTemplate(item.token)) stack.push(END)
      else if (item.token.endsWith('(')) stack.push(')')
      else if (item.token === '{') stack.push('}')
      else if (item.token === ')' || item.token === END || item.token === '}') throw new CalcError('SYNTAX', item.position)
      tokens.push(item)
    }
    if (!autoClose) throw new CalcError('SYNTAX', this.position)
    return [...parts, { tokens, end: this.position }]
  }

  private call(name: string, fields: Part[], at: number, interval = false): Value {
    const parts = fields.length === 1 && !fields[0].tokens.length ? [] : fields
    if (numericCalls.has(name)) {
      const base = name === 'nDeriv' ? 3 : 4
      argumentCount(parts, at, base, name === 'Σ' || name === 'sum' ? base : base + 1)
      const variable = parts[1].tokens[0]?.token
      if (parts[1].tokens.length !== 1 || (!isVariable(variable) && variable !== 'n')) {
        throw new CalcError('VARIABLE', parts[1].tokens[0]?.position ?? parts[1].end)
      }
      const sample = (x: typeof zero) => this.readPart(parts[0], { ...this.locals, [variable]: real(x) })
      return this.check(numericOperation(name, sample, parts.slice(2).map(field => this.readPart(field)), at), at)
    }
    if (name === 'piecewise') {
      if (parts.length < 2 || parts.length % 2) throw new CalcError('ARGUMENT', at)
      for (let index = 1; index < parts.length; index += 2) {
        const condition = asReal(this.readPart(parts[index], this.locals, interval), parts[index].end)
        if (!condition.isZero()) return this.readPart(parts[index - 1])
      }
      throw new CalcError('UNDEFINED', at)
    }
    const values = parts.map(field => this.readPart(field))
    return this.check(callFunction(name, values, this.modes, this.context.random, at), at)
  }

  private number(first: string, position: number): Value {
    let literal = first
    let decimal = first === '.'
    while (isDigit(this.next) || this.at('.')) {
      const part = this.take()
      if (part.token === '.') {
        if (decimal) throw new CalcError('SYNTAX', part.position)
        decimal = true
      }
      literal += part.token
    }
    if (literal === '.') throw new CalcError('SYNTAX', position)
    if (this.at('EE')) {
      this.take()
      literal += 'e'
      if (this.at('neg')) {
        this.take()
        literal += '-'
      }
      if (!isDigit(this.next)) throw new CalcError('SYNTAX', this.position)
      for (let digits = 0; isDigit(this.next); digits++) {
        if (digits === 2) throw new CalcError('SYNTAX', this.position)
        literal += this.take().token
      }
    }
    return this.check(real(new D(literal).toSignificantDigits(14)), position)
  }
}

export function evaluate(
  tokens: readonly string[],
  memory: MathMemory = { ans: '0', variables: {} },
  modes = initialModes('CLASSIC'),
  reference?: GraphReference,
): Evaluation {
  const positioned = tokens.flatMap((token, position) => token === ' ' ? [] : [{ token, position }])
  const explicitComplex = tokens.some(token =>
    token === 'i' || (token === 'Ans' ? memory.ans : memory.variables[token])?.includes(';'))
  const random = new RandomState(memory.seed)
  const context = { modes, random, reference, allowComplex: modes.complex !== 'REAL' || explicitComplex }
  return new Parser({ tokens: positioned, end: tokens.length }, memory, context).evaluate()
}
