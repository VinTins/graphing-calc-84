import Decimal from 'decimal.js'
import { CalcError } from './errors'
import type { Modes } from './modes'

export const D = Decimal.clone({ precision: 14, rounding: Decimal.ROUND_HALF_UP, minE: -99, maxE: 99 })
export const pi = new D('3.1415926535897932384626433832795')
export const e = new D('2.7182818284590452353602874713527')
export const zero = new D(0)
export const one = new D(1)
export const real = (re: Decimal.Value): Scalar => ({ re: new D(re), im: zero })

export interface Scalar { re: Decimal; im: Decimal }
export interface Matrix { kind:'matrix'; rows:Decimal[][] }
export type SavedMatrix = string[][]
export type Value = Scalar | Scalar[] | Matrix
export const MATRIX_LIMIT = 99
export const isMatrix = (value:Value|undefined):value is Matrix =>
  value!==undefined&&!Array.isArray(value)&&'kind' in value&&value.kind==='matrix'
export const matrix=(rows:Decimal[][]):Matrix=>({kind:'matrix',rows})
export const matrixStrings=(value:Matrix):SavedMatrix=>value.rows.map(row=>row.map(String))

export function scalar(value: Value, at: number): Scalar {
  if (Array.isArray(value)||isMatrix(value)) throw new CalcError('DATA TYPE', at)
  return value
}

export function asReal(value: Value, at: number): Decimal {
  const n = scalar(value, at)
  if (!n.im.isZero()) throw new CalcError('DATA TYPE', at)
  return n.re
}

export const isZero = (value: Scalar): boolean => value.re.isZero() && value.im.isZero()
export const magnitude = (value: Scalar): Decimal => D.hypot(value.re, value.im)
export const phase = (value: Scalar): Decimal => D.atan2(value.im, value.re)
export const conjugate = (x: Scalar): Scalar => ({ re: x.re, im: x.im.neg() })
export const neg = (x: Scalar): Scalar => ({ re: x.re.neg(), im: x.im.neg() })
export const add = (x: Scalar, y: Scalar): Scalar => ({ re: x.re.plus(y.re), im: x.im.plus(y.im) })
export const sub = (x: Scalar, y: Scalar): Scalar => add(x, neg(y))
export const mul = (x: Scalar, y: Scalar): Scalar => ({
  re: x.re.times(y.re).minus(x.im.times(y.im)),
  im: x.re.times(y.im).plus(x.im.times(y.re)),
})

export function div(x: Scalar, y: Scalar, at: number): Scalar {
  if (isZero(y)) throw new CalcError('DIVIDE BY 0', at)
  if (y.im.isZero()) return { re: x.re.div(y.re), im: x.im.div(y.re) }
  const scale = D.max(y.re.abs(), y.im.abs())
  const a = y.re.div(scale)
  const b = y.im.div(scale)
  const norm = a.times(a).plus(b.times(b))
  const re = x.re.div(scale)
  const im = x.im.div(scale)
  return {
    re: re.times(a).plus(im.times(b)).div(norm),
    im: im.times(a).minus(re.times(b)).div(norm),
  }
}

export function binary(x: Value, y: Value, at: number, fn: (a: Scalar, b: Scalar) => Scalar): Value {
  if (isMatrix(x)||isMatrix(y)) throw new CalcError('DATA TYPE',at)
  if (Array.isArray(x) && Array.isArray(y)) {
    if (x.length !== y.length) throw new CalcError('DIM MISMATCH', at)
    return x.map((item, index) => fn(item, y[index]))
  }
  if (Array.isArray(x)) return x.map(item => fn(item, y as Scalar))
  if (Array.isArray(y)) return y.map(item => fn(x, item))
  return fn(x, y)
}
export const unary = (x: Value, fn: (n: Scalar) => Scalar, at=0): Value =>
  Array.isArray(x) ? x.map(fn) : fn(scalar(x,at))

export function checked(value: Value, at: number): Value {
  if(isMatrix(value)) {
    for(const row of value.rows) for(const cell of row) {
      if(cell.isNaN())throw new CalcError('DOMAIN',at)
      if(!cell.isFinite())throw new CalcError('OVERFLOW',at)
    }
    return value
  }
  for (const item of Array.isArray(value) ? value : [value]) {
    if (item.re.isNaN() || item.im.isNaN()) throw new CalcError('DOMAIN', at)
    if (!item.re.isFinite() || !item.im.isFinite()) throw new CalcError('OVERFLOW', at)
  }
  return value
}

const complexI = { re: zero, im: one }
export const imaginaryUnit = complexI
const fullTurn = new D(360)
export const radians = (x: Decimal, modes: Modes): Decimal =>
  modes.angle === 'DEGREE' ? x.times(pi).div(180) : x
export const angle = (x: Decimal, modes: Modes): Decimal =>
  modes.angle === 'DEGREE' ? x.times(180).div(pi) : x

function trigParts(x: Decimal, degrees: boolean): [Decimal, Decimal] {
  const halfPi = pi.div(2)
  const quadrants = degrees ? x.mod(fullTurn).div(90) : x.div(halfPi)
  const nearest = quadrants.round()
  const normalized = nearest.mod(4).plus(4).mod(4).toNumber()
  if ((degrees && quadrants.eq(nearest)) || (!degrees && x.abs().lt(10000) && x.abs().gt('1e-12') && quadrants.minus(nearest).abs().lt('1e-14'))) {
    return [[zero, one], [one, zero], [zero, one.neg()], [one.neg(), zero]][normalized] as [Decimal, Decimal]
  }
  const rad = degrees ? x.mod(fullTurn).times(pi).div(180) : x
  return [rad.sin(), rad.cos()]
}

export function exponential(x: Scalar): Scalar {
  const radius = x.re.exp()
  if (x.im.isZero()) return real(radius)
  const [sin, cos] = trigParts(x.im, false)
  return { re: radius.times(cos), im: radius.times(sin) }
}

export function logarithm(x: Scalar, at: number): Scalar {
  if (isZero(x)) throw new CalcError('DOMAIN', at)
  if (x.im.isZero() && x.re.gt(0)) return real(x.re.ln())
  return { re: magnitude(x).ln(), im: x.im.isZero() ? pi.toSignificantDigits(14) : phase(x) }
}

export function sqrt(x: Scalar): Scalar {
  if (x.im.isZero()) return x.re.isNeg() ? { re: zero, im: x.re.abs().sqrt() } : real(x.re.sqrt())
  const radius = magnitude(x)
  const large = radius.div(2).plus(x.re.abs().div(2)).sqrt()
  const small = x.im.abs().div(2).div(large)
  const sign = x.im.isNeg() ? -1 : 1
  if (x.re.isNeg()) return { re: small, im: large.times(sign) }
  return { re: large, im: small.times(sign) }
}

export function pow(x: Scalar, y: Scalar, at: number): Scalar {
  if (isZero(x)) {
    if (!y.im.isZero()) throw new CalcError('DOMAIN', at)
    if (y.re.lt(0)) throw new CalcError('DIVIDE BY 0', at)
    return real(y.re.isZero() ? 1 : 0)
  }
  if (x.im.isZero() && y.im.isZero() && (x.re.gte(0) || y.re.isInteger())) return real(x.re.pow(y.re))
  if (y.im.isZero() && y.re.isInteger() && y.re.abs().lte(300)) {
    let result = real(1)
    let power = x
    for (let exponent = y.re.abs().toNumber(); exponent > 0; exponent = Math.floor(exponent / 2)) {
      if (exponent % 2) result = mul(result, power)
      if (exponent > 1) power = mul(power, power)
    }
    return y.re.isNeg() ? div(real(1), result, at) : result
  }
  return exponential(mul(y, logarithm(x, at)))
}

export function root(degree: Scalar, x: Scalar, at: number): Scalar {
  if (isZero(degree)) throw new CalcError('DOMAIN', at)
  if (x.im.isZero() && x.re.lt(0) && degree.im.isZero() &&
      degree.re.isInteger() && !degree.re.mod(2).isZero()) {
    return real(x.re.abs().pow(one.div(degree.re)).neg())
  }
  return pow(x, div(real(1), degree, at), at)
}

export function trig(name: string, x: Scalar, modes: Modes, at: number): Scalar {
  const [sin, cos] = trigParts(x.re, modes.angle === 'DEGREE')
  if (x.im.isZero()) {
    if (name === 'tan' && cos.isZero()) throw new CalcError('DOMAIN', at)
    return real(name === 'sin' ? sin : name === 'cos' ? cos : sin.div(cos))
  }
  const b = radians(x.im, modes)
  const s = { re: sin.times(b.cosh()), im: cos.times(b.sinh()) }
  const c = { re: cos.times(b.cosh()), im: sin.neg().times(b.sinh()) }
  return name === 'sin' ? s : name === 'cos' ? c : div(s, c, at)
}

export function inverseTrig(name: string, x: Scalar, modes: Modes, at: number): Scalar {
  if (x.im.isZero() && (name === 'atan' || x.re.abs().lte(1))) {
    const result = name === 'asin' ? x.re.asin() : name === 'acos' ? x.re.acos() : x.re.atan()
    return real(angle(result, modes))
  }
  const iz = mul(complexI, x)
  const unity = real(1)
  let result: Scalar
  if (name === 'atan') {
    result = div(sub(logarithm(add(unity, iz), at), logarithm(sub(unity, iz), at)), { re: zero, im: new D(2) }, at)
  } else {
    const arcsine = mul(neg(complexI), logarithm(add(iz, sqrt(sub(unity, mul(x, x)))), at))
    result = name === 'asin' ? arcsine : sub(real(pi.div(2)), arcsine)
  }
  return { re: angle(result.re, modes), im: angle(result.im, modes) }
}

const savedDecimal = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/u

export function encode(value: Value): string {
  if (isMatrix(value)) return JSON.stringify(matrixStrings(value))
  if (Array.isArray(value)) return JSON.stringify(value.map(encode))
  const re = value.re.toString()
  return value.im.isZero() ? re : re + ';' + value.im.toString()
}

export function decode(value: string): Value {
  if (value.startsWith('[')) {
    const items: unknown = JSON.parse(value)
    if(Array.isArray(items)&&Array.isArray(items[0]))return readMatrix(items)
    if (!Array.isArray(items) || !items.length || items.length > 999) throw new Error('Invalid numeric list.')
    return items.map(item => {
      if (typeof item !== 'string' || item.startsWith('[')) throw new Error('Invalid list value.')
      return decodeScalar(item)
    })
  }
  return decodeScalar(value)
}

export function readMatrix(items:unknown):Matrix {
  if(!Array.isArray(items)||!items.length||items.length>MATRIX_LIMIT||!Array.isArray(items[0]))
    throw new Error('Invalid saved matrix.')
  const columns=items[0].length
  if(columns<1||columns>MATRIX_LIMIT)throw new Error('Invalid saved matrix dimensions.')
  return matrix(items.map(row=>{
    if(!Array.isArray(row)||row.length!==columns)throw new Error('Invalid saved matrix row.')
    return row.map(cell=>{
      if(typeof cell!=='string'||!savedDecimal.test(cell))throw new Error('Invalid saved matrix element.')
      const n=new D(cell)
      if(!n.isFinite())throw new Error('Invalid saved matrix number.')
      return n
    })
  }))
}

function decodeScalar(value: string): Scalar {
  const [re, im = '0', ...extra] = value.split(';')
  if (extra.length || !savedDecimal.test(re) || !savedDecimal.test(im)) throw new Error('Invalid saved number.')
  const result = { re: new D(re), im: new D(im) }
  if (!result.re.isFinite() || !result.im.isFinite()) throw new Error('Invalid saved number.')
  return result
}

export function isSavedNumber(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try { decode(value); return true } catch { return false }
}
