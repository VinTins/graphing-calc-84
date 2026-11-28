import type { CasClient } from './cas-client'
import { compileCas } from './cas-input'
import { isCasExpression } from './cas-state'
import { CalcError } from './errors'
import { EngineeringInputError } from './engineering-circuits'
import type { Transform } from './engineering-state'
import { isUnrecognizedInput } from './tokens'
import { tokenizeTypedInput } from './typed-input'

export function transformCommand(kind:Transform,expression:string,from:string,to:string):string {
  const variable=(value:string)=>{
    const name=value.trim().toLowerCase().replaceAll('ω','w')
    if (!/^[a-df-hj-z]$/u.test(name)) throw new EngineeringInputError('Use a single letter other than e or i for each variable.')
    return name
  }
  const source=variable(from),target=variable(to)
  if (source===target) throw new EngineeringInputError('Use different input and output variables.')
  const text=expression.replaceAll('ω','w')
  const {tokens}=tokenizeTypedInput(text,text.length,undefined,{entry:'CLASSIC',cas:'ON'})
  if (tokens.some(token=>isUnrecognizedInput(token)||token==='→'||token==='Ans'))
    throw new EngineeringInputError('Use a symbolic expression without Ans or storage commands.')
  const compiled=compileCas(tokens,'0',new Set(),'EXACT')
  if (!compiled.expression||compiled.assignment||compiled.remove||!isCasExpression(compiled.expression))
    throw new EngineeringInputError('Enter a valid symbolic expression.')
  return kind+'(('+compiled.expression+'),'+source+','+target+')'
}

export async function runTransform(client:Pick<CasClient,'request'>,kind:Transform,expression:string,from:string,to:string):Promise<string> {
  const command=transformCommand(kind,expression,from,to)
  const {result}=await client.request({expression:command,degrees:false,numeric:false,bindings:[]})
  if (!result||result==='undef') throw new EngineeringInputError('Giac could not evaluate this transform.')
  if (result.length>8192) throw new CalcError('MEMORY',0)
  return result
}
