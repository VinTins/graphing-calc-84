import type { GraphState } from './graph-state'
import { graphRelation } from './graph-relations'
import { D, isSavedNumber } from './numbers'
import { isVariable } from './tokens'

export interface SliderRange { min:string; max:string; step:string }
export const defaultSliderRange:Readonly<SliderRange>={min:'-10',max:'10',step:'0.1'}
export const defaultCoefficient='1'
const real=(value:string)=>isSavedNumber(value)&&!value.includes(';')&&!value.startsWith('[')
const decimalInput=/^[+\-−]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+\-−]?\d+)?$/u

function sliderNumber(input:string):string|undefined {
  if (!decimalInput.test(input)) return
  const number=new D(input.replaceAll('−','-'))
  if (number.isFinite()) return number.toString()
}

export function normalizeSliderRange(range:SliderRange):SliderRange|undefined {
  const min=sliderNumber(range.min),max=sliderNumber(range.max),step=sliderNumber(range.step)
  if (min===undefined||max===undefined||step===undefined) return
  const normalized={min,max,step}
  if (validSliderRange(normalized)) return normalized
}

export function validSliderRange({min,max,step}:SliderRange):boolean {
  if (![min,max,step].every(real)) return false
  const span=new D(max).minus(min),increment=new D(step)
  return span.isFinite()&&span.gt(0)&&increment.gt(0)&&increment.lte(span)&&
    new D(min).plus(step).gt(min)&&new D(max).minus(step).lt(max)
}

export function graphCoefficients(graph:GraphState,variables:Readonly<Record<string,string>>):string[] {
  const names=new Set<string>()
  for (const equation of graph.equations.FUNC) {
    if (!equation.enabled) continue
    const relation=graphRelation(equation.tokens)
    for (const token of equation.tokens) {
      if (!isVariable(token)||token==='X'||(relation&&token==='Y')) continue
      const stored=variables[token]
      if (stored===undefined||(Object.hasOwn(graph.sliders,token)&&real(stored))) names.add(token)
    }
  }
  return [...names].sort()
}

export function sliderValue(value:string,range:SliderRange):string|undefined {
  const input=sliderNumber(value)
  if (input===undefined) return
  const lower=new D(range.min),upper=new D(range.max),step=new D(range.step)
  const ticks=D.min(upper.minus(lower).div(step).floor(),D.max(0,new D(input).minus(lower).div(step).round()))
  const result=lower.plus(ticks.times(step))
  if (result.isFinite()) return result.toString()
}
