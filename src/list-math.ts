import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { argumentCount } from './math-functions'
import { asReal, D, mul, real, type Scalar, type Value, zero } from './numbers'
import { quartiles, weightedValues, type WeightedValue } from './stat-plots'

export const listMathNames=['mean','median','sum','prod','stdDev','variance','stDev'] as const
const reducers:readonly string[]=listMathNames

export function requireList(value:Value,at:number):Scalar[] {
  if (!Array.isArray(value)) throw new CalcError('DATA TYPE',at)
  return value
}

export function moments(values:readonly WeightedValue[]) {
  const n=values.reduce((acc,item)=>acc.plus(item.count),zero)
  const sum=values.reduce((acc,item)=>acc.plus(item.value.times(item.count)),zero)
  const squares=values.reduce((acc,item)=>acc.plus(item.value.pow(2).times(item.count)),zero)
  const mean=sum.div(n)
  const ss=values.reduce((acc,item)=>acc.plus(item.value.minus(mean).pow(2).times(item.count)),zero)
  return {n,sum,squares,mean,ss,sigma:ss.div(n).sqrt(),sample:n.gt(1)?ss.div(n.minus(1)).sqrt():undefined}
}

export function realList(value:Value,at:number):Decimal[] {
  return requireList(value,at).map(item=>asReal(item,at))
}

export function applyListFunction(name:string,args:Value[],at:number):Value|undefined {
  if (['dim','cumSum','ΔList','augment'].includes(name)) {
    argumentCount(args,at,name==='augment'?2:1)
    const values=requireList(args[0],at)
    if(name==='dim')return real(values.length)
    if(name==='augment') {
      const right=requireList(args[1],at)
      if(values.length+right.length>999)throw new CalcError('INVALID DIM',at)
      return [...values,...right]
    }
    if(name==='ΔList') {
      if(values.length<2)throw new CalcError('INVALID DIM',at)
      return values.slice(1).map((item,i)=>({re:item.re.minus(values[i].re),im:item.im.minus(values[i].im)}))
    }
    let sum=real(0)
    return values.map(item=>sum={re:sum.re.plus(item.re),im:sum.im.plus(item.im)})
  }
  if (!reducers.includes(name)) return undefined
  if(name==='sum'||name==='prod') {
    argumentCount(args,at,1,3)
    const values=requireList(args[0],at)
    const start=args[1]?asReal(args[1],at):new D(1), end=args[2]?asReal(args[2],at):new D(values.length)
    if(!start.isInteger()||!end.isInteger()||start.lt(1)||end.lt(start)||end.gt(values.length))throw new CalcError('INVALID DIM',at)
    const items=values.slice(start.toNumber()-1,end.toNumber())
    if(name==='prod')return items.reduce(mul,real(1))
    return items.reduce((a,b)=>({re:a.re.plus(b.re),im:a.im.plus(b.im)}),real(0))
  }
  argumentCount(args,at,1,2)
  const values=realList(args[0],at).map(String)
  const frequency=args[1]?realList(args[1],at).map(String):undefined
  const weighted=weightedValues(values,frequency)
  if(name==='median') {
    if(weighted.some(item=>!item.count.isInteger()))throw new CalcError('DOMAIN',at)
    return real(quartiles(weighted)[1])
  }
  const sample=moments(weighted)
  if(name==='mean') return real(sample.mean)
  if(!sample.sample) throw new CalcError('INVALID DIM',at)
  return real(name==='variance'?sample.sample.pow(2):sample.sample)
}
