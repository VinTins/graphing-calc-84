import { casCallNames, casFunctions } from './cas-commands'
import { casName, isCasExpression } from './cas-state'
import { CalcError } from './errors'
import { templateSpan, isTemplate } from './templates'

interface Environment { ans: string; functions: ReadonlySet<string>; exact: boolean }
export interface CasInput {
  expression: string
  assignment?: string
  parameters?: string[]
  remove?: string[]
  solutions?: string[]
  numericSolve?: true
  preserveForm?: boolean
}

function split(tokens: readonly string[], operator: string): number {
  let depth = 0
  for (const [index, token] of tokens.entries()) {
    if (token === operator && !depth) return index
    if (token.endsWith('(') || token === '{' || token === '[' || isTemplate(token) ||
        token.startsWith('cas:') && Object.hasOwn(casCallNames, token.slice(4))) depth++
    else if ([')', '}', ']', 'mp:end'].includes(token)) depth--
  }
  return -1
}

function fields(tokens: readonly string[]): string[][] {
  const arguments_: string[][] = []
  let rest = [...tokens]
  for (;;) {
    const comma = split(rest, ',')
    if (comma < 0) return [...arguments_, rest]
    arguments_.push(rest.slice(0, comma))
    rest = rest.slice(comma + 1)
  }
}

const numeric = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu
function exactNumber(literal: string): string {
  const [mantissa, exponent = '0'] = literal.toLowerCase().split('e')
  const [whole, decimals = ''] = mantissa.split('.')
  const shift = Number(exponent) - decimals.length
  if (Math.abs(shift) > 1000) throw new CalcError('OVERFLOW', 0)
  const digits = (whole + decimals).replace(/^0+(?=\d)/u, '')
  return shift >= 0 ? digits + '0'.repeat(shift) : '(' + digits + '/10^' + -shift + ')'
}

function compile(tokens: readonly string[], env: Environment): string {
  let out = '', afterValue = false
  const brackets: string[] = []
  const append = (text: string, value: boolean, beginsValue = false) => {
    if (afterValue && beginsValue) out += '*'
    out += text
    afterValue = value
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === ' ') continue
    if (token.startsWith('cas-result:') && isCasExpression(token.slice(11))) {
      append('('+token.slice(11)+')',true,true)
    } else if (/^[\d.]$/u.test(token)) {
      let literal = token
      while (/^[\d.]$/u.test(tokens[i+1] ?? '')) literal += tokens[++i]
      if (tokens[i+1] === 'EE') {
        i++; literal += 'e'
        if (['neg','-','+'].includes(tokens[i+1])) literal += tokens[++i] === '+' ? '+' : '-'
        while (/^\d$/u.test(tokens[i+1] ?? '')) literal += tokens[++i]
      }
      if (!numeric.test(literal)) throw new CalcError('SYNTAX', i)
      append(env.exact ? exactNumber(literal) : literal, true, true)
    } else if (isTemplate(token)) {
      const span = templateSpan(tokens, i)!
      if (tokens[span.end] !== 'mp:end') throw new CalcError('SYNTAX', i)
      const at = [i, ...span.dividers, span.end]
      const args = at.slice(1).map((end, j) => compile(tokens.slice(at[j]+1,end), env))
      if (token === 'mp:pow') append('^(' + args[0] + ')', true)
      else if (token === 'mp:frac') append('((' + args[0] + ')/(' + args[1] + '))', true, true)
      else if (token === 'mp:mixed') append('((' + args[0] + ')+(' + args[1] + ')/(' + args[2] + '))', true, true)
      else if (token === 'mp:root') append('((' + args[1] + ')^(1/(' + args[0] + ')))', true, true)
      else {
        const name: Record<string,string> = {'mp:sqrt':'sqrt','mp:abs':'abs','mp:log':'logb','mp:sum':'sum','mp:deriv':'diff','mp:int':'integrate'}
        if (!name[token]) throw new CalcError('SYNTAX', i)
        append(name[token]+'('+args.join(',')+')', true, true)
      }
      i = span.end
    } else if (token === 'cas:►Approx') {
      if (i !== tokens.length - 1 || brackets.length || !afterValue) throw new CalcError('SYNTAX', i)
      out = 'evalf(' + out + ')'
    } else if (token.startsWith('cas:') || token.endsWith('(')) {
      const name = token.startsWith('cas:') ? casCallNames[token.slice(4)] : casFunctions[token.slice(0,-1)] ??
        ({'10^':'','nDeriv':'diff','fnInt':'integrate','Σ':'sum','logBASE':'logb'} as Record<string,string>)[token.slice(0,-1)]
      if (name === undefined && token !== '(') throw new CalcError('SYNTAX', i)
      append(token === '10^(' ? '10^(' : (name ?? '') + '(', false, true)
      brackets.push(')')
    } else if (token === '{' || token === '[') {
      append('[', false, true); brackets.push(']')
    } else if ([')', '}', ']'].includes(token)) {
      if (brackets.pop() !== (token === ')' ? ')' : ']')) throw new CalcError('SYNTAX', i)
      append(token === ')' ? ')' : ']', true)
    } else if (token === 'Ans') append('(' + env.ans + ')', true, true)
    else if (token === 'π' || token === 'i' || token === 'e') append(token === 'π' ? 'pi' : token==='e'?'exp(1)':token, true, true)
    else if (/^[A-Zθ]$/u.test(token)) {
      const name = casName(token)
      const id = ['e','i'].includes(name)?'gc_'+name:name
      if (env.functions.has(name) && tokens[i+1] === '(') {
        append(id + '(', false, true); brackets.push(')'); i++
      } else append(id, true, true)
    } else if (['²','³','⁻¹','!'].includes(token)) {
      if (!afterValue) throw new CalcError('SYNTAX', i)
      append(({ '²':'^2', '³':'^3', '⁻¹':'^(-1)', '!':'!' })[token]!, true)
    } else {
      const operator: Record<string,string> = {'+':'+','-':'-','neg':'-','×':'*','÷':'/','^':'^','fractionBar':'/',
        '=':'=','≠':'!=','<':'<','>':'>','≤':'<=','≥':'>=',',':',','and':' and ','or':' or ','xor':' xor '}
      if (!operator[token]) throw new CalcError('SYNTAX', i)
      append(operator[token], false)
    }
  }
  if (!out || !afterValue) throw new CalcError('SYNTAX', tokens.length)
  return out + brackets.reverse().join('')
}

export function compileCas(source: readonly string[], ans: string, functions: ReadonlySet<string>, mode: 'AUTO'|'EXACT'|'APPROX'): CasInput {
  const tokens = source.filter(token => token !== ' ')
  const env = { ans, functions, exact: mode === 'EXACT' }
  const names = (token: string | undefined) => {
    if (!token || !/^[A-Zθ]$/u.test(token)) throw new CalcError('VARIABLE', 0)
    const name = casName(token)
    return name === 'e' || name === 'i' ? 'gc_' + name : name
  }
  if (tokens[0] === 'cas:DelVar' || tokens[0] === 'DelVar') {
    return { expression: '0', remove: fields(tokens.slice(1)).map(field => {
      if (field.length !== 1) throw new CalcError('VARIABLE', 0)
      return names(field[0])
    }) }
  }
  const arrow = split(tokens,'→')
  let assignment: string | undefined
  let parameters: string[] | undefined
  let expressionTokens = tokens
  if (tokens[0] === 'cas:Define') {
    const input = tokens.slice(1), equals = split(input, '=')
    if (equals < 1) throw new CalcError('SYNTAX',0)
    const left = input.slice(0, equals)
    assignment = names(left[0])
    if (left.length > 1) {
      if (left[1] !== '(' || left.at(-1) !== ')') throw new CalcError('SYNTAX', 0)
      parameters = fields(left.slice(2,-1)).map(field => {
        if (field.length !== 1) throw new CalcError('VARIABLE',0)
        return names(field[0])
      })
      if (parameters.length > 12 || new Set(parameters).size !== parameters.length) throw new CalcError('ARGUMENT', 0)
    }
    expressionTokens = input.slice(equals+1)
  } else if (arrow >= 0) {
    if (arrow !== tokens.length-2) throw new CalcError('SYNTAX', arrow)
    assignment = names(tokens[arrow+1])
    expressionTokens = tokens.slice(0,arrow)
  }
  let expression = compile(expressionTokens, env)
  let solutions: string[] | undefined
  const first = expressionTokens[0]
  if(first==='cas:nSolve') {
    const tail=expressionTokens.slice(1,expressionTokens.at(-1)===')'?-1:undefined)
    const args=fields(tail),target=args[1]
    if(!target||args.length!==2)throw new CalcError('ARGUMENT',0)
    const equals=split(target,'=')
    if((equals!==1&&target.length!==1)||(equals===1&&target.length<3))throw new CalcError('VARIABLE',0)
    const name=names(target[0])
    const equation=compile(args[0],env)
    const guess=equals===1?','+compile(target.slice(2),env):''
    return {expression:'fsolve('+equation+','+name+guess+')',assignment,parameters,numericSolve:true}
  }
  if (['cas:solve','cas:cSolve','cas:Solve system'].includes(first)) {
    const tail = expressionTokens.slice(1, expressionTokens.at(-1) === ')' ? -1 : undefined)
    const target = fields(tail)[1]
    if (target?.length === 1) solutions = [names(target[0])]
    else if (target?.[0] === '{' && target.at(-1) === '}') solutions = fields(target.slice(1,-1)).map(field => {
      if (field.length !== 1) throw new CalcError('VARIABLE',0)
      return names(field[0])
    })
  }
  if (mode === 'APPROX' && !parameters && first!=='cas:exact') expression = 'evalf(' + expression + ')'
  if (expression.length > 8192) throw new CalcError('MEMORY',0)
  if (!isCasExpression(expression)) throw new CalcError('SYNTAX',0)
  const body = expressionTokens.slice(1, expressionTokens.at(-1) === 'cas:►Approx' ? -1 : undefined)
  const end = split(body, ')')
  const preserveForm = ['cas:factor','cas:cFactor','cas:expand','cas:propFrac','cas:comDenom','cas:taylor'].includes(first) &&
    (end < 0 || end === body.length - 1)
  return { expression, assignment, parameters, solutions, preserveForm }
}
