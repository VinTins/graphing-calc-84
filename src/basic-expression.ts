import { argumentsOf } from './basic-source'
import type { CalculatorStore } from './calculator-state'
import { CalcError } from './errors'
import { formatAnswer } from './format'
import { GraphMath } from './graph-math'
import { evaluate,type Evaluation } from './math'
import { matrixCommands,matrixNames } from './matrix-catalog'
import { asReal,D,decode,type Value } from './numbers'
import { colorCommands,isStringLiteral,isStringName,stringLimit } from './program-commands'
import { functionNames,inputText,isToken } from './tokens'

type WorkingKey='memory'|'graph'|'matrix'|'stats'|'program'|'modes'
export type WorkingState={-readonly [K in WorkingKey]:CalculatorStore['state'][K]}
type BasicValue={text:string}|{result:Evaluation}
export type SpecialFunction=(name:string,arguments_:string[][])=>InstanceType<typeof D>|undefined

const specialTokens=['length(','inString(','expr(','pxl-Test(','sub(','eval(','getKey',...colorCommands]
export function needsBasicExpression(tokens:readonly string[],stringAns?:string):boolean {
  return tokens.some(token=>token==='"'||isStringLiteral(token)||isStringName(token)||
    (token==='Ans'&&stringAns!==undefined)||specialTokens.includes(token))
}

const literal=(tokens:readonly string[]):string=>inputText(tokens).replace(/⁻/gu,'−')
const numericTokens=(value:InstanceType<typeof D>):string[]=>Array.from(value.toString().replace('e+','e'),char=>char==='e'?'EE':char==='-'?'neg':char)
const wrapped=(number:InstanceType<typeof D>):string[]=>['(',...numericTokens(number),')']
const int=(data:InstanceType<typeof D>,minimum:number,maximum:number):number=>{
  if(!data.isInteger()||data.lt(minimum)||data.gt(maximum))throw new CalcError('DOMAIN',0)
  return data.toNumber()
}

export function applyBasicNumber(state:WorkingState,result:Evaluation):void {
  const {memory,stats,matrix,program}=state
  const seed=result.seed??memory.seed
  state.memory=result.done?{...memory,...(seed?{seed}:{})}:{
    ans:result.value,variables:result.target?{...memory.variables,[result.target]:result.value}:memory.variables,
    ...(seed?{seed}:{}),...(result.presentation?{ansPresentation:result.presentation}:{}),
  }
  if(program.stringAns!==undefined&&!result.done)state.program={...program,stringAns:undefined}
  if(result.list||result.lists)state.stats={...stats,lists:{...stats.lists,...result.lists,
    ...(result.list?{[result.list.name]:result.list.values}:{})}}
  if(result.matrices)state.matrix={...matrix,values:{...matrix.values,...result.matrices}}
}

function maskQuoted(tokens:readonly string[]):boolean[] {
  let inside=false
  return tokens.map(token=>{
    if(token==='"') {inside=!inside;return true}
    return inside
  })
}

function outside(tokens:readonly string[],match:(token:string)=>boolean):number {
  const masked=maskQuoted(tokens)
  let depth=0
  return tokens.findIndex((token,i)=>{
    if(masked[i])return false
    if(depth===0&&match(token))return true
    if(token.endsWith('(')||token==='{'||token==='['||token.startsWith('mp:')&&token!=='mp:end'&&token!=='mp:next')depth++
    if(token===')'||token==='}'||token===']'||token==='mp:end')depth--
    return false
  })
}

const printedNameTokens=[...matrixNames,...matrixCommands,...functionNames.map(name=>name+'('),'Ans','EE','Str0','Str1','Str2','Str3','Str4','Str5','Str6','Str7','Str8','Str9']
  .sort((a,b)=>b.length-a.length)

export function tokenizeBasicExpression(text:string):string[] {
  const result:string[]=[]
  for(let i=0;i<text.length;) {
    const remainder=text.slice(i)
    const name=printedNameTokens.find(name=>remainder.startsWith(name))??(/^L[1-6]/u.exec(remainder)?.[0])
    if(name) {result.push(name);i+=name.length;continue}
    const char=text[i++]
    if(char===' ')continue
    const previous=result.at(-1)
    const negated=(char==='-'||char==='−')&&(!previous||previous.endsWith('(')||['+','-','×','÷','^',',','[','{','EE'].includes(previous))
    const token=negated?'neg':char==='−'?'-':char==='*'?'×':char==='/'?'÷':char
    if(!isToken(token))throw new CalcError('SYNTAX',i-1)
    result.push(token)
  }
  return result
}

export class BasicExpression {
  constructor(private readonly state:WorkingState,private readonly readKey:()=>number=()=>0,
    private readonly special:SpecialFunction=()=>undefined,private readonly classic=true){}

  private numeric(tokens:readonly string[]):Evaluation {
    const {memory,matrix,stats,modes,graph}=this.state
    const env={...memory,matrices:matrix.values,lists:stats.lists}
    const expanded=this.specialTokens(tokens)
    if(this.state.program.stringAns!==undefined&&expanded.includes('Ans'))throw new CalcError('DATA TYPE',tokens.indexOf('Ans'))
    const result=evaluate(expanded,env,this.classic?{...modes,entry:'CLASSIC'}:modes,new GraphMath(graph,modes,env).reference)
    if(result.seed&&result.seed!==memory.seed)this.state.memory={...memory,seed:result.seed}
    return result
  }

  private specialTokens(tokens:readonly string[]):string[] {
    const result:string[]=[]
    for(let i=0;i<tokens.length;i++) {
      const token=tokens[i],color=colorCommands.indexOf(token as typeof colorCommands[number])
      if(token==='getKey')result.push(...wrapped(new D(this.readKey())))
      else if(color>=0)result.push(...wrapped(new D(color+10)))
      else if(['length(','inString(','expr(','pxl-Test('].includes(token)) {
        let depth=1,quoted=false,end=i+1
        for(;end<tokens.length;end++) {
          const item=tokens[end]
          if(item==='"')quoted=!quoted
          if(quoted)continue
          if(item.endsWith('('))depth++
          else if(item===')'&&--depth===0)break
        }
        const args=argumentsOf(tokens.slice(i+1,end))
        const value=this.functionValue(token,args)
        result.push(...wrapped(value));i=end
      } else result.push(token)
    }
    return result
  }

  private functionValue(token:string,args:string[][]):InstanceType<typeof D> {
    if(token==='length(') {
      if(args.length!==1)throw new CalcError('ARGUMENT',0)
      return new D(this.string(args[0]).length)
    }
    if(token==='inString(') {
      if(args.length<2||args.length>3)throw new CalcError('ARGUMENT',0)
      const text=this.string(args[0]), needle=this.string(args[1]),start=args[2]?int(this.real(args[2]),1,stringLimit):1
      return new D(text.indexOf(needle,start-1)+1)
    }
    if(token==='expr(') {
      if(args.length!==1)throw new CalcError('ARGUMENT',0)
      return this.real(tokenizeBasicExpression(this.string(args[0])))
    }
    const value=this.special(token,args)
    if(value===undefined)throw new CalcError('INVALID',0)
    return value
  }

  private stringCandidate(tokens:readonly string[]):boolean {
    const first=tokens[0]
    if(first==='"'||first==='sub('||first==='eval('||isStringName(first)||isStringLiteral(first))return true
    return first==='Ans'&&this.state.program.stringAns!==undefined
  }

  private string(tokens:readonly string[]):string {
    const first=tokens[0]
    const sum=outside(tokens,token=>token==='+')
    if(sum>=0)return this.string(tokens.slice(0,sum))+this.string(tokens.slice(sum+1))
    if(isStringLiteral(first)&&tokens.length===1)return first.slice(7)
    if(first==='"') {
      const end=tokens.indexOf('"',1)
      if(end>=0&&end!==tokens.length-1)throw new CalcError('SYNTAX',end+1)
      return literal(tokens.slice(1,end>=0?end:undefined))
    }
    if(first==='sub('||first==='eval(') {
      const args=argumentsOf(tokens.slice(1),true)
      if(first==='eval(') {
        if(args.length!==1)throw new CalcError('ARGUMENT',0)
        return this.real(args[0]).toSignificantDigits(8).toString()
      }
      if(args.length!==3)throw new CalcError('ARGUMENT',0)
      const data=this.string(args[0]),start=int(this.real(args[1]),1,data.length),length=int(this.real(args[2]),0,data.length)
      if(start-1+length>data.length)throw new CalcError('DOMAIN',0)
      return data.slice(start-1,start-1+length)
    }
    if(isStringName(first)&&tokens.length===1) {
      const text=this.state.program.strings[first]
      if(text===undefined)throw new CalcError('UNDEFINED',0)
      return text
    }
    if(first==='Ans'&&tokens.length===1&&this.state.program.stringAns!==undefined)return this.state.program.stringAns
    throw new CalcError('DATA TYPE',0)
  }

  read(tokens:readonly string[]):BasicValue {
    const masked=maskQuoted(tokens)
    const compact=tokens.filter((token,i)=>token!==' '||masked[i])
    const compare=outside(compact,token=>token==='='||token==='≠')
    if(compare>=0&&(this.stringCandidate(compact)||this.stringCandidate(compact.slice(compare+1)))) {
      const equal=this.string(compact.slice(0,compare))===this.string(compact.slice(compare+1))
      return {result:{value:String(Number(compact[compare]==='='?equal:!equal))}}
    }
    if(this.stringCandidate(compact))return {text:this.string(compact)}
    return {result:this.numeric(compact)}
  }

  real(tokens:readonly string[]):InstanceType<typeof D> {
    return asReal(this.numericValue(tokens),0)
  }

  numericValue(tokens:readonly string[]):Value {
    const value=this.read(tokens)
    if('text' in value||value.result.done)throw new CalcError('DATA TYPE',0)
    return decode(value.result.value)
  }

  display(tokens:readonly string[]):string {
    const value=this.read(tokens)
    return 'text' in value?value.text:formatAnswer(value.result.value,this.state.modes,value.result.presentation)
  }

  evaluate(tokens:readonly string[]):BasicValue {
    const arrow=outside(tokens,token=>token==='→')
    if(arrow>=0&&isStringName(tokens[arrow+1])) {
      if(arrow!==tokens.length-2)throw new CalcError('SYNTAX',arrow+2)
      const text=this.string(tokens.slice(0,arrow))
      this.storeString(tokens[arrow+1],text)
      return {text}
    }
    const value=this.read(tokens)
    if('text' in value) {
      if(value.text.length>stringLimit)throw new CalcError('MEMORY',0)
      this.state.program={...this.state.program,stringAns:value.text}
    }
    return value
  }

  assign(tokens:readonly string[]):void {
    const value=this.evaluate(tokens)
    if('result' in value)applyBasicNumber(this.state,value.result)
  }

  storeString(name:string,value:string):void {
    if(value.length>stringLimit)throw new CalcError('MEMORY',0)
    const program=this.state.program
    this.state.program={...program,strings:{...program.strings,[name]:value},stringAns:value}
  }

  input(tokens:readonly string[],target:string):void {
    if(isStringName(target)) {
      const text=tokens[0]==='"'?this.string(tokens):literal(tokens)
      this.storeString(target,text)
    } else applyBasicNumber(this.state,this.numeric([...tokens,'→',target]))
  }
}
