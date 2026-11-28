import type Decimal from 'decimal.js'
import { D } from './numbers'

export class EngineeringInputError extends Error {}

// Ratios and sums can temporarily exceed the calculator's exponent range.
const Intermediate = D.clone({ minE: -1000, maxE: 1000 })

export function engineeringNumber(text:string,label:string):Decimal {
  const value=text.trim().replaceAll('−','-').replaceAll('ᴇ','e')
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/u.test(value))
    throw new EngineeringInputError('Enter a number for '+label+'.')
  const number=new D(value).toSignificantDigits(D.precision)
  if (!number.isFinite()) throw new EngineeringInputError(label+' is outside the calculator range.')
  return number
}

const circuitNumber=(text:string,label:string):Decimal=>new Intermediate(engineeringNumber(text,label))

export const ohmQuantities=['V','I','R','P'] as const
export type OhmQuantity=typeof ohmQuantities[number]
type OhmValues=Record<OhmQuantity,Decimal>

function finite<T extends Record<string,Decimal>>(values:T):T {
  const results=Object.entries(values).map(([name,value])=>[name,new D(value)] as const)
  if (results.some(([,value])=>!value.isFinite()))
    throw new EngineeringInputError('The result is outside the calculator range.')
  return Object.fromEntries(results) as T
}

function nonnegative(value:Decimal,label:string):Decimal {
  if (value.lt(0)) throw new EngineeringInputError(label+' must be zero or greater.')
  return value
}

export function solveOhm(input:Partial<Record<OhmQuantity,string>>):OhmValues {
  const known=ohmQuantities.filter(name=>input[name]?.trim())
  if (known.length!==2) throw new EngineeringInputError('Enter exactly two quantities and leave the other two blank.')
  const [a,b]=known.map(name=>circuitNumber(input[name]!,name))
  const divide=(numerator:Decimal,denominator:Decimal)=>{
    if (denominator.isZero()) throw new EngineeringInputError('These values do not give a unique finite solution.')
    return numerator.div(denominator)
  }
  let values:OhmValues
  switch (known.join('')) {
    case 'VI':
      values={V:a,I:b,R:divide(a,b),P:a.times(b)}
      break
    case 'VR': {
      const i=divide(a,nonnegative(b,'Resistance'))
      values={V:a,I:i,R:b,P:a.times(i)}
      break
    }
    case 'VP': {
      const i=divide(nonnegative(b,'Power'),a)
      values={V:a,I:i,R:divide(a,i),P:b}
      break
    }
    case 'IR': {
      const v=a.times(nonnegative(b,'Resistance'))
      values={V:v,I:a,R:b,P:v.times(a)}
      break
    }
    case 'IP': {
      const v=divide(nonnegative(b,'Power'),a)
      values={V:v,I:a,R:divide(v,a),P:b}
      break
    }
    default: {
      const i=divide(nonnegative(b,'Power'),nonnegative(a,'Resistance')).sqrt()
      values={V:a.times(i),I:i,R:a,P:b}
    }
  }
  nonnegative(values.R,'Resistance')
  nonnegative(values.P,'Power')
  return finite(values)
}

export function voltageDivider(vin:string,r1:string,r2:string):Decimal {
  const input=circuitNumber(vin,'Vin'),upper=nonnegative(circuitNumber(r1,'R1'),'R1')
  const lower=nonnegative(circuitNumber(r2,'R2'),'R2')
  const total=upper.plus(lower)
  if (total.isZero()) throw new EngineeringInputError('At least one resistance must be greater than zero.')
  return finite({value:input.times(lower.div(total))}).value
}

export function timeConstants(kind:'RC'|'RL',resistance:string,quantity:string):{tau:Decimal; fiveTau:Decimal} {
  const r=nonnegative(circuitNumber(resistance,'R'),'Resistance')
  const label=kind==='RC'?'Capacitance':'Inductance'
  const component=nonnegative(circuitNumber(quantity,kind==='RC'?'C':'L'),label)
  if (kind==='RL'&&r.isZero()) throw new EngineeringInputError('Resistance must be greater than zero for an RL circuit.')
  const tau=kind==='RC'?r.times(component):component.div(r)
  return finite({tau,fiveTau:tau.times(5)})
}
