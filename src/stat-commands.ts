import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { asReal, D, matrixStrings, type Value } from './numbers'
import { isMatrixName } from './matrix-catalog'
import { requireMatrix } from './matrix-math'
import type { MatrixValues } from './matrix-state'
import { anova, fTest, goodnessOfFit, independence, oneMean, oneProportion, sample, slopeInference, twoMeans,
  twoProportions, type Alternative, type Sample, type TestOutput } from './stat-tests'
import { pairs, regression, summary, type Fit, type Measures } from './statistics'
import type { Modes } from './modes'
import { calcItems, testItems } from './stat-catalog'
import { isListName } from './tokens'

export interface StatField {
  key:string
  label:string
  kind:'number'|'list'|'equation'|'choice'|'matrix'|'matrixOrList'
  initial:string[]
  optional?:boolean
  choices?:readonly string[]
  visible?:'Data'|'Stats'
}
export interface StatCalculation extends TestOutput {
  fit?:Fit
  destination?:string
  lists?:Record<string,string[]>
  matrices?:MatrixValues
}

const list=(key:string,label:string,initial?:string,optional=false,visible?:StatField['visible']):StatField=>
  ({key,label,kind:'list',initial:initial?[initial]:[],optional,visible})
const number=(key:string,label:string,initial:string[]=[],optional=false,visible?:StatField['visible']):StatField=>
  ({key,label,kind:'number',initial,optional,visible})
const choice=(key:string,label:string,...choices:string[]):StatField=>({key,label,kind:'choice',choices,initial:[choices[0]]})
const level=number('confidence','C-Level',['.','9','5'])
const direction=(label:string)=>choice('alternative',label,'≠','<','>')
const source=choice('source','Inpt','Data','Stats')
const equation:StatField={key:'equation',label:'Store RegEQ',kind:'equation',initial:[],optional:true}
const xList=list('x','Xlist','L1'),yList=list('y','Ylist','L2'), freq=list('freq','FreqList',undefined,true)
const paired=[xList,yList,freq]
const sigma=number('sigma','σ'), sigma1=number('sigma1','σ1'),sigma2=number('sigma2','σ2')
const pooled=choice('pool','Pooled','No','Yes')

function sampleFields(index=''):StatField[] {
  return [list('data'+index,'List'+index,index==='2'?'L2':'L1',false,'Data'),
    list('frequency'+index,'Freq'+index,undefined,true,'Data'),
    number('mean'+index,'x̄'+index,[],false,'Stats'),number('sd'+index,'Sx'+index,[],false,'Stats'),number('n'+index,'n'+index,[],false,'Stats')]
}

export function statFields(command:string):readonly StatField[] {
  if(command==='1-Var Stats')return [list('x','List','L1'),freq]
  if(command==='2-Var Stats')return paired
  if(command==='Manual-Fit')return [equation]
  if(command==='QuickPlot & Fit-EQ')return [choice('model','Model','LinReg(ax+b)',...calcItems.slice(2,13).filter(name=>name!=='LinReg(ax+b)')),equation]
  if(command==='SinReg')return [xList,yList,number('iterations','Iterations',['3','0']),number('period','Period',[],true),equation]
  if((calcItems as readonly string[]).includes(command)) return [...paired,equation]
  if(command==='Z-Test'||command==='T-Test'||command==='ZInterval'||command==='TInterval') {
    const isZ=command.startsWith('Z'),test=command.endsWith('Test')
    return [source,...(test?[number('null','μ₀',['0'])]:[]),...(isZ?[sigma]:[]),
      ...sampleFields().filter(field=>!isZ||field.key!=='sd'),test?direction('μ vs μ₀'):level]
  }
  if(command.startsWith('2-Samp')&&!command.includes('FTest')) {
    const isZ=command.includes('Z'),test=command.endsWith('Test')
    return [source,...(isZ?[sigma1,sigma2]:[]),...[...sampleFields('1'),...sampleFields('2')].filter(field=>!isZ||!field.key.startsWith('sd')),
      test?direction('μ1 vs μ2'):level,...(isZ?[]:[pooled])]
  }
  if(command.startsWith('1-Prop')||command.startsWith('2-Prop')) {
    const one=command.startsWith('1'),test=command.endsWith('Test')
    const sizes=one?[number('success','x'),number('size','n')]:[number('success','x1'),number('size','n1'),number('success2','x2'),number('size2','n2')]
    return [...(one&&test?[number('null','p₀',['.','5'])]:[]),...sizes,test?direction(one?'p vs p₀':'p1 vs p2'):level]
  }
  if(command==='χ²-Test')return [
    {key:'observed',label:'Observed',kind:'matrixOrList',initial:['[A]']},
    {key:'expectedMatrix',label:'Expected',kind:'matrix',initial:['[B]']},
    number('rows','Rows',['2']),number('columns','Columns',['2']),list('save','Store expected','L2',true),
  ]
  if(command==='χ²GOF-Test')return [list('observed','Observed','L1'),list('expected','Expected','L2'),number('df','df',[],true)]
  if(command==='2-SampFTest')return [source,...sampleFields('1'),...sampleFields('2'),direction('σ1 vs σ2')]
  if(command.startsWith('LinRegT'))return [...paired,command==='LinRegTInt'?level:direction('β vs 0'),equation]
  if(command==='ANOVA')return Array.from({length:20},(_,i)=>list('group'+i,'List '+(i+1),i<2?'L'+(i+1):undefined,i>=2))
  return []
}

export function visibleStatFields(command:string,fields:readonly string[][]): {field:StatField;index:number}[] {
  const schema=statFields(command)
  if(command==='χ²-Test') {
    const value=fields[0]?.[0]
    const listMode=value!==undefined&&!isMatrixName(value)
    return schema.flatMap((field,index)=>index===0||(listMode?index>=2:index===1)?[{field,index}]:[])
  }
  const sourceIndex=schema.findIndex(field=>field.key==='source')
  const input=fields[sourceIndex]?.[0]??'Data'
  return schema.flatMap((field,index)=>!field.visible||field.visible===input?[{field,index}]:[])
}

export function hasStatDraw(command:string):boolean {
  return (testItems as readonly string[]).includes(command)&&!command.endsWith('Int')&&!command.endsWith('Interval')
}

export function runStat(command:string,fields:string[][],read:(input:string[])=>Value,modes:Modes):StatCalculation {
  const shown=visibleStatFields(command,fields)
  const entries=Object.fromEntries(shown.map(({field,index})=>[field.key,{...field,tokens:fields[index]??[]}]))
  const tokens=(key:string):string[]=>entries[key]?.tokens??[]
  const amount=(key:string,fallback?:Decimal):Decimal=>{
    const input=tokens(key)
    if(!input.length) {
      if(fallback!==undefined)return fallback
      throw new CalcError('ARGUMENT',0)
    }
    return asReal(read(input),0)
  }
  const list=(key:string,optional=false):string[]|undefined=>{
    const input=tokens(key)
    if(!input.length) {
      if(optional)return undefined
      throw new CalcError('ARGUMENT',0)
    }
    const values=read(input)
    if(!Array.isArray(values))throw new CalcError('DATA TYPE',0)
    return values.map(value=>asReal(value,0).toString())
  }
  const alternative:Alternative=tokens('alternative')[0]==='<'?-1:tokens('alternative')[0]==='>'?1:0
  const data=(key=''):Sample=>tokens('source')[0]==='Stats'
    ?{mean:amount('mean'+key),sd:amount('sd'+key,new D(0)),n:amount('n'+key)}
    :sample(list('data'+key)!,list('frequency'+key,true))
  const destination=tokens('equation').join('')||undefined
  if(destination&&!/^Y[0-9]$/u.test(destination))throw new CalcError('VARIABLE',0)
  if(command==='1-Var Stats'||command==='2-Var Stats') {
    return {values:summary(list('x')!,command==='2-Var Stats'?list('y'):undefined,list('freq',true))}
  }
  if((calcItems as readonly string[]).includes(command)) {
    const x=list('x')!,y=list('y')!,f=list('freq',true)
    const iterations=tokens('iterations').length?amount('iterations'):undefined
    if(iterations&&(!iterations.isInteger()||iterations.lt(1)||iterations.gt(1000)))throw new CalcError('DOMAIN',0)
    const fit=regression(command,pairs(x,y,f),{period:tokens('period').length?amount('period'):undefined,
      iterations:iterations?.toNumber(),degrees:modes.angle==='DEGREE'})
    let residuals=fit.residuals
    if(f) residuals=x.map((value,i)=>new D(y[i]).minus(fit.predict(new D(value))).toString())
    return {values:{...fit.values,...(modes.diagnostics==='ON'?fit.diagnostics:{})},fit,destination,lists:{'∟RESID':residuals}}
  }
  const confidence=tokens('confidence').length?amount('confidence'):undefined
  const options={alt:alternative,confidence}
  if(command==='Z-Test'||command==='T-Test'||command==='ZInterval'||command==='TInterval') {
    const isZ=command.startsWith('Z')
    return oneMean(isZ?'normal':'t',data(),{...options,sigma:isZ?amount('sigma'):undefined,null:amount('null',new D(0))})
  }
  if(command.startsWith('2-Samp')&&command!=='2-SampFTest') {
    const isZ=command.includes('Z')
    return twoMeans(isZ?'normal':'t',data('1'),data('2'),{...options,sigmas:isZ?[amount('sigma1'),amount('sigma2')]:undefined,pooled:tokens('pool')[0]==='Yes'})
  }
  if(command.startsWith('1-Prop'))return oneProportion([amount('success'),amount('size')],{...options,null:amount('null',new D('.5'))})
  if(command.startsWith('2-Prop'))return twoProportions([amount('success'),amount('size')],[amount('success2'),amount('size2')],options)
  if(command==='χ²-Test') {
    const observed=tokens('observed').join('')
    if(isMatrixName(observed)) {
      const target=tokens('expectedMatrix').join('')
      if(!isMatrixName(target))throw new CalcError('VARIABLE',0)
      if(observed===target)throw new CalcError('DUPLICATE',0)
      const rows=matrixStrings(requireMatrix(read([observed]),0)), width=rows[0].length
      const result=independence(rows.flat(),rows.length,width)
      const expected=rows.map((_,row)=>result.expected.slice(row*width,(row+1)*width))
      return {...result,matrices:{[target]:expected}}
    }
    const result=independence(list('observed')!,amount('rows').toNumber(),amount('columns').toNumber())
    const target=tokens('save').join('')
    if(target&&!isListName(target))throw new CalcError('VARIABLE',0)
    return {...result,lists:target?{[target]:result.expected}:undefined}
  }
  if(command==='χ²GOF-Test')return goodnessOfFit(list('observed')!,list('expected')!,tokens('df').length?amount('df'):undefined)
  if(command==='2-SampFTest')return fTest(data('1'),data('2'),alternative)
  if(command.startsWith('LinRegT')) {
    const dataset=pairs(list('x')!,list('y')!,list('freq',true))
    return {...slopeInference(dataset,options),fit:destination?regression('LinReg(a+bx)',dataset):undefined,destination}
  }
  if(command==='ANOVA')return anova(shown.flatMap(({field})=>{const group=list(field.key,true);return group?[group]:[]}))
  throw new CalcError('INVALID',0)
}

export function resultRows(values:Measures):[string,string][] {
  const list=Object.entries(values)
  if(list.some(([,value])=>!value.isFinite()))throw new CalcError('OVERFLOW',0)
  return list.map(([name,value])=>[name,value.toString()])
}
