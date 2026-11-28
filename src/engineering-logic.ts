import { EngineeringInputError } from './engineering-circuits'

type Binary='and'|'or'|'xor'
type LogicNode={kind:'value';value:boolean}|{kind:'variable';name:string}|{kind:'not';operand:LogicNode}|
  {kind:Binary;left:LogicNode;right:LogicNode}
interface Term { bits:number; mask:number }

const operators:Readonly<Record<string,Binary>>={and:'and','&&':'and','∧':'and',or:'or','||':'or','∨':'or',xor:'xor','⊕':'xor'}
const precedence:Readonly<Record<Binary,number>>={or:1,xor:2,and:3}

function parse(source:string):{node:LogicNode; variables:string[]} {
  const tokens=[...source.matchAll(/\s+|[A-Za-z]+|&&|\|\||[01()!¬∧∨⊕]|./gsu)]
    .filter(match=>!/^\s/u.test(match[0]))
  const names=new Set<string>()
  let index=0
  const syntax=()=>new EngineeringInputError('Check the Boolean expression near character '+(1+(tokens[index]?.index??source.length))+'.')
  function atom():LogicNode {
    const token=tokens[index]?.[0].toLowerCase()
    if (token==='not'||token==='!'||token==='¬') {index++;return {kind:'not',operand:atom()}}
    if (token==='(') {
      index++
      const node=expression(1)
      if (tokens[index]?.[0]!==')') throw syntax()
      index++
      return node
    }
    if (token==='0'||token==='1'||token==='true'||token==='false') {
      index++
      return {kind:'value',value:token==='1'||token==='true'}
    }
    if (token&&/^[a-z]$/u.test(token)) {
      index++
      const name=token.toUpperCase()
      names.add(name)
      if (names.size>6) throw new EngineeringInputError('Use at most six Boolean variables.')
      return {kind:'variable',name}
    }
    throw syntax()
  }
  function expression(min:number):LogicNode {
    let left=atom()
    for (;;) {
      const token=tokens[index]?.[0].toLowerCase()??''
      const operator=Object.hasOwn(operators,token)?operators[token]:undefined
      if (!operator||precedence[operator]<min) return left
      index++
      const right=expression(precedence[operator]+1)
      left={kind:operator,left,right}
    }
  }
  const node=expression(1)
  if (index!==tokens.length) throw syntax()
  return {node,variables:[...names].sort()}
}

function evaluate(node:LogicNode,values:Readonly<Record<string,boolean>>):boolean {
  switch (node.kind) {
    case 'value': return node.value
    case 'variable': return values[node.name]
    case 'not': return !evaluate(node.operand,values)
    case 'and': return evaluate(node.left,values)&&evaluate(node.right,values)
    case 'or': return evaluate(node.left,values)||evaluate(node.right,values)
    case 'xor': return evaluate(node.left,values)!==evaluate(node.right,values)
  }
}

function primeImplicants(minterms:readonly number[],fullMask:number):Term[] {
  let terms=minterms.map(bits=>({bits,mask:fullMask}))
  const primes:Term[]=[]
  while (terms.length) {
    const next=new Map<string,Term>(),combined=new Set<number>()
    for (let a=0;a<terms.length;a++) for (let b=a+1;b<terms.length;b++) {
      const left=terms[a],right=terms[b],difference=left.bits^right.bits
      if (left.mask!==right.mask||!difference||(difference&(difference-1))) continue
      const mask=left.mask^difference,bits=left.bits&mask
      next.set(mask+':'+bits,{bits,mask})
      combined.add(a);combined.add(b)
    }
    primes.push(...terms.filter((_,index)=>!combined.has(index)))
    terms=[...next.values()]
  }
  return primes
}

function simplify(minterms:number[],variables:string[]):string {
  if (!minterms.length) return '0'
  if (minterms.length===2**variables.length) return '1'
  const implicants=primeImplicants(minterms,(1<<variables.length)-1)
  const products=implicants.map(term=>variables.flatMap((variable,index)=>{
    const bit=1<<(variables.length-index-1)
    return term.mask&bit ? [(term.bits&bit?'':'not ')+variable] : []
  }))
  const fits=implicants.map(term=>minterms.reduce((mask,minterm,index)=>
    (minterm&term.mask)===term.bits ? mask|(1n<<BigInt(index)) : mask,0n))
  const covering=minterms.map((_,index)=>fits.flatMap((mask,term)=>mask&(1n<<BigInt(index))?[term]:[]))
  const cache=new Map<bigint,number[]>([[0n,[]]])
  const cost=(indices:number[])=>indices.reduce((total,index)=>total+products[index].length,0)
  function cover(remaining:bigint):number[] {
    const known=cache.get(remaining)
    if (known) return known
    const possible=covering.reduce<number[]|undefined>((fewest,list,index)=>
      remaining&(1n<<BigInt(index))&&(!fewest||list.length<fewest.length)?list:fewest,undefined)!
    let best:number[]|undefined
    for (const index of possible) {
      const candidate=[index,...cover(remaining&~fits[index])]
      if (!best||candidate.length<best.length||candidate.length===best.length&&cost(candidate)<cost(best)) best=candidate
    }
    cache.set(remaining,best!)
    return best!
  }
  return cover((1n<<BigInt(minterms.length))-1n).map(index=>products[index].join(' and ')).sort().join(' or ')
}

export function booleanAnalysis(source:string) {
  const {node,variables}=parse(source)
  const minterms:number[]=[]
  const rows=Array.from({length:2**variables.length},(_,index)=>{
    const inputs=variables.map((_,bit)=>Boolean(index&(1<<(variables.length-bit-1))))
    const value=evaluate(node,Object.fromEntries(variables.map((name,bit)=>[name,inputs[bit]])))
    if (value) minterms.push(index)
    return {inputs,value}
  })
  return {variables,rows,simplified:simplify(minterms,variables)}
}
