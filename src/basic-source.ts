import { CalcError } from './errors'
import { END,isTemplate } from './templates'
import { isDmsSecond } from './tokens'

export interface Instruction {
  tokens:string[]
  line:number
  offset:number
  jump?:number
  opener?:number
}
export interface CompiledProgram {instructions:Instruction[];labels:Map<string,number>}

export class ProgramError extends CalcError {
  constructor(cause:CalcError,readonly nameOfProgram:string,readonly line:number,readonly cursor:number) {
    super(cause.code,cause.position)
  }
}

type Group={tokens:string[];start:number}
function parts(tokens:readonly string[],separator:string):Group[] {
  const groups:Group[]=[{tokens:[],start:0}]
  let quoted=false
  const stack:string[]=[]
  for(const [i,token] of tokens.entries()) {
    if(token==='"'&&(quoted||!isDmsSecond(tokens,i)))quoted=!quoted
    if(!quoted&&token===separator&&(separator===':'||!stack.length)) {
      groups.push({tokens:[],start:i+1});stack.length=0;continue
    }
    if(!quoted&&token===' '&&separator!==':')continue
    if(!quoted) {
      if(token===stack.at(-1))stack.pop()
      else if(isTemplate(token))stack.push(END)
      else if(token.endsWith('('))stack.push(')')
      else if(token==='{')stack.push('}')
      else if(token==='[')stack.push(']')
    }
    groups.at(-1)!.tokens.push(token)
  }
  return groups
}

export function argumentsOf(tokens:readonly string[],parenthesized=false):string[][] {
  let depth=0,quoted=false
  const trimmed=parenthesized&&tokens.at(-1)===')'&&tokens.every((token,i)=>{
    if(token==='"'&&(quoted||!isDmsSecond(tokens,i)))quoted=!quoted
    if(!quoted) {
      if(token.endsWith('('))depth++
      if(token===')')depth--
    }
    return i===tokens.length-1?!quoted&&depth===-1:depth>=0
  })?tokens.slice(0,-1):tokens
  if(!trimmed.length)return []
  return parts(trimmed,',').map(group=>group.tokens)
}

export function labelOf(tokens:readonly string[]):string {
  const label=tokens.filter(token=>token!==' ').join('')
  if(!/^[A-Zθ0-9]{1,2}$/u.test(label))throw new CalcError('LABEL',0)
  return label
}

export function compileProgram(name:string,body:readonly string[][]):CompiledProgram {
  const instructions=body.flatMap((line,index)=>parts(line,':').flatMap(group=>{
    const leading=group.tokens.findIndex(token=>token!==' ')
    if(leading<0)return []
    return [{tokens:group.tokens.slice(leading),line:index,offset:group.start+leading} satisfies Instruction]
  })) as Instruction[]
  const labels=new Map<string,number>()
  const blocks:{op:string;index:number;otherwise?:number}[]=[]
  const fail=(i:number,code:'SYNTAX'|'DUPLICATE'|'LABEL'='SYNTAX'):never=>{
    const item=instructions[i]
    throw new ProgramError(new CalcError(code,0),name,item.line,item.offset)
  }
  for(const [i,instruction] of instructions.entries()) {
    const op=instruction.tokens[0]
    if(op==='Lbl') {
      let label:string
      try {label=labelOf(instruction.tokens.slice(1))} catch {fail(i,'LABEL');break}
      if(labels.has(label))fail(i,'DUPLICATE')
      labels.set(label,i)
    } else if(op==='If') {
      if(instructions[i+1]?.tokens[0]==='Then')blocks.push({op,index:i})
      else instruction.jump=i+2
    } else if(op==='Then') {
      if(instructions[i-1]?.tokens[0]!=='If')fail(i)
    } else if(op==='Else') {
      const block=blocks.at(-1)
      if(!block||block.op!=='If'||block.otherwise!==undefined)fail(i)
      block!.otherwise=i
      instructions[block!.index].jump=i+1
    } else if(op==='For('||op==='While'||op==='Repeat')blocks.push({op,index:i})
    else if(op==='End') {
      const block=blocks.pop()
      if(!block)fail(i)
      const {index,otherwise}=block!
      const first=instructions[index]
      if(otherwise!==undefined)instructions[otherwise].jump=i+1
      else first.jump=i+1
      instruction.opener=index
    }
  }
  if(blocks.length)fail(blocks.at(-1)!.index)
  return {instructions,labels}
}
