import { casCallNames, casFunctions } from './cas-commands'
import { casName, isCasExpression } from './cas-state'
import { CalcError } from './errors'
import { templateSpan, isTemplate } from './templates'

interface Environment {
  ans: string
  functions: ReadonlySet<string>
  exact: boolean
  showConstant: boolean
  odeVariable?: string
}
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

function variableName(token: string | undefined): string {
  if (!token || !/^[A-Zθ]$/u.test(token)) throw new CalcError('VARIABLE', 0)
  const name = casName(token)
  return name === 'e' || name === 'i' ? 'gc_' + name : name
}

const calculusArguments: Readonly<Record<string, readonly number[]>> = {
  'cas:d':[2,3], 'cas:∫':[2,3,4], 'cas:limit':[3,4], 'cas:Σ':[4], 'cas:Π':[4],
  'cas:taylor':[3,4], 'cas:deSolve':[3], 'cas:arcLen':[4],
}

function compileCalculus(token: string, args: readonly string[][], env: Environment): string {
  if (!calculusArguments[token].includes(args.length) || args.some(arg => !arg.length)) throw new CalcError('ARGUMENT', 0)
  const name = casCallNames[token.slice(4)]
  const singleVariable = (arg: readonly string[]) => {
    if (arg.length !== 1) throw new CalcError('VARIABLE', 0)
    return variableName(arg[0])
  }
  const variable = singleVariable(args[1])
  if (token === 'cas:deSolve') {
    const dependent = singleVariable(args[2])
    if (dependent === variable) throw new CalcError('VARIABLE', 0)
    const equations: string[] = []
    let rest = args[0]
    for (;;) {
      const and = split(rest, 'and')
      equations.push(compile(and < 0 ? rest : rest.slice(0, and), {...env, odeVariable:dependent}))
      if (and < 0) break
      rest = rest.slice(and + 1)
    }
    if (equations.length > 3) throw new CalcError('ARGUMENT', 0)
    const conditions = equations.length === 1 ? equations[0] : '[' + equations.join(',') + ']'
    return '(' + dependent + '=desolve(' + conditions + ',' + variable + ',' + dependent + '))'
  }

  const expression = compile(args[0], env)
  const options = args.slice(2).map(arg => compile(arg, env))
  if (token === 'cas:taylor') {
    const series = 'taylor(' + [expression, variable, options[0], options[1] ?? '0'].join(',') + ')'
    const polynomial = 'convert(' + series + ',polynom)'
    return 'ifte(is_polynomial(' + polynomial + ',' + variable + '),' + polynomial + ',quote(' + series + '))'
  }
  if (token === 'cas:limit' && options.length === 2) options[1] = 'sign(' + options[1] + ')'
  if (token === 'cas:d' && /^-\d+$/u.test(options[0] ?? '')) {
    const order = -Number(options[0])
    if (expression.length + order * ('integrate(,)'.length + variable.length) > 8192) throw new CalcError('MEMORY', 0)
    return 'integrate('.repeat(order) + expression + (',' + variable + ')').repeat(order)
  }
  if (token === 'cas:∫' && options.length < 2) {
    const constant = options[0] ?? (env.showConstant ? 'gc_integral_c' : undefined)
    const antiderivative = 'integrate(' + expression + ',' + variable + ')'
    return constant === undefined ? antiderivative : '(' + antiderivative + '+(' + constant + '))'
  }
  return name + '(' + [expression, variable, ...options].join(',') + ')'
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
    } else if (Object.hasOwn(calculusArguments, token)) {
      const tail = tokens.slice(i + 1)
      const end = split(tail, ')')
      append(compileCalculus(token, fields(end < 0 ? tail : tail.slice(0, end)), env), true, true)
      i += end < 0 ? tail.length : end + 1
    } else if (token === 'cas:∞') {
      // Giac distinguishes positive infinity from the unsigned infinity it returns for some divergent limits.
      append('(+infinity)', true, true)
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
      const id = variableName(token)
      const ode = id === env.odeVariable
      let primes = ''
      if (ode) {
        while (tokens[i+1] === '′' || tokens[i+1] === '″') primes += tokens[++i] === '′' ? "'" : "''"
        if (primes.length > 2) throw new CalcError('ARGUMENT', i)
      }
      if ((ode || env.functions.has(casName(token))) && tokens[i+1] === '(') {
        append(id + primes + '(', false, true); brackets.push(')'); i++
      } else append(id + primes, true, true)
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

export function compileCas(source: readonly string[], ans: string, functions: ReadonlySet<string>, mode: 'AUTO'|'EXACT'|'APPROX', showConstant = true): CasInput {
  const tokens = source.filter(token => token !== ' ')
  const env = { ans, functions, exact: mode === 'EXACT', showConstant }
  if (tokens[0] === 'cas:DelVar' || tokens[0] === 'DelVar') {
    return { expression: '0', remove: fields(tokens.slice(1)).map(field => {
      if (field.length !== 1) throw new CalcError('VARIABLE', 0)
      return variableName(field[0])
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
    assignment = variableName(left[0])
    if (left.length > 1) {
      if (left[1] !== '(' || left.at(-1) !== ')') throw new CalcError('SYNTAX', 0)
      parameters = fields(left.slice(2,-1)).map(field => {
        if (field.length !== 1) throw new CalcError('VARIABLE',0)
        return variableName(field[0])
      })
      if (parameters.length > 12 || new Set(parameters).size !== parameters.length) throw new CalcError('ARGUMENT', 0)
    }
    expressionTokens = input.slice(equals+1)
  } else if (arrow >= 0) {
    if (arrow !== tokens.length-2) throw new CalcError('SYNTAX', arrow)
    assignment = variableName(tokens[arrow+1])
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
    const name=variableName(target[0])
    const equation=compile(args[0],env)
    const guess=equals===1?','+compile(target.slice(2),env):''
    return {expression:'fsolve('+equation+','+name+guess+')',assignment,parameters,numericSolve:true}
  }
  if (['cas:solve','cas:cSolve','cas:Solve system'].includes(first)) {
    const tail = expressionTokens.slice(1, expressionTokens.at(-1) === ')' ? -1 : undefined)
    const target = fields(tail)[1]
    if (target?.length === 1) solutions = [variableName(target[0])]
    else if (target?.[0] === '{' && target.at(-1) === '}') solutions = fields(target.slice(1,-1)).map(field => {
      if (field.length !== 1) throw new CalcError('VARIABLE',0)
      return variableName(field[0])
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
