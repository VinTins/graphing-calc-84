import Decimal from 'decimal.js'
import { isDigit, isVariable } from './tokens'

const D = Decimal.clone({
  precision: 14,
  rounding: Decimal.ROUND_HALF_UP,
  minE: -99,
  maxE: 99,
})
const pi = new D('3.14159265358979323846').toSignificantDigits(14)
const e = new D('2.71828182845904523536').toSignificantDigits(14)

export const errorNames = ['SYNTAX', 'DOMAIN', 'DIVIDE BY 0', 'OVERFLOW'] as const
export type ErrorName = typeof errorNames[number]

export class CalcError extends Error {
  constructor(readonly code: ErrorName, readonly position: number) {
    super('ERR:' + code)
  }
}

export interface MathMemory {
  ans: string
  variables: Readonly<Record<string, string>>
}

export interface Evaluation {
  value: string
  target?: string
}

interface PositionedToken {
  token: string
  position: number
}

function checked(value: Decimal, position: number): Decimal {
  if (value.isNaN()) throw new CalcError('DOMAIN', position)
  if (!value.isFinite()) throw new CalcError('OVERFLOW', position)
  return value
}

class Parser {
  private cursor = 0

  constructor(
    private readonly tokens: PositionedToken[],
    private readonly end: number,
    private readonly memory: MathMemory,
  ) {}

  private get next(): string | undefined { return this.tokens[this.cursor]?.token }
  private get position(): number { return this.tokens[this.cursor]?.position ?? this.end }

  private take(): PositionedToken {
    const token = this.tokens[this.cursor]
    if (!token) throw new CalcError('SYNTAX', this.position)
    this.cursor++
    return token
  }

  evaluate(): Evaluation {
    const value = this.sum().toString()
    if (this.next === '→') {
      this.take()
      const target = this.take()
      if (!isVariable(target.token)) throw new CalcError('SYNTAX', target.position)
      if (this.next !== undefined) throw new CalcError('SYNTAX', this.position)
      return { value, target: target.token }
    }
    if (this.next !== undefined) throw new CalcError('SYNTAX', this.position)
    return { value }
  }

  private sum(): Decimal {
    let left = this.product()
    while (this.next === '+' || this.next === '-') {
      const op = this.take()
      const right = this.product()
      left = checked(op.token === '+' ? left.plus(right) : left.minus(right), op.position)
    }
    return left
  }

  private product(): Decimal {
    let left = this.signedPower()
    while (true) {
      const op = this.next
      if (op === '×' || op === '÷') {
        const { position } = this.take()
        const right = this.signedPower()
        if (op === '÷' && right.isZero()) throw new CalcError('DIVIDE BY 0', position)
        left = checked(op === '×' ? left.times(right) : left.div(right), position)
      } else if (this.startsImplicitFactor(op)) {
        const position = this.position
        left = checked(left.times(this.signedPower()), position)
      } else {
        return left
      }
    }
  }

  private startsImplicitFactor(token: string | undefined): boolean {
    if (token === 'neg') {
      const previous = this.tokens[this.cursor - 1]?.token
      return !isDigit(previous) && previous !== '.'
    }
    return isVariable(token) || isDigit(token) ||
      token === '.' || token === '(' || token === '√(' || token === 'π' || token === 'e' || token === 'Ans'
  }

  private signedPower(): Decimal {
    if (this.next !== 'neg') return this.power()
    this.take()
    return this.signedPower().negated()
  }

  private power(): Decimal {
    let left = this.postfix()
    while (this.next === '^') {
      const { position } = this.take()
      const right = this.signedPostfix()
      if (left.isZero() && right.isNegative() && !right.isZero()) {
        throw new CalcError('DIVIDE BY 0', position)
      }
      left = checked(left.pow(right), position)
    }
    return left
  }

  private signedPostfix(): Decimal {
    if (this.next !== 'neg') return this.postfix()
    this.take()
    return this.signedPostfix().negated()
  }

  private postfix(): Decimal {
    let value = this.atom()
    while (this.next === '²' || this.next === '⁻¹') {
      const { token, position } = this.take()
      if (token === '⁻¹' && value.isZero()) throw new CalcError('DIVIDE BY 0', position)
      value = checked(token === '²' ? value.times(value) : new D(1).div(value), position)
    }
    return value
  }

  private atom(): Decimal {
    const { token, position } = this.take()
    if (isDigit(token) || token === '.') return this.number(token, position)
    if (token === 'Ans') return new D(this.memory.ans)
    if (isVariable(token)) return new D(this.memory.variables[token] ?? '0')
    if (token === 'π') return pi
    if (token === 'e') return e
    if (token === '(' || token === '√(') {
      const value = this.sum()
      if (this.next === ')') this.take()
      else if (this.next !== undefined) throw new CalcError('SYNTAX', this.position)
      return token === '√(' ? checked(value.sqrt(), position) : value
    }
    throw new CalcError('SYNTAX', position)
  }

  private number(first: string, position: number): Decimal {
    let literal = first
    let decimal = first === '.'
    while (isDigit(this.next) || this.next === '.') {
      const part = this.take()
      if (part.token === '.') {
        if (decimal) throw new CalcError('SYNTAX', part.position)
        decimal = true
      }
      literal += part.token
    }
    if (literal === '.') throw new CalcError('SYNTAX', position)
    if (this.next === 'EE') {
      this.take()
      literal += 'e'
      if (this.nextTokenIsNegation()) {
        this.take()
        literal += '-'
      }
      if (!isDigit(this.next)) throw new CalcError('SYNTAX', this.position)
      for (let digits = 0; isDigit(this.next); digits++) {
        if (digits === 2) throw new CalcError('SYNTAX', this.position)
        literal += this.take().token
      }
    }
    return checked(new D(literal).toSignificantDigits(14), position)
  }

  private nextTokenIsNegation(): boolean {
    return this.next === 'neg'
  }
}

export function evaluate(tokens: readonly string[], memory: MathMemory = { ans: '0', variables: {} }): Evaluation {
  const positioned = tokens.flatMap((token, position) => token === ' ' ? [] : [{ token, position }])
  return new Parser(positioned, tokens.length, memory).evaluate()
}

export function formatAnswer(value: string): string {
  const rounded = new D(value).toSignificantDigits(10)
  const magnitude = rounded.abs()
  const printed = !magnitude.isZero() && (magnitude.gte('1e10') || magnitude.lt('.001'))
    ? rounded.toExponential().replace(/e\+?/u, 'E')
    : rounded.toFixed().replace(/^(-?)0\./u, '$1.')
  return printed.replace(/-/gu, '−')
}

export function isSavedNumber(value: unknown): value is string {
  return typeof value === 'string' && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/u.test(value) &&
    new D(value).isFinite()
}
