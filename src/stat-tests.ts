import type Decimal from 'decimal.js'
import { quantile, tailProbability, type Distribution } from './distributions'
import { CalcError } from './errors'
import { moments } from './list-math'
import { D, one, zero } from './numbers'
import { weightedValues } from './stat-plots'
import { linear, type Measures, type Observation } from './statistics'

export type Alternative=-1|0|1
export interface TestCurve {kind:Distribution;parameter:Decimal[];stat:Decimal;side:Alternative;p:Decimal}
export interface TestOutput {values:Measures;curve?:TestCurve}
export interface Sample {mean:Decimal;sd:Decimal;n:Decimal}

const asDomain=(ok:boolean):void=>{if(!ok)throw new CalcError('DOMAIN',0)}
const sum=(items:readonly Decimal[]):Decimal=>items.reduce((acc,item)=>acc.plus(item),zero)

export function sample(data:readonly string[],weight?:readonly string[]):Sample {
  const report=moments(weightedValues(data,weight))
  return {mean:report.mean,sd:report.sample??zero,n:report.n}
}

function validateSample(value:Sample,min:number):void {
  asDomain(value.n.isInteger()&&value.n.gte(min)&&value.sd.gte(0))
}

function tests(kind:Distribution,stat:Decimal,parameter:Decimal[],side:Alternative,values:Measures):TestOutput {
  if(!stat.isFinite())throw new CalcError('DIVIDE BY 0',0)
  const tail=(direction:'left'|'right')=>tailProbability(kind,stat,parameter,direction)
  const p=side===0?D.min(1,D.min(tail('left'),tail('right')).times(2)):tail(side===-1?'left':'right')
  const label=({normal:'z',t:'t',chi:'χ²',f:'F'} as const)[kind]
  return {values:{[label]:stat,p,...values},curve:{kind,parameter,stat,side,p}}
}

function interval(kind:Distribution,difference:Decimal,error:Decimal,df:Decimal[],level:Decimal,values:Measures):TestOutput {
  asDomain(level.gt(0)&&level.lt(1))
  const half=quantile(kind,level.plus(1).div(2),df).times(error)
  return {values:{Lower:difference.minus(half),Upper:difference.plus(half),...values}}
}

export function oneMean(kind:'normal'|'t',data:Sample,options:{sigma?:Decimal;null?:Decimal;alt?:Alternative;confidence?:Decimal}):TestOutput {
  validateSample(data,kind==='normal'?1:2)
  const sd=options.sigma??data.sd
  asDomain(sd.gt(0))
  const error=sd.div(data.n.sqrt()), df=kind==='t'?[data.n.minus(1)]:[]
  const values={'x̄':data.mean,Sx:data.sd,n:data.n,...(df.length?{df:df[0]}:{})}
  if(options.confidence!==undefined)return interval(kind,data.mean,error,df,options.confidence,values)
  return tests(kind,data.mean.minus(options.null??0).div(error),df,options.alt??0,values)
}

export function twoMeans(kind:'normal'|'t',first:Sample,second:Sample,options:{sigmas?:[Decimal,Decimal];pooled?:boolean;alt?:Alternative;confidence?:Decimal}):TestOutput {
  validateSample(first,kind==='normal'?1:2);validateSample(second,kind==='normal'?1:2)
  const [a,b]=options.sigmas??[first.sd,second.sd]
  if(kind==='normal')asDomain(a.gt(0)&&b.gt(0))
  const aVar=a.pow(2).div(first.n),bVar=b.pow(2).div(second.n)
  let error=aVar.plus(bVar).sqrt(), df:Decimal[]=[]
  const difference=first.mean.minus(second.mean)
  const values:Measures={'x̄1':first.mean,'x̄2':second.mean,Sx1:first.sd,Sx2:second.sd,n1:first.n,n2:second.n}
  if(kind==='t') {
    if(options.pooled) {
      const degrees=first.n.plus(second.n).minus(2)
      const sp=a.pow(2).times(first.n.minus(1)).plus(b.pow(2).times(second.n.minus(1))).div(degrees).sqrt()
      error=sp.times(one.div(first.n).plus(one.div(second.n)).sqrt())
      df=[degrees];values.Sp=sp
    } else {
      df=[aVar.plus(bVar).pow(2).div(aVar.pow(2).div(first.n.minus(1)).plus(bVar.pow(2).div(second.n.minus(1))))]
    }
    values.df=df[0]
  }
  if(error.lte(0))throw new CalcError('DIVIDE BY 0',0)
  if(options.confidence!==undefined)return interval(kind,difference,error,df,options.confidence,values)
  return tests(kind,difference.div(error),df,options.alt??0,values)
}

type Counts=[Decimal,Decimal]
function proportion([count,n]:Counts):Decimal {
  asDomain(count.isInteger()&&n.isInteger()&&n.gt(0)&&count.gte(0)&&count.lte(n))
  return count.div(n)
}
const variance=(p:Decimal,n:Decimal)=>p.times(one.minus(p)).div(n)

export function oneProportion(data:Counts,options:{null?:Decimal;alt?:Alternative;confidence?:Decimal}):TestOutput {
  const p=proportion(data), [,n]=data
  const values={'p̂':p,n}
  if(options.confidence!==undefined)return interval('normal',p,variance(p,n).sqrt(),[],options.confidence,values)
  const prior=options.null??new D('.5')
  asDomain(prior.gt(0)&&prior.lt(1))
  return tests('normal',p.minus(prior).div(variance(prior,n).sqrt()),[],options.alt??0,values)
}

export function twoProportions(first:Counts,second:Counts,options:{alt?:Alternative;confidence?:Decimal}):TestOutput {
  const p1=proportion(first),p2=proportion(second),n1=first[1],n2=second[1]
  const difference=p1.minus(p2),values={'p̂1':p1,'p̂2':p2,n1,n2}
  if(options.confidence!==undefined)return interval('normal',difference,variance(p1,n1).plus(variance(p2,n2)).sqrt(),[],options.confidence,values)
  const pooled=first[0].plus(second[0]).div(n1.plus(n2))
  return tests('normal',difference.div(variance(pooled,n1).plus(variance(pooled,n2)).sqrt()),[],options.alt??0,{...values,'p̂':pooled})
}

function chiSquared(observed:readonly Decimal[],expected:readonly Decimal[],df:Decimal):TestOutput {
  if(observed.length!==expected.length)throw new CalcError('DIM MISMATCH',0)
  asDomain(df.isInteger()&&df.gt(0)&&observed.every(value=>value.gte(0))&&expected.every(value=>value.gt(0)))
  const statistic=sum(observed.map((value,i)=>value.minus(expected[i]).pow(2).div(expected[i])))
  return tests('chi',statistic,[df],1,{df})
}

export function goodnessOfFit(observed:readonly string[],expected:readonly string[],degrees?:Decimal):TestOutput {
  return chiSquared(observed.map(x=>new D(x)),expected.map(x=>new D(x)),degrees??new D(observed.length-1))
}

export function independence(observed:readonly string[],rows:number,columns:number):TestOutput & {expected:string[]} {
  if(!Number.isSafeInteger(rows)||!Number.isSafeInteger(columns)||rows<2||columns<2||observed.length!==rows*columns)
    throw new CalcError('INVALID DIM',0)
  const entries=observed.map(x=>new D(x))
  const rowSums=Array.from({length:rows},(_,i)=>sum(entries.slice(i*columns,(i+1)*columns)))
  const columnSums=Array.from({length:columns},(_,i)=>sum(entries.filter((_,index)=>index%columns===i)))
  const total=sum(rowSums)
  asDomain(total.gt(0))
  const expected=rowSums.flatMap(row=>columnSums.map(column=>row.times(column).div(total)))
  return {...chiSquared(entries,expected,new D(rows-1).times(columns-1)),expected:expected.map(String)}
}

export function fTest(first:Sample,second:Sample,alt:Alternative):TestOutput {
  validateSample(first,2);validateSample(second,2)
  asDomain(first.sd.gt(0)&&second.sd.gt(0))
  const df1=first.n.minus(1),df2=second.n.minus(1)
  return tests('f',first.sd.div(second.sd).pow(2),[df1,df2],alt,{df1,df2,Sx1:first.sd,Sx2:second.sd,n1:first.n,n2:second.n})
}

export function anova(groups:readonly (readonly string[])[]):TestOutput {
  if(groups.length<2)throw new CalcError('INVALID DIM',0)
  const subs=groups.map(group=>moments(weightedValues(group)))
  const n=sum(subs.map(group=>group.n)), grand=sum(subs.map(group=>group.sum)).div(n)
  const df1=new D(groups.length-1), df2=n.minus(groups.length)
  const totalWithin=sum(subs.map(group=>group.ss)), totalBetween=sum(subs.map(group=>group.mean.minus(grand).pow(2).times(group.n)))
  asDomain(df2.gt(0)&&totalWithin.gt(0))
  const msBetween=totalBetween.div(df1),msWithin=totalWithin.div(df2)
  return tests('f',msBetween.div(msWithin),[df1,df2],1,{'Factor df':df1,'Factor SS':totalBetween,'Factor MS':msBetween,
    'Error df':df2,'Error SS':totalWithin,'Error MS':msWithin})
}

export function slopeInference(data:readonly Observation[],options:{alt?:Alternative;confidence?:Decimal}):TestOutput {
  const fit=linear(data),df=fit.x.n.minus(2)
  if(df.lte(0))throw new CalcError('INVALID DIM',0)
  const ss=sum(data.map(point=>point.y.minus(fit.slope.times(point.x).plus(fit.intercept)).pow(2).times(point.w)))
  const se=ss.div(df).sqrt(), spread=se.div(fit.x.ss.sqrt())
  const values:Measures={a:fit.intercept,b:fit.slope,s:se,df,'r²':fit.r.pow(2),r:fit.r}
  if(options.confidence!==undefined)return interval('t',fit.slope,spread,[df],options.confidence,values)
  return tests('t',fit.slope.div(spread),[df],options.alt??0,values)
}
