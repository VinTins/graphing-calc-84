import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import type { Modes } from './modes'
import {
  D, angle, asReal, binary, conjugate, div, exponential, inverseTrig, logarithm,
  magnitude, phase, pi, pow, real, scalar, trig, sqrt, root, unary, zero, one,
  type Scalar, type Value,
} from './numbers'

const modulus = new D('2147483647')

export class RandomState {
  private seed: Decimal
  changed = false

  constructor(saved = '1') { this.seed = new D(saved) }

  get value(): string { return this.seed.toFixed() }

  set(seed: Decimal, at: number): void {
    if (!seed.isInteger()) throw new CalcError('DOMAIN', at)
    this.seed = seed.abs().mod(modulus.minus(1))
    if (this.seed.isZero()) this.seed = one
    this.changed = true
  }

  next(): Decimal {
    // The largest product fits in the calculator's 14-digit integer precision.
    this.seed = this.seed.times(16807).mod(modulus)
    this.changed = true
    return this.seed.div(modulus)
  }
}

export function factorial(value: Scalar, at: number): Scalar {
  const x = asReal(value, at)
  if (x.lt('-.5') || !x.times(2).isInteger()) throw new CalcError('DOMAIN', at)
  if (x.gte(70)) throw new CalcError('OVERFLOW', at)
  let product = x.isInteger() ? one : pi.sqrt()
  for (let i = x; i.gt(0); i = i.minus(1)) product = product.times(i)
  return real(product)
}

export function permutation(x: Scalar, y: Scalar, choose: boolean, at: number): Scalar {
  const n = asReal(x, at)
  const r = asReal(y, at)
  if (!n.isInteger() || !r.isInteger() || r.lt(0) || n.lt(r)) throw new CalcError('DOMAIN', at)
  const k = choose ? D.min(r, n.minus(r)) : r
  if (k.gt(999)) throw new CalcError('OVERFLOW', at)
  let product = one
  for (let i = 1; i <= k.toNumber(); i++) {
    const term = n.minus(i - 1)
    product = choose ? product.div(i).times(term) : product.times(term)
    if (!product.isFinite()) throw new CalcError('OVERFLOW', at)
  }
  return real(product)
}

export function argumentCount(args: unknown[], at: number, low: number, high = low): void {
  if (args.length < low || args.length > high) throw new CalcError('ARGUMENT', at)
}

function listSize(value: Value, at: number): number {
  const count = asReal(value, at)
  if (!count.isInteger() || count.lt(1) || count.gt(999)) throw new CalcError('INVALID DIM', at)
  return count.toNumber()
}

function randomFunction(name: string, args: Value[], rng: RandomState, at: number): Value {
  if (name === 'rand') {
    argumentCount(args, at, 0, 1)
    return args.length ? Array.from({ length: listSize(args[0], at) }, () => real(rng.next())) : real(rng.next())
  }
  argumentCount(args, at, 2, 3)
  const a = asReal(args[0], at)
  const b = asReal(args[1], at)
  const count = args.length === 3 ? listSize(args[2], at) : 1
  let sample: () => Decimal
  if (name === 'randNorm') {
    if (b.lt(0)) throw new CalcError('DOMAIN', at)
    sample = () => a.plus(rng.next().ln().times(-2).sqrt().times(rng.next().times(pi).times(2).cos()).times(b))
  } else if (name === 'randBin') {
    if (!a.isInteger() || a.lt(1) || a.gt(999) || b.lt(0) || b.gt(1)) throw new CalcError('DOMAIN', at)
    const trials = a.toNumber()
    sample = () => {
      let hits = zero
      for (let i = 0; i < trials; i++) if (rng.next().lte(b)) hits = hits.plus(1)
      return hits
    }
  } else {
    if (!a.isInteger() || !b.isInteger() || b.lt(a) || a.abs().gt('1e10') || b.abs().gt('1e10')) {
      throw new CalcError('DOMAIN', at)
    }
    const range = b.minus(a).plus(1)
    sample = () => a.plus(rng.next().times(range).floor())
    if (name === 'randIntNoRep') {
      if (range.gt(999) || range.lt(count)) throw new CalcError('INVALID DIM', at)
      const bag = Array.from({ length: range.toNumber() }, (_, index) => a.plus(index))
      const draws = args.length === 3 ? count : bag.length
      return Array.from({ length: draws }, () => real(bag.splice(rng.next().times(bag.length).floor().toNumber(), 1)[0]))
    }
  }
  return args.length === 3 ? Array.from({ length: count }, () => real(sample())) : real(sample())
}

function gcd(a: Decimal, b: Decimal): Decimal {
  let x = a.abs()
  let y = b.abs()
  while (!y.isZero()) [x, y] = [y, x.mod(y)]
  return x
}

export function callFunction(name: string, args: Value[], modes: Modes, random: RandomState, at: number): Value {
  if (name.startsWith('rand')) return randomFunction(name, args, random, at)

  const twoArgs = ['lcm', 'gcd', 'remainder', 'logBASE', 'root', 'R►Pr', 'R►Pθ', 'P►Rx', 'P►Ry']
  const optionalSecond = ['round', 'min', 'max']
  argumentCount(args, at, twoArgs.includes(name) ? 2 : 1, twoArgs.includes(name) || optionalSecond.includes(name) ? 2 : 1)

  if (name === 'min' || name === 'max') {
    const compare = (a: Scalar, b: Scalar) => real(name === 'min'
      ? D.min(asReal(a, at), asReal(b, at)) : D.max(asReal(a, at), asReal(b, at)))
    if (args.length === 2) return binary(args[0], args[1], at, compare)
    return Array.isArray(args[0]) ? args[0].reduce(compare) : real(asReal(args[0], at))
  }
  if (name === 'root') return binary(args[0], args[1], at, (degree, value) => root(degree, value, at))
  if (name === 'logBASE') return binary(args[0], args[1], at, (value, base) => {
    const b = asReal(base, at)
    if (b.lte(0) || b.eq(1)) throw new CalcError('DOMAIN', at)
    return div(logarithm(value, at), real(b.ln()), at)
  })
  if (name === 'lcm' || name === 'gcd' || name === 'remainder') {
    return binary(args[0], args[1], at, (a, b) => {
      const x = asReal(a, at)
      const y = asReal(b, at)
      if (!x.isInteger() || !y.isInteger()) throw new CalcError('DOMAIN', at)
      if (name === 'remainder') {
        if (y.isZero()) throw new CalcError('DIVIDE BY 0', at)
        return real(x.mod(y))
      }
      const divisor = gcd(x, y)
      return real(name === 'gcd' ? divisor : divisor.isZero() ? zero : x.div(divisor).times(y).abs())
    })
  }
  if (name.startsWith('R►') || name.startsWith('P►')) {
    return binary(args[0], args[1], at, (a, b) => {
      const x = asReal(a, at)
      const y = asReal(b, at)
      if (name === 'R►Pr') return real(D.hypot(x, y))
      if (name === 'R►Pθ') return real(angle(D.atan2(y, x), modes))
      return real(x.times(trig(name === 'P►Rx' ? 'cos' : 'sin', real(y), modes, at).re))
    })
  }

  const digits = name === 'round' && args.length === 2 ? asReal(args[1], at) : new D(9)
  if (!digits.isInteger() || digits.lt(0) || digits.gt(9)) throw new CalcError('DOMAIN', at)

  return unary(args[0], value => {
    switch (name) {
      case '√': case 'sqrt': return sqrt(value)
      case '∛': return root(real(3), value, at)
      case 'sin': case 'cos': case 'tan': return trig(name, value, modes, at)
      case 'asin': case 'acos': case 'atan':
        if (modes.complex === 'REAL' && value.im.isZero() && name !== 'atan' && value.re.abs().gt(1)) {
          throw new CalcError('DOMAIN', at)
        }
        return inverseTrig(name, value, modes, at)
      case 'ln': return logarithm(value, at)
      case 'sinh': case 'cosh': case 'tanh':
        return real(asReal(value,at)[name]())
      case 'asinh': case 'acosh': case 'atanh': {
        const n=asReal(value,at)
        if(name==='acosh'&&n.lt(1)||name==='atanh'&&n.abs().gte(1))throw new CalcError('DOMAIN',at)
        return real(n[name]())
      }
      case 'log': return div(logarithm(value, at), real(new D(10).ln()), at)
      case 'exp': return exponential(value)
      case '10^': return pow(real(10), value, at)
      case 'abs': return real(magnitude(value))
      case 'conj': return conjugate(value)
      case 'real': return real(value.re)
      case 'imag': return real(value.im)
      case 'angle': return real(phase(value))
      case 'round':
        return { re: value.re.toDecimalPlaces(digits.toNumber()), im: value.im.toDecimalPlaces(digits.toNumber()) }
      case 'iPart':
        return { re: value.re.trunc(), im: value.im.trunc() }
      case 'fPart':
        return { re: value.re.minus(value.re.trunc()), im: value.im.minus(value.im.trunc()) }
      case 'int': return real(asReal(value, at).floor())
      case 'not': return real(asReal(value, at).isZero() ? 1 : 0)
      default: throw new CalcError('UNDEFINED', at)
    }
  })
}

export function numericOperation(
  name: string,
  fn: (x: Decimal) => Value,
  inputs: Value[],
  at: number,
): Value {
  const left = asReal(inputs[0], at)
  const sample = (x: Decimal) => asReal(fn(x), at)
  if (name === 'nDeriv') {
    const h = inputs.length === 2 ? asReal(inputs[1], at) : new D('.001')
    if (h.lte(0) || left.plus(h).eq(left)) throw new CalcError('DOMAIN', at)
    return real(sample(left.plus(h)).minus(sample(left.minus(h))).div(h.times(2)))
  }

  const right = asReal(inputs[1], at)
  if (name === 'Σ' || name === 'sum') {
    const count = right.minus(left).plus(1)
    if (!left.isInteger() || !right.isInteger() || count.lte(0)) throw new CalcError('DOMAIN', at)
    if (count.gt(25000)) throw new CalcError('ITERATIONS', at)
    let answer = zero
    for (let index = 0; index < count.toNumber(); index++) answer = answer.plus(sample(left.plus(index)))
    return real(answer)
  }

  if (name === 'fnInt') {
    const tolerance = inputs.length === 3 ? asReal(inputs[2], at) : new D('.00001')
    if (tolerance.lte(0)) throw new CalcError('DOMAIN', at)
    return real(integrate(sample, left, right, tolerance, at))
  }

  const tolerance = inputs.length === 3 ? asReal(inputs[2], at) : new D('.00001')
  if (right.lte(left)) throw new CalcError('BOUND', at)
  if (tolerance.lte(0)) throw new CalcError('DOMAIN', at)
  return real(extreme(sample, left, right, tolerance, name === 'fMax', at))
}

function integrate(
  sample: (x: Decimal) => Decimal,
  start: Decimal,
  end: Decimal,
  tolerance: Decimal,
  at: number,
): Decimal {
  if (start.eq(end)) return zero
  const estimate = (a: Decimal, b: Decimal, fa: Decimal, mid: Decimal, fb: Decimal) =>
    b.minus(a).times(fa.plus(mid.times(4)).plus(fb)).div(6)

  function refine(
    a: Decimal, b: Decimal, fa: Decimal, fm: Decimal, fb: Decimal,
    previous: Decimal, epsilon: Decimal, depth: number,
  ): Decimal {
    const m = a.plus(b).div(2)
    const lm = sample(a.plus(m).div(2))
    const rm = sample(m.plus(b).div(2))
    const left = estimate(a, m, fa, lm, fm)
    const right = estimate(m, b, fm, rm, fb)
    const next = left.plus(right)
    const drift = next.minus(previous)
    if (drift.abs().lte(epsilon.times(15))) return next.plus(drift.div(15))
    if (!depth) throw new CalcError('TOL NOT MET', at)
    return refine(a, m, fa, lm, fm, left, epsilon.div(2), depth - 1)
      .plus(refine(m, b, fm, rm, fb, right, epsilon.div(2), depth - 1))
  }

  // Start with several panels so common periodic functions cannot alias at a single midpoint.
  let result = zero
  for (let panel = 0; panel < 8; panel++) {
    const a = start.plus(end.minus(start).times(panel).div(8))
    const b = start.plus(end.minus(start).times(panel + 1).div(8))
    const fa = sample(a)
    const fm = sample(a.plus(b).div(2))
    const fb = sample(b)
    result = result.plus(refine(a, b, fa, fm, fb, estimate(a, b, fa, fm, fb), tolerance.div(8), 12))
  }
  return result
}

function extreme(
  sample: (x: Decimal) => Decimal, lower: Decimal, upper: Decimal,
  tolerance: Decimal, maximum: boolean, at: number,
): Decimal {
  let a = lower
  let b = upper
  const value = (x: Decimal) => maximum ? sample(x).neg() : sample(x)
  const ratio = new D(5).sqrt().minus(1).div(2)
  for (let step = 0; b.minus(a).gt(tolerance); step++) {
    if (step === 120) throw new CalcError('ITERATIONS', at)
    const p = b.minus(b.minus(a).times(ratio))
    const q = a.plus(b.minus(a).times(ratio))
    if (p.eq(q)) break
    if (value(p).lte(value(q))) b = q
    else a = p
  }
  const midpoint = a.plus(b).div(2)
  return [lower, midpoint, upper].reduce((best, point) => value(point).lt(value(best)) ? point : best)
}

export function realTemplate(input: Value, at: number): Scalar {
  const value = scalar(input, at)
  if (!value.im.isZero()) throw new CalcError('DATA TYPE', at)
  return value
}
