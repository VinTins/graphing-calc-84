import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { numericTokens } from './graph-controller'
import { moments } from './list-math'
import { D, pi, zero } from './numbers'
import { quartiles, ranked, weightedValues, type WeightedValue } from './stat-plots'

export interface Observation {x:Decimal;y:Decimal;w:Decimal}
export type Measures=Record<string,Decimal>
export interface Fit {
  values:Measures
  equation:string[]
  residuals:string[]
  diagnostics:Measures
  predict(x:Decimal):Decimal
}

const sum=(items:readonly Decimal[]):Decimal=>items.reduce((total,value)=>total.plus(value),zero)
const values=(data:readonly Observation[],key:'x'|'y'):WeightedValue[]=>data.map(row=>({value:row[key],count:row.w}))
const clean=(value:Decimal,scale:Decimal):Decimal=>value.abs().lte(scale.abs().times('1e-12'))?zero:value.toSignificantDigits(14)
const numeric=(value:Decimal)=>['(',...numericTokens(value.toString()),')']

export function pairs(x:readonly string[],y:readonly string[],f?:readonly string[]):Observation[] {
  if(!x.length||!y.length)throw new CalcError('INVALID DIM',0)
  if(x.length!==y.length||(f&&f.length!==x.length))throw new CalcError('DIM MISMATCH',0)
  const data=x.map((value,i)=>({x:new D(value),y:new D(y[i]),w:new D(f?.[i]??1)}))
  if(data.some(item=>item.w.lt(0)))throw new CalcError('DOMAIN',0)
  const used=data.filter(item=>item.w.gt(0))
  if(!used.length) throw new CalcError('INVALID DIM',0)
  return used
}

export function summary(x:readonly string[],y?:readonly string[],f?:readonly string[]):Measures {
  const sorted=weightedValues(x,f)
  const row=moments(sorted)
  const xStats:Measures={ 'x̄':row.mean,'Σx':row.sum,'Σx²':row.squares,
    ...(row.sample===undefined?{}:{Sx:row.sample}), 'σx':row.sigma,n:row.n }
  if(!y) {
    if(sorted.some(item=>!item.count.isInteger())) throw new CalcError('DOMAIN',0)
    const [q1,median,q3]=quartiles(sorted)
    return {...xStats,minX:sorted[0].value,Q1:q1,Med:median,Q3:q3,maxX:sorted.at(-1)!.value}
  }
  const data=pairs(x,y,f)
  const second=moments(values(data,'y'))
  return {...xStats,'ȳ':second.mean,'Σy':second.sum,'Σy²':second.squares,
    ...(second.sample===undefined?{}:{Sy:second.sample}),'σy':second.sigma,
    'Σxy':sum(data.map(item=>item.x.times(item.y).times(item.w))),
    minX:sorted[0].value,maxX:sorted.at(-1)!.value,minY:D.min(...data.map(item=>item.y)),maxY:D.max(...data.map(item=>item.y))}
}

export function linear(data:readonly Observation[]) {
  const x=moments(values(data,'x')), y=moments(values(data,'y'))
  if(data.length<2||x.ss.isZero())throw new CalcError('STAT',0)
  const cross=sum(data.map(item=>item.x.minus(x.mean).times(item.y.minus(y.mean)).times(item.w)))
  const slope=cross.div(x.ss), intercept=y.mean.minus(slope.times(x.mean))
  const r=y.ss.isZero()?zero:cross.div(x.ss.times(y.ss).sqrt())
  return {slope,intercept,r,x,y}
}

function leastSquares(rows:readonly Decimal[][],target:readonly Decimal[],weights:readonly Decimal[]):Decimal[] {
  const columns=rows[0].length
  if(rows.length<columns)throw new CalcError('STAT',0)
  const scales=weights.map(weight=>weight.sqrt())
  const b=target.map((value,i)=>value.times(scales[i]))
  const q:Decimal[][]=[],r:Decimal[][]=[]
  const dot=(a:Decimal[],b:Decimal[])=>sum(a.map((value,i)=>value.times(b[i])))
  for(let column=0;column<columns;column++) {
    let vector=rows.map((row,i)=>row[column].times(scales[i]))
    for(let prior=0;prior<column;prior++) {
      r[prior][column]=dot(q[prior],vector)
      vector=vector.map((value,i)=>value.minus(q[prior][i].times(r[prior][column])))
    }
    const magnitude=dot(vector,vector).sqrt()
    if(magnitude.isZero()||magnitude.lt('1e-24'))throw new CalcError('STAT',0)
    r[column]=Array.from({length:columns},()=>zero)
    r[column][column]=magnitude
    q.push(vector.map(value=>value.div(magnitude)))
  }
  const solution=r.map(()=>zero)
  for(let i=columns-1;i>=0;i--) {
    let remaining=dot(q[i],b)
    for(let j=i+1;j<columns;j++)remaining=remaining.minus(r[i][j].times(solution[j]))
    solution[i]=remaining.div(r[i][i])
  }
  return solution
}

function polynomial(data:readonly Observation[],degree:number):Decimal[] {
  const center=moments(values(data,'x')).mean
  const scale=D.max(...data.map(item=>item.x.minus(center).abs()))
  if(scale.isZero())throw new CalcError('STAT',0)
  const coefficients=leastSquares(data.map(({x})=>{
    const z=x.minus(center).div(scale)
    return Array.from({length:degree+1},(_,power)=>z.pow(power))
  }),data.map(item=>item.y),data.map(item=>item.w))
  let result=[coefficients[degree]]
  for(let i=degree-1;i>=0;i--) {
    const prior=result
    result=Array.from({length:prior.length+1},(_,j)=>(prior[j-1]??zero).minus((prior[j]??zero).times(center)).div(scale))
    result[0]=result[0].plus(coefficients[i])
  }
  const scaleY=D.max(...data.map(item=>item.y.abs()))
  return result.map(value=>clean(value,scaleY))
}

function medianMedian(data:readonly Observation[]):[Decimal,Decimal] {
  if(data.some(item=>!item.w.isInteger()))throw new CalcError('DOMAIN',0)
  const sorted=[...data].sort((a,b)=>a.x.cmp(b.x))
  const count=sum(sorted.map(item=>item.w))
  if(count.lt(3))throw new CalcError('STAT',0)
  const ends=count.div(3).floor().plus(count.mod(3).eq(2)?1:0)
  const limits=[zero,ends,count.minus(ends),count]
  const medians=limits.slice(1).map((end,i)=>{
    const start=limits[i], size=end.minus(start)
    let offset=zero
    const group=sorted.flatMap(item=>{
      const next=offset.plus(item.w)
      const n=D.max(0,D.min(end,next).minus(D.max(start,offset)))
      offset=next
      return n.isZero()?[]:[{...item,w:n}]
    })
    const mid=(key:'x'|'y')=>{
      const rows=values(group,key).sort((a,b)=>a.value.cmp(b.value))
      return ranked(rows,size.plus(1).div(2).floor()).plus(ranked(rows,size.div(2).floor().plus(1))).div(2)
    }
    return {x:mid('x'),y:mid('y')}
  })
  const [a,,c]=medians
  if(c.x.eq(a.x))throw new CalcError('STAT',0)
  const slope=c.y.minus(a.y).div(c.x.minus(a.x))
  return [slope,sum(medians.map(item=>item.y.minus(item.x.times(slope)))).div(3)]
}

function squaredError(data:readonly Observation[],predict:(x:Decimal)=>Decimal):Decimal {
  return sum(data.map(({x,y,w})=>y.minus(predict(x)).pow(2).times(w)))
}

function logistic(data:readonly Observation[]):Decimal[] {
  if(data.length<3||data.some(item=>item.y.lte(0)))throw new CalcError('STAT',0)
  const x0=moments(values(data,'x')).mean
  const xscale=D.max(...data.map(item=>item.x.minus(x0).abs()))
  if(xscale.isZero())throw new CalcError('STAT',0)
  const yscale=D.max(...data.map(item=>item.y))
  const scaled=data.map(row=>({x:row.x.minus(x0).div(xscale),y:row.y.div(yscale),w:row.w}))
  const predict=([offset,b,c]:Decimal[],x:Decimal)=>c.div(offset.minus(b.times(x)).exp().plus(1))
  let best:Decimal[]|undefined,bestError=new D(Infinity)
  for(const guess of ['1.01','1.25','2','4']) {
    const c=new D(guess)
    const slope=linear(scaled.map(row=>({...row,y:row.y.div(c.minus(row.y)).ln()})))
    let params=[slope.intercept.neg(),slope.slope,c]
    let error=squaredError(scaled,x=>predict(params,x)), damping=new D('.001')
    for(let i=0;i<90;i++) {
      const r=scaled.map(row=>row.y.minus(predict(params,row.x)))
      const jacobian=scaled.map(row=>{
        const f=predict(params,row.x).div(params[2])
        const q=params[2].times(f).times(new D(1).minus(f))
        return [q.neg(),q.times(row.x),f]
      })
      const step=leastSquares([...jacobian,[damping,zero,zero],[zero,damping,zero],[zero,zero,damping]],
        [...r,zero,zero,zero],[...scaled.map(row=>row.w),new D(1),new D(1),new D(1)])
      const candidate=params.map((value,j)=>value.plus(step[j]))
      if(candidate[2].lte(0)) {damping=damping.times(4);continue}
      const next=squaredError(scaled,x=>predict(candidate,x))
      if(next.lt(error)) {
        params=candidate
        const change=error.minus(next)
        error=next;damping=D.max('1e-10',damping.div(2))
        if(change.lte('1e-18')||next.lt('1e-24'))break
      } else damping=D.min(1000,damping.times(4))
    }
    if(error.lt(bestError)) {bestError=error;best=params}
  }
  if(!best)throw new CalcError('STAT',0)
  const b=best[1].div(xscale)
  return [best[0].plus(b.times(x0)).exp(),b,best[2].times(yscale)]
}

function sinusoidal(data:readonly Observation[],period?:Decimal,iterations=30):Decimal[] {
  if(data.length<4)throw new CalcError('STAT',0)
  const origin=D.min(...data.map(item=>item.x)), span=D.max(...data.map(item=>item.x)).minus(origin)
  if(span.isZero()||period?.lte(0))throw new CalcError('STAT',0)
  const normalized=data.map(item=>({...item,x:item.x.minus(origin).div(span)}))
  const differences=[...normalized].sort((a,b)=>a.x.cmp(b.x)).slice(1).map((_,i,items)=>i?items[i].x.minus(items[i-1].x):items[0].x)
    .filter(value=>value.gt(0)).sort((a,b)=>a.cmp(b))
  const spanNyquist=pi.div(differences[Math.floor(differences.length/2)]??new D(1))
  const basis=(frequency:Decimal)=>{
    try {
      const coefficients=leastSquares(normalized.map(({x})=>[frequency.times(x).sin(),frequency.times(x).cos(),new D(1)]),
        normalized.map(row=>row.y),normalized.map(row=>row.w))
      const error=squaredError(normalized,x=>coefficients[0].times(frequency.times(x).sin())
        .plus(coefficients[1].times(frequency.times(x).cos())).plus(coefficients[2]))
      return {coefficients,error}
    } catch(error) {if(!(error instanceof CalcError))throw error; return {coefficients:[zero,zero,zero],error:new D(Infinity)}}
  }
  const guess=period?pi.times(2).times(span).div(period):undefined
  const low=guess?guess.times('.65'):new D('.05')
  const high=guess?guess.times('1.35'):D.max(pi,spanNyquist)
  const samples=Math.max(40,Math.min(280,normalized.length*8))
  const step=high.minus(low).div(samples)
  let frequency=guess??low, best=basis(frequency)
  for(let i=0;i<=samples;i++) {
    const next=low.plus(step.times(i)), fit=basis(next)
    if(fit.error.lt(best.error)){frequency=next;best=fit}
  }
  let left=D.max(low,frequency.minus(step)),right=D.min(high,frequency.plus(step))
  for(let i=0;i<Math.max(30,iterations);i++) {
    const unit=right.minus(left).div(3)
    const a=left.plus(unit),b=right.minus(unit)
    if(basis(a).error.lte(basis(b).error))right=b
    else left=a
  }
  const chosen=left.plus(right).div(2), refined=basis(chosen)
  if(refined.error.lt(best.error)){frequency=chosen;best=refined}
  if(!best.error.isFinite())throw new CalcError('STAT',0)
  const [sine,cosine,offset]=best.coefficients,b=frequency.div(span)
  const phase=D.atan2(cosine,sine).minus(b.times(origin))
  const full=pi.times(2)
  return [D.hypot(sine,cosine),b,phase.minus(phase.plus(pi).div(full).floor().times(full)),offset]
}

export function regression(name:string,data:readonly Observation[],options:{period?:Decimal;iterations?:number;degrees?:boolean}={}):Fit {
  const degree=({QuadReg:2,CubicReg:3,QuartReg:4} as Record<string,number>)[name]
  let coefficients:Decimal[],equation:string[], diagnostics:Measures={},predict:(x:Decimal)=>Decimal
  if(degree) {
    const descending=polynomial(data,degree).reverse()
    coefficients=descending
    predict=x=>descending.reduce((value,coef)=>value.times(x).plus(coef),zero)
    equation=descending.reduce<string[]>((tokens,coef,index)=>{
      const power=degree-index
      return [...tokens,...(index?['+']:[]),...numeric(coef),...(power?['×','X',...(power>1?['^',String(power)]:[])]:[])]
    },[])
    const total=moments(values(data,'y')).ss
    if(total.gt(0))diagnostics={'R²':new D(1).minus(squaredError(data,predict).div(total))}
  } else if(name==='Logistic') {
    const [a,b,c]=logistic(data)
    coefficients=[a,b,c]
    predict=x=>c.div(new D(1).plus(a.times(b.times(x).neg().exp())))
    equation=[...numeric(c),'÷','(','1','+',...numeric(a),'×','exp(',...numeric(b.neg()),'×','X',')',')']
  } else if(name==='SinReg') {
    const [a,b,c,d]=sinusoidal(data,options.period,options.iterations)
    coefficients=[a,b,c,d]
    predict=x=>a.times(b.times(x).plus(c).sin()).plus(d)
    equation=[...numeric(a),'×','sin(','(',...numeric(b),'×','X','+',...numeric(c),')',...(options.degrees?['rad']:[]),')','+',...numeric(d)]
  } else {
    const logX=name==='LnReg'||name==='PwrReg',logY=name==='ExpReg'||name==='PwrReg'
    if(data.some(item=>(logX&&item.x.lte(0))||(logY&&item.y.lte(0))))throw new CalcError('DOMAIN',0)
    const adjusted=data.map(item=>({...item,x:logX?item.x.ln():item.x,y:logY?item.y.ln():item.y}))
    const line=name==='Med-Med'?null:linear(adjusted)
    const [slope,intercept]=line?[line.slope,line.intercept]:medianMedian(adjusted)
    if(line&&name!=='Manual-Fit'&&name!=='QuickPlot & Fit-EQ') diagnostics={'r²':line.r.pow(2),r:line.r}
    if(name==='ExpReg'||name==='PwrReg') {
      const a=intercept.exp(),b=name==='ExpReg'?slope.exp():slope
      coefficients=[a,b]
      predict=x=>name==='ExpReg'?a.times(b.pow(x)):a.times(x.pow(b))
      equation=[...numeric(a),'×',...(name==='ExpReg'?[...numeric(b),'^','X']:['X','^',...numeric(b)])]
    } else if(name==='LnReg') {
      coefficients=[intercept,slope]
      predict=x=>intercept.plus(slope.times(x.ln()))
      equation=[...numeric(intercept),'+',...numeric(slope),'×','ln(','X',')']
    } else {
      coefficients=name==='LinReg(a+bx)'?[intercept,slope]:[slope,intercept]
      predict=x=>slope.times(x).plus(intercept)
      equation=[...numeric(slope),'×','X','+',...numeric(intercept)]
    }
  }
  const labels=Array.from('abcde')
  const residuals=data.map(item=>clean(item.y.minus(predict(item.x)),item.y).toString())
  return {values:Object.fromEntries(coefficients.map((value,i)=>[labels[i],value])),equation,predict,residuals,diagnostics}
}
