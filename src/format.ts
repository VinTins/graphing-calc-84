import type Decimal from 'decimal.js'
import { initialModes, type Modes } from './modes'
import { D, angle, decode, isMatrix, magnitude, phase, type Scalar } from './numbers'

export const presentationStyles = ['fraction', 'mixed', 'decimal', 'polar', 'rect', 'dms'] as const
export type Presentation = typeof presentationStyles[number]

function normalNumber(value: Decimal, modes: Modes): string {
  const abs = value.abs()
  const notation = modes.notation === 'NORMAL' && !abs.isZero() && (abs.gte('1e10') || abs.lt('.001'))
    ? 'SCI' : modes.notation
  const rounded = value.toSignificantDigits(10)
  if (notation === 'NORMAL') {
    if (modes.digits === 'FLOAT' && rounded.abs().gte('1e10')) return exponentialNumber(rounded, 'SCI', modes)
    const text = modes.digits === 'FLOAT' ? rounded.toFixed() : rounded.toFixed(Number(modes.digits))
    return text.replace(/^(-?)0\./u, '$1.')
  }
  return exponentialNumber(rounded, notation, modes)
}

function exponentialNumber(value: Decimal, notation: 'SCI' | 'ENG', modes: Modes): string {
  const scientific = value.toExponential().split('e')
  const exponent = Number(scientific[1])
  const shift = notation === 'ENG' ? ((exponent % 3) + 3) % 3 : 0
  const coefficient = new D(scientific[0]).times(new D(10).pow(shift))
  const mantissa = modes.digits === 'FLOAT' ? coefficient : coefficient.toDecimalPlaces(Number(modes.digits))
  if (mantissa.abs().gte(notation === 'ENG' ? 1_000 : 10)) {
    return exponentialText(mantissa.div(notation === 'ENG' ? 1_000 : 10), exponent - shift + (notation === 'ENG' ? 3 : 1), modes)
  }
  return exponentialText(mantissa, exponent - shift, modes)
}

function exponentialText(mantissa: Decimal, exponent: number, modes: Modes): string {
  return (modes.digits === 'FLOAT' ? mantissa.toFixed() : mantissa.toFixed(Number(modes.digits))) + 'E' + exponent
}

function rational(value: Decimal, mixed: boolean): string | undefined {
  if (value.abs().gte('1e10')) return
  const [numerator, denominator] = value.toFraction(9999)
  if (numerator.div(denominator).minus(value).abs().gt('1e-12')) return
  if (denominator.eq(1)) return numerator.toFixed()
  const whole = numerator.div(denominator).trunc()
  if (!mixed || whole.isZero()) return numerator.toFixed() + '/' + denominator.toFixed()
  return whole.toFixed() + ' ' + numerator.abs().mod(denominator).toFixed() + '/' + denominator.toFixed()
}

export function canShowFraction(value: Decimal): boolean {
  return rational(value, false) !== undefined
}

function dms(value: Decimal): string {
  const total = value.abs().times(3600).toDecimalPlaces(6)
  const degrees = total.div(3600).floor()
  const minutes = total.mod(3600).div(60).floor()
  const seconds = total.mod(60)
  return (value.isNeg() ? '-' : '') + degrees.toFixed() + '°' + minutes.toFixed() + '′' + seconds.toFixed() + '″'
}

function formattedScalar(value: Scalar, modes: Modes, presentation?: Presentation): string {
  if (value.im.isZero() && presentation !== 'polar') {
    if (presentation === 'dms') return dms(value.re)
    if (presentation === 'fraction' || presentation === 'mixed') return rational(value.re, presentation === 'mixed') ?? normalNumber(value.re, modes)
    return normalNumber(value.re, modes)
  }
  if (presentation === 'polar' || (modes.complex === 're^(θi)' && presentation !== 'rect')) {
    return normalNumber(magnitude(value), modes) + 'e^(' + normalNumber(phase(value), modes) + 'i)'
  }
  const imaginary = value.im.abs().eq(1) ? 'i' : normalNumber(value.im.abs(), modes) + 'i'
  if (value.re.isZero()) return (value.im.isNeg() ? '-' : '') + imaginary
  return normalNumber(value.re, modes) + (value.im.isNeg() ? '-' : '+') + imaginary
}

export function formatAnswer(value: string, modes = initialModes('CLASSIC'), presentation?: Presentation): string {
  const numeric = decode(value)
  if(isMatrix(numeric)) {
    const fractions=presentation==='fraction'||presentation==='mixed'
    const rows=numeric.rows.map(row=>'['+row.map(cell=>(fractions?rational(cell,false):undefined)??normalNumber(cell,modes)).join(' ')+']')
    return ('['+rows.join('')+']').replace(/-/gu,'−')
  }
  const result = Array.isArray(numeric)
    ? '{' + numeric.map(item => formattedScalar(item, modes, presentation)).join(' ') + '}'
    : formattedScalar(numeric, modes, presentation)
  return result.replace(/-/gu, '−')
}

export function formatPhasor(value: Scalar, modes: Modes): string {
  const bearing=normalNumber(angle(phase(value),modes),modes)
  return (normalNumber(magnitude(value),modes)+'∠'+bearing+(modes.angle==='DEGREE'?'°':'')).replace(/-/gu,'−')
}
