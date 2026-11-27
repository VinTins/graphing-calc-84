import Decimal from 'decimal.js'
import { CalcError } from './errors'
import { asReal, D, real, type Value } from './numbers'

// Guard digits keep complementary tails and the inverse CDF accurate before calculator rounding.
const Wide=Decimal.clone({precision:30,rounding:Decimal.ROUND_HALF_UP})
const tiny=new Wide('1e-55')
const tolerance=new Wide('1e-25')
const halfLog2Pi=new Wide('.918938533204672741780329736406')
const bernoulli: [number,number][]=[[1,12],[-1,360],[1,1260],[-1,1680],[1,1188],[-691,360360],[1,156],[-3617,122400],[43867,244188],[-174611,125400]]
const bounded=(value:Decimal)=>Wide.max(0,Wide.min(1,value))
const inverseOf=(value:Decimal)=>new Wide(1).div(value)
const gammaCache=new Map<string,Decimal>()

function logGamma(input:Decimal):Decimal {
  const key=input.toString()
  const cached=gammaCache.get(key)
  if(cached!==undefined)return cached
  let x=new Wide(input), correction=new Wide(0)
  while (x.lt(20)) {correction=correction.plus(x.ln());x=x.plus(1)}
  const power=x.pow(-2)
  let term=inverseOf(x), sum=new Wide(0)
  for (const [n,d] of bernoulli) {sum=sum.plus(term.times(n).div(d));term=term.times(power)}
  const result=x.minus('.5').times(x.ln()).minus(x).plus(halfLog2Pi).plus(sum).minus(correction)
  if(gammaCache.size>=256) gammaCache.clear()
  gammaCache.set(key,result)
  return result
}

function gammaTails(a:Decimal,x:Decimal):[Decimal,Decimal] {
  if (x.lte(0)) return [new Wide(0),new Wide(1)]
  if (x.gt(a.times(100).plus(250))) return [new Wide(1),new Wide(0)]
  const factor=x.ln().times(a).minus(x).minus(logGamma(a)).exp()
  if (x.lt(a.plus(1))) {
    let term=new Wide(1).div(a), sum=term
    for (let i=1;i<=15000;i++) {
      term=term.times(x).div(a.plus(i))
      sum=sum.plus(term)
      if (term.abs().lte(sum.abs().times(tolerance))) break
      if (i===15000) throw new CalcError('ITERATIONS',0)
    }
    const p=bounded(factor.times(sum))
    return [p,new Wide(1).minus(p)]
  }
  let b=x.plus(1).minus(a), c=inverseOf(tiny), d=inverseOf(b), h=d
  for (let i=1;i<=15000;i++) {
    const an=a.minus(i).times(i)
    b=b.plus(2)
    d=inverseOf(nonzero(b.plus(an.times(d))))
    c=nonzero(b.plus(an.div(c)))
    const delta=d.times(c)
    h=h.times(delta)
    if (delta.minus(1).abs().lte(tolerance)) break
    if (i===15000) throw new CalcError('ITERATIONS',0)
  }
  const q=bounded(factor.times(h))
  return [new Wide(1).minus(q),q]
}

function nonzero(x:Decimal):Decimal {return x.abs().lt(tiny)?(x.isNeg()?tiny.neg():tiny):x}

function betaFraction(a:Decimal,b:Decimal,x:Decimal):Decimal {
  let c=new Wide(1), d=inverseOf(nonzero(new Wide(1).minus(a.plus(b).times(x).div(a.plus(1))))), h=d
  for (let m=1;m<=5000;m++) {
    const two=2*m
    let part=b.minus(m).times(m).times(x).div(a.plus(two-1).times(a.plus(two)))
    d=inverseOf(nonzero(new Wide(1).plus(part.times(d))))
    c=nonzero(new Wide(1).plus(part.div(c)))
    h=h.times(d).times(c)
    part=a.plus(m).times(a.plus(b).plus(m)).times(x).neg().div(a.plus(two).times(a.plus(two+1)))
    d=inverseOf(nonzero(new Wide(1).plus(part.times(d))))
    c=nonzero(new Wide(1).plus(part.div(c)))
    const delta=d.times(c)
    h=h.times(delta)
    if (delta.minus(1).abs().lte(tolerance)) return h
  }
  throw new CalcError('ITERATIONS',0)
}

function beta(x:Decimal,a:Decimal,b:Decimal):Decimal {
  if (x.lte(0)) return new Wide(0)
  if (x.gte(1)) return new Wide(1)
  const opposite=new Wide(1).minus(x)
  const factor=logGamma(a.plus(b)).minus(logGamma(a)).minus(logGamma(b)).plus(x.ln().times(a)).plus(opposite.ln().times(b)).exp()
  if (x.lt(a.plus(1).div(a.plus(b).plus(2)))) return bounded(factor.times(betaFraction(a,b,x)).div(a))
  return bounded(new Wide(1).minus(factor.times(betaFraction(b,a,opposite)).div(b)))
}

export type Distribution = 'normal'|'t'|'chi'|'f'
const allowed=(condition:boolean,at=0):void=>{if(!condition)throw new CalcError('DOMAIN',at)}

function tails(kind:Distribution,raw:Decimal,params:readonly Decimal[]):[Decimal,Decimal] {
  const x=new Wide(raw), [a,b]=params.map(value=>new Wide(value))
  if (kind==='normal') {
    const z=x.minus(a??0).div(b??1)
    const half=gammaTails(new Wide('.5'),z.pow(2).div(2))[1].div(2)
    return z.isNeg()?[half,new Wide(1).minus(half)]:[new Wide(1).minus(half),half]
  }
  if (kind==='t') {
    const half=beta(a.div(a.plus(x.pow(2))),a.div(2),new Wide('.5')).div(2)
    return x.isNeg()?[half,new Wide(1).minus(half)]:[new Wide(1).minus(half),half]
  }
  if (kind==='chi') return gammaTails(a.div(2),x.div(2))
  if (x.lte(0)) return [new Wide(0),new Wide(1)]
  const ratio=x.times(a).div(b)
  return [beta(ratio.div(ratio.plus(1)),a.div(2),b.div(2)),beta(inverseOf(ratio.plus(1)),b.div(2),a.div(2))]
}

function density(kind:Distribution,raw:Decimal,params:readonly Decimal[]):Decimal {
  const x=new Wide(raw), [a,b]=params.map(value=>new Wide(value))
  if (kind==='normal') {
    const sigma=b??new Wide(1)
    return x.minus(a??0).div(sigma).pow(2).div(-2).minus(halfLog2Pi).exp().div(sigma)
  }
  if (kind==='t') return logGamma(a.plus(1).div(2)).minus(logGamma(a.div(2))).minus(a.ln().div(2))
    .minus(halfLog2Pi).plus(new Wide(2).ln().div(2)).minus(x.pow(2).div(a).plus(1).ln().times(a.plus(1).div(2))).exp()
  if (x.lte(0)) {
    if (x.isNeg()||a.gt(2)) return new Wide(0)
    if (a.eq(2)) return new Wide(kind==='chi'?'.5':'1')
    throw new CalcError('DOMAIN',0)
  }
  const alpha=a.div(2)
  if (kind==='chi') return x.ln().times(alpha.minus(1)).minus(x.div(2)).minus(new Wide(2).ln().times(alpha)).minus(logGamma(alpha)).exp()
  const betaShape=b.div(2), ratio=a.div(b)
  return logGamma(alpha.plus(betaShape)).minus(logGamma(alpha)).minus(logGamma(betaShape)).plus(alpha.times(ratio.ln()))
    .plus(alpha.minus(1).times(x.ln())).minus(alpha.plus(betaShape).times(x.times(ratio).plus(1).ln())).exp()
}

const normalA=['-39.69683028665376','220.9460984245205','-275.9285104469687','138.3577518672690','-30.66479806614716','2.506628277459239']
const normalB=['-54.47609879822406','161.5858368580409','-155.6989798598866','66.80131188771972','-13.28068155288572','1']
const normalC=['-.007784894002430293','-.3223964580411365','-2.400758277161838','-2.549732539343734','4.374664141464968','2.938163982698783']
const normalD=['.007784695709041462','.3224671290700398','2.445134137142996','3.754408661907416','1']
function polynomial(coefficients:readonly string[],x:Decimal):Decimal {
  return coefficients.reduce((total,coef)=>total.times(x).plus(coef),new Wide(0))
}
function inverseNormal(p:Decimal):Decimal {
  if (p.eq('.5')) return new Wide(0)
  const right=p.gt('.5'), small=right?new Wide(1).minus(p):p
  let x:Decimal
  if (small.lt('.02425')) {
    const q=small.ln().times(-2).sqrt()
    x=polynomial(normalC,q).div(polynomial(normalD,q))
  } else {
    const q=small.minus('.5'), r=q.pow(2)
    x=polynomial(normalA,r).times(q).div(polynomial(normalB,r))
  }
  for(let i=0;i<2;i++) x=x.minus(tails('normal',x,[])[0].minus(small).div(density('normal',x,[])))
  return right?x.neg():x
}

function inverse(kind:Distribution,raw:Decimal,params:readonly Decimal[]):Decimal {
  allowed(raw.gt(0)&&raw.lt(1))
  const p=new Wide(raw)
  if (kind==='normal') return inverseNormal(p)
  const right=p.gt('.5')
  const tail=right?new Wide(1).minus(p):p
  return inverseTail(kind,tail,params,right)
}

function inverseTail(kind:Distribution,tail:Decimal,params:readonly Decimal[],right:boolean):Decimal {
  const beyond=(x:Decimal)=>right?tails(kind,x,params)[1].lt(tail):tails(kind,x,params)[0].gt(tail)
  let lo=new Wide(kind==='chi'||kind==='f'?0:-1),hi=new Wide(1)
  while (lo.lt(0)&&beyond(lo)) {
    if(lo.lt('-1e99'))throw new CalcError('OVERFLOW',0)
    lo=lo.times(2)
  }
  while (!beyond(hi)) {
    if(hi.gt('1e99'))throw new CalcError('OVERFLOW',0)
    hi=hi.times(2)
  }
  for (let j=0;j<175;j++) {
    const mid=lo.plus(hi).div(2)
    if (beyond(mid)) hi=mid
    else lo=mid
    if (hi.minus(lo).abs().lt(Wide.max(1,mid.abs()).times('1e-22'))) break
  }
  const x=lo.plus(hi).div(2)
  return x.abs().lt('1e-20')?new Wide(0):x
}

const rounded=(x:Decimal):Decimal=>new D(x.toSignificantDigits(14).toString())
export const tailProbability=(kind:Distribution,x:Decimal,params:readonly Decimal[],side:'left'|'right'):Decimal=>
  rounded(tails(kind,x,params)[side==='left'?0:1])
export const quantile=(kind:Distribution,p:Decimal,params:readonly Decimal[]=[]):Decimal=>rounded(inverse(kind,p,params))
export const fUpperQuantile=(p:Decimal,params:readonly Decimal[]):Decimal=>rounded(inverseTail('f',new Wide(p),params,true))
export const distributionDensity=(kind:Distribution,x:Decimal,params:readonly Decimal[]):Decimal=>rounded(density(kind,x,params))

export const distributionFields = {
  normalpdf:['x','μ','σ'], normalcdf:['Lower','Upper','μ','σ'], invNorm:['Area','μ','σ','Tail'], invT:['Area','df'],
  tpdf:['x','df'],tcdf:['Lower','Upper','df'],'χ²pdf':['x','df'],'χ²cdf':['Lower','Upper','df'],
  Fpdf:['x','Numerator df','Denominator df'],Fcdf:['Lower','Upper','Numerator df','Denominator df'],
  binompdf:['trials','p','x'],binomcdf:['trials','p','x'],poissonpdf:['μ','x'],poissoncdf:['μ','x'],
  geometpdf:['p','x'],geometcdf:['p','x'],invBinom:['Area','trials','p'],
  ShadeNorm:['Lower','Upper','μ','σ'],Shade_t:['Lower','Upper','df'],'Shadeχ²':['Lower','Upper','df'],ShadeF:['Lower','Upper','Numerator df','Denominator df'],
} as const
export type DistributionCommand=keyof typeof distributionFields
export const isDistribution=(name:string):name is DistributionCommand=>Object.hasOwn(distributionFields,name)
export const distributionCommands=Object.keys(distributionFields) as DistributionCommand[]

const continuous: Partial<Record<DistributionCommand,Distribution>> = {
  normalpdf:'normal',normalcdf:'normal',tpdf:'t',tcdf:'t','χ²pdf':'chi','χ²cdf':'chi',Fpdf:'f',Fcdf:'f',
  ShadeNorm:'normal',Shade_t:'t','Shadeχ²':'chi',ShadeF:'f',
}
export const shadeKind=(name:string):Distribution|undefined=>name.startsWith('Shade')?continuous[name as DistributionCommand]:undefined
export function shadeSpec(command:{function:string;arguments:readonly string[]}) {
  const kind=shadeKind(command.function)
  if(!kind)return undefined
  const [lower,upper,...rest]=command.arguments.map(value=>new D(value))
  const length=kind==='chi'||kind==='t'?1:2
  const parameters=rest.slice(0,length)
  return {kind,lower,upper,parameters,color:rest[length]?.toNumber()}
}

export function shadeWindow(command:{function:string;arguments:readonly string[]}) {
  const spec=shadeSpec(command)
  if(!spec)throw new CalcError('ARGUMENT',0)
  const {kind,parameters,lower,upper}=spec
  const center=kind==='normal'?parameters[0]??new D(0):new D(0)
  const scale=kind==='normal'?parameters[1]??new D(1):new D(1)
  let xMin=kind==='normal'?center.minus(scale.times(4)):kind==='t'?quantile('t',new D('.005'),parameters):new D(0)
  let xMax=kind==='normal'?center.plus(scale.times(4)):quantile(kind,new D('.995'),parameters)
  const span=xMax.minus(xMin)
  if(lower.gt(xMin.minus(span))&&lower.lt(xMin))xMin=lower.minus(span.div(12))
  if(upper.lt(xMax.plus(span))&&upper.gt(xMax))xMax=upper.plus(span.div(12))
  let peak=new D(0)
  for(let i=1;i<48;i++) {
    const x=xMin.plus(xMax.minus(xMin).times(i).div(48))
    peak=D.max(peak,distributionDensity(kind,x,parameters))
  }
  if(peak.lte(0)) peak=new D(1)
  return {Xmin:xMin.toString(),Xmax:xMax.toString(),Xscl:xMax.minus(xMin).div(8).toString(),
    Ymin:peak.times('-.08').toString(),Ymax:peak.times('1.2').toString(),Yscl:peak.div(4).toString()}
}
const range = (lo:Decimal,hi:Decimal,kind:Distribution,params:Decimal[]):Decimal=>{
  allowed(hi.gte(lo))
  const [lower,upperTail]=tails(kind,lo,params)
  const [upper,endTail]=tails(kind,hi,params)
  return bounded(lower.gt('.5')?upperTail.minus(endTail):upper.minus(lower))
}

function binomial(n:Decimal,p:Decimal,x:Decimal,cumulative:boolean):Decimal {
  const k=x.floor()
  if (k.lt(0)||(!cumulative&&k.gt(n)))return new Wide(0)
  if (cumulative&&k.gte(n))return new Wide(1)
  if (p.isZero()||p.eq(1))return new Wide(p.isZero()?(cumulative||k.isZero()?1:0):k.eq(n)?1:0)
  const q=new Wide(1).minus(p)
  if (cumulative) return beta(q,n.minus(k),k.plus(1))
  return logGamma(n.plus(1)).minus(logGamma(k.plus(1))).minus(logGamma(n.minus(k).plus(1)))
    .plus(k.times(p.ln())).plus(n.minus(k).times(q.ln())).exp()
}

function scalarDistribution(name:DistributionCommand,values:readonly Decimal[],at:number):Decimal|Decimal[] {
  const args=values.map(value=>new Wide(value)), [a,b,c,d]=args
  const kind=continuous[name]
  if (kind) {
    const isRange=name.endsWith('cdf')||name.startsWith('Shade')
    const start=isRange?2:1
    const params=args.slice(start,start+(kind==='normal'||kind==='f'?2:1))
    if (kind==='normal') allowed((params[1]??new Wide(1)).gt(0),at)
    else allowed(params.every(value=>value.gt(0)),at)
    return isRange?range(a,b,kind,params):density(kind,a,params)
  }
  if (name==='invNorm'||name==='invT') {
    if(name==='invT') {allowed(b.gt(0),at);return inverse('t',a,[b])}
    const sigma=c??new Wide(1)
    const tail=d??new Wide(-1)
    allowed(sigma.gt(0)&&[-1,0,1].some(side=>tail.eq(side)),at)
    const p=tail.eq(1)?new Wide(1).minus(a):tail.isZero()?a.plus(1).div(2):a
    allowed(a.gt(0)&&a.lt(1),at)
    const q=inverse('normal',p,[]).times(sigma)
    const mean=b??new Wide(0)
    return tail.isZero()?[mean.minus(q),mean.plus(q)]:q.plus(mean)
  }
  if (name==='binompdf'||name==='binomcdf'||name==='invBinom') {
    const n=name==='invBinom'?b:a, p=name==='invBinom'?c:b
    allowed(n.isInteger()&&n.gte(0)&&n.lte('1e12')&&p.gte(0)&&p.lte(1),at)
    if (name==='invBinom') {
      allowed(a.gte(0)&&a.lte(1),at)
      let lo=new Wide(0),hi=n
      while(lo.lt(hi)) {
        const mid=lo.plus(hi).div(2).floor()
        if (binomial(n,p,mid,true).lt(a)) lo=mid.plus(1)
        else hi=mid
      }
      return lo
    }
    if (c===undefined) {
      if (n.gte(999)) throw new CalcError('INVALID DIM',at)
      return Array.from({length:n.toNumber()+1},(_,k)=>binomial(n,p,new Wide(k),name==='binomcdf'))
    }
    allowed(name==='binomcdf'||c.isInteger(),at)
    return binomial(n,p,c,name==='binomcdf')
  }
  if (name.startsWith('poisson')) {
    allowed(a.gt(0)&&(name==='poissoncdf'||b.isInteger()),at)
    return b.lt(0)?new Wide(0):name==='poissoncdf'?gammaTails(b.floor().plus(1),a)[1]:b.times(a.ln()).minus(a).minus(logGamma(b.plus(1))).exp()
  }
  allowed(a.gte(0)&&a.lte(1)&&(name==='geometcdf'||b.isInteger()),at)
  if (b.lt(1)) return new Wide(0)
  const failure=new Wide(1).minus(a)
  return name==='geometcdf'?new Wide(1).minus(failure.pow(b.floor())):a.times(failure.pow(b.minus(1)))
}

export function evaluateDistribution(name:DistributionCommand,args:readonly Value[],at:number):Value {
  const limits:Partial<Record<DistributionCommand,[number,number]>>={
    normalpdf:[1,3],normalcdf:[2,4],invNorm:[1,4],binompdf:[2,3],binomcdf:[2,3],ShadeNorm:[2,5],Shade_t:[3,4],'Shadeχ²':[3,4],ShadeF:[4,5],
  }
  const required=distributionFields[name].length
  const [min,max]=limits[name]??[required,required]
  if(args.length<min||args.length>max) throw new CalcError('ARGUMENT',at)
  const list=args.find(Array.isArray)
  const evaluate=(values:readonly Value[])=>scalarDistribution(name,values.map(value=>asReal(value,at)),at)
  if(list) return list.map((_,index)=>{
    const values=args.map(value=>{
      if (!Array.isArray(value)) return value
      if(value.length!==list.length) throw new CalcError('DIM MISMATCH',at)
      return value[index]
    })
    const result=evaluate(values)
    if(Array.isArray(result)) throw new CalcError('DATA TYPE',at)
    return real(rounded(result))
  })
  const value=evaluate(args)
  return Array.isArray(value)?value.map(x=>real(rounded(x))):real(rounded(value))
}
