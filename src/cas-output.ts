import { formatAnswer } from './format'
import type { Modes } from './modes'
import { isCasExpression } from './cas-state'

const realPattern = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u
export const casReal = (value: string | undefined): string | undefined => value && realPattern.test(value) ? value : undefined
const operatorPower: Readonly<Record<string,number>> = { or:1,and:2,'=':3,'!=':3,'<':3,'>':3,'<=':3,'>=':3,'+':4,'-':4,'*':5,'/':5,'^':7 }
const lex = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*|!=|<=|>=|\S/gu
type Node =
  | { kind:'value'; value:string }
  | { kind:'binary'; operator:string; left:Node; right:Node }
  | { kind:'unary'; operator:string; value:Node }
  | { kind:'group'; value:Node }
  | { kind:'call'; name:string; args:Node[] }
  | { kind:'list'; items:Node[] }

function read(input: string): Node {
  const tokens = input.match(lex) ?? []
  let cursor = 0
  function list(close: string): Node[] {
    if (tokens[cursor] === close) { cursor++; return [] }
    const values = [expression(1)]
    while (tokens[cursor] === ',') { cursor++; values.push(expression(1)) }
    if (tokens[cursor++] !== close) throw new Error('Invalid CAS output.')
    return values
  }
  function expression(min: number): Node {
    const token = tokens[cursor++]
    if (!token) throw new Error('Missing CAS output.')
    let left: Node
    if (token === '+') left = expression(6)
    else if (token === '-') left = { kind:'unary', operator:token, value:expression(6) }
    else if (token === '(') {
      left = { kind:'group', value:expression(1) }
      if (tokens[cursor++] !== ')') throw new Error('Invalid CAS parentheses.')
    } else if (token === '[') left = { kind:'list', items:list(']') }
    else if (tokens[cursor] === '(') { cursor++; left = { kind:'call', name:token, args:list(')') } }
    else left = { kind:'value', value:token }
    while (cursor < tokens.length && (operatorPower[tokens[cursor]] ?? 0) >= min) {
      const operator = tokens[cursor++]
      left = { kind:'binary', operator, left, right:expression(operatorPower[operator] + Number(operator !== '^')) }
    }
    return left
  }
  const result = expression(1)
  if (cursor !== tokens.length) throw new Error('Unexpected CAS output.')
  return result
}

function flat(node: Node): string {
  switch (node.kind) {
    case 'value': return node.value
    case 'binary': return flat(node.left) + ' ' + node.operator + ' ' + flat(node.right)
    case 'unary': return node.operator + flat(node.value)
    case 'group': return '('+flat(node.value)+')'
    case 'call': {
      const arg = node.args[0]
      if (node.name === 'exp' && node.args.length === 1) {
        if (arg.kind === 'value' && arg.value === '1') return 'e'
        return 'e^'+(arg.kind === 'value' || arg.kind === 'group' ? flat(arg) : '('+flat(arg)+')')
      }
      return node.name+'('+node.args.map(flat).join(',')+')'
    }
    case 'list': return '['+node.items.map(flat).join(',')+']'
  }
}
const symbols: Readonly<Record<string,string>> = {
  pi:'π', theta:'θ', gc_i:'i', gc_e:'e', infinity:'∞', gc_integral_c:'C', gc_ode_c:'C', c_0:'C₁', c_1:'C₂',
}
const ops: Readonly<Record<string,string>> = { '!=':'≠','<=':'≤','>=':'≥' }
function visual(node: Node): string[] {
  switch (node.kind) {
    case 'value': return [symbols[node.value] ?? node.value.replace(/^0\./u, '.')]
    case 'unary': return ['−', ...visual(node.value)]
    case 'group': return ['(', ...visual(node.value), ')']
    case 'list': return ['{', ...node.items.flatMap((item,i)=>[...(i?[',']:[]),...visual(item)]), '}']
    case 'call': {
      if (node.name === 'sqrt' && node.args.length === 1) return ['mp:sqrt', ...visual(node.args[0]), 'mp:end']
      if (node.name === 'exp' && node.args.length === 1) {
        const arg = node.args[0]
        return arg.kind === 'value' && arg.value === '1' ? ['e'] : ['e','mp:pow',...visual(arg),'mp:end']
      }
      return [node.name+'(', ...node.args.flatMap((item,i)=>[...(i?[',']:[]),...visual(item)]), ')']
    }
    case 'binary': {
      const ungroup = (item: Node) => visual(item.kind === 'group' ? item.value : item)
      if (node.operator === '/') return ['mp:frac', ...ungroup(node.left), 'mp:next', ...ungroup(node.right), 'mp:end']
      if (node.operator === '^') return [...visual(node.left), 'mp:pow', ...ungroup(node.right), 'mp:end']
      const implicit = node.operator === '*' && !(node.right.kind === 'value' && realPattern.test(node.right.value))
      const separator = node.operator === '*' ? '×' : node.operator === '-' ? '−' : ops[node.operator] ?? node.operator
      return [...visual(node.left), ...(implicit ? [] : [separator]), ...visual(node.right)]
    }
  }
}

export function casPresentation(value: string, modes: Modes, solutions?: readonly string[]): { shown:string; box:string[]; paste?:string } {
  const number = casReal(value)
  if (number && /[.eE]/u.test(number)) {
    const formatted = formatAnswer(number,modes)
    return { shown:formatted, box:[formatted], paste:value }
  }
  try {
    const result = read(value)
    let canonical = result
    if (result.kind === 'binary' && result.operator === '=' && result.right.kind === 'group')
      canonical = { ...result, right:result.right.value }
    if (solutions?.length) {
      if (result.kind === 'list' && !result.items.length) canonical = { kind:'value', value:'false' }
      else if (result.kind === 'list' || solutions.length === 1) {
        const candidates = result.kind === 'list' ? result.items : [result]
        const combine = (items:Node[], operator:string) => items.reduce((left,right)=>({kind:'binary',operator,left,right}))
        const rows = candidates.flatMap(candidate => {
          const parts = solutions.length === 1 ? [candidate] : candidate.kind === 'list' ? candidate.items : []
          if (parts.length !== solutions.length) return []
          return [combine(parts.map((right,i)=>({ kind:'binary', operator:'=', left:{kind:'value',value:solutions[i]}, right })), 'and')]
        })
        if (rows.length) canonical = combine(rows,'or')
      }
    }
    let shown = flat(canonical)
    if (solutions?.length && canonical !== result) shown = shown.replace(/\s*=\s*/gu,'=')
    else shown = shown.replace(/\s*([+*/^=-])\s*/gu,'$1')
    shown = shown.replace(/\b[A-Za-z_][A-Za-z_0-9]*\b/gu, token=>symbols[token]??token)
    const box = visual(canonical).map(token=>token === 'or'||token === 'and'?' '+token+' ':token)
    return { shown, box, ...(isCasExpression(value)?{paste:value}:{}) }
  } catch {
    return { shown:value, box:[value], ...(isCasExpression(value)?{paste:value}:{}) }
  }
}
