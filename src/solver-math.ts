import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { D, zero } from './numbers'

interface Sample {x:Decimal;diff:Decimal;scale:Decimal}
export interface Root {value:Decimal;residual:Decimal}
export type Equation=(value:Decimal)=>[Decimal,Decimal]
const relativeTolerance=new D('2e-13')
const xTolerance=(x:Decimal)=>D.max(x.abs(),'1e-90').times(relativeTolerance)
const opposite=(a:Sample,b:Sample)=>a.diff.isNeg()!==b.diff.isNeg()
const balanced=(sample:Sample)=>sample.diff.isZero()||sample.diff.abs().lte(sample.scale.times('5e-14'))
const answer=(sample:Sample):Root=>({value:sample.x,residual:sample.diff})

export function solveEquation(equation:Equation,guess:Decimal,bounds:[Decimal,Decimal]):Root {
  const [lower,upper]=bounds
  if(lower.gte(upper)||!lower.isFinite()||!upper.isFinite())throw new CalcError('BOUND',0)
  if(!guess.isFinite()||guess.lt(lower)||guess.gt(upper))throw new CalcError('BAD GUESS',0)
  const search=new Map<string,Sample|null>()
  const sample=(x:Decimal):Sample|undefined=>{
    const key=x.toString(), cached=search.get(key)
    if(cached!==undefined)return cached??undefined
    try {
      const [left,right]=equation(x),diff=left.minus(right)
      if(diff.isFinite()) {
        const next={x,diff,scale:D.max(left.abs(),right.abs())}
        search.set(key,next)
        return next
      }
    } catch(error) {
      if(!(error instanceof CalcError)||!['DOMAIN','NONREAL ANS','DIVIDE BY 0','OVERFLOW','SINGULARITY'].includes(error.code))throw error
    }
    search.set(key,null)
    return undefined
  }
  const finish=(value:Sample):Root=>{
    if(!value.diff.isZero()) {
      const rounded=value.x.toSignificantDigits(13)
      if(rounded.gte(lower)&&rounded.lte(upper)&&rounded.minus(value.x).abs().lte(xTolerance(value.x))) {
        const exact=sample(rounded)
        if(exact?.diff.isZero())return answer(exact)
      }
    }
    return answer(value)
  }
  const first=sample(guess)
  if(first&&balanced(first))return finish(first)
  if(first) {
    const local=iterateNear(first,sample,lower,upper)
    if(local)return finish(local)
  }

  // Expand around the guess so a nearby root is chosen before distant sign changes.
  let stride=D.min(upper.minus(lower).div(32),D.max(guess.abs().times('.0625'),'.0625'))
  if(stride.isZero())stride=upper.minus(lower)
  let left=first,right=first
  for(let i=0;i<370;i++) {
    const lo=D.max(lower,guess.minus(stride)),hi=D.min(upper,guess.plus(stride))
    const neighbors:[Sample|undefined,Sample|undefined][]=[[sample(lo),left],[right,sample(hi)]]
    const brackets:[Sample,Sample][]=[]
    for(const [a,b] of neighbors) {
      if(a&&balanced(a))return finish(a)
      if(b&&balanced(b))return finish(b)
      if(a&&b&&!a.x.eq(b.x)&&opposite(a,b))brackets.push([a,b])
    }
    brackets.sort((a,b)=>a[0].x.plus(a[1].x).div(2).minus(guess).abs().cmp(b[0].x.plus(b[1].x).div(2).minus(guess).abs()))
    for(const [a,b] of brackets) {
      const root=bisect(a,b,sample)
      if(root)return finish(root)
    }
    left=neighbors[0][0];right=neighbors[1][1]
    if(lo.eq(lower)&&hi.eq(upper))break
    stride=D.min(upper.minus(lower),stride.times(3))
  }
  if(!first) {
    const nearby=[...search.values()].filter((value):value is Sample=>value!==null)
      .sort((a,b)=>a.x.minus(guess).abs().cmp(b.x.minus(guess).abs()))
    for(const value of nearby.slice(0,5)) {
      const root=iterateNear(value,sample,lower,upper)
      if(root)return finish(root)
    }
    if(!nearby.length)throw new CalcError('DOMAIN',0)
  }
  throw new CalcError('NO SIGN CHNG',0)
}

function iterateNear(start:Sample,sample:(x:Decimal)=>Sample|undefined,lower:Decimal,upper:Decimal):Sample|undefined {
  let current=start
  for(let i=0;i<90;i++) {
    let h=D.max(current.x.abs().times('1e-6'),'1e-40')
    let low=sample(D.max(lower,current.x.minus(h))),high=sample(D.min(upper,current.x.plus(h)))
    if((low?.diff??current.diff).eq(high?.diff??current.diff)) {
      h=D.max('1e-5',h.times(100))
      low=sample(D.max(lower,current.x.minus(h)));high=sample(D.min(upper,current.x.plus(h)))
    }
    if(low&&balanced(low))return low
    if(high&&balanced(high))return high
    const a=low??current,b=high??current
    if(a.x.eq(b.x))break
    const derivative=b.diff.minus(a.diff).div(b.x.minus(a.x))
    if(derivative.isZero()||!derivative.isFinite())break
    let step=current.diff.div(derivative)
    if(step.abs().lte(xTolerance(current.x))&&current.diff.abs().lte(start.diff.abs().times('1e-10')))return current
    let next:Sample|undefined
    for(let back=0;back<14;back++) {
      const x=D.max(lower,D.min(upper,current.x.minus(step)))
      if(x.eq(current.x))break
      const trial=sample(x)
      if(trial&&trial.diff.abs().lt(current.diff.abs())) {next=trial;break}
      step=step.div(2)
    }
    if(!next)break
    if(balanced(next))return next
    if(opposite(current,next)) {
      const interval=current.x.lt(next.x)?[current,next] as const:[next,current] as const
      const root=bisect(...interval,sample)
      if(root)return root
    }
    current=next
  }
  if(lower.lte(0)&&upper.gte(0)&&current.x.abs().lte('1e-12')) {
    const origin=sample(zero)
    if(origin&&balanced(origin))return origin
  }
  return undefined
}

function bisect(left:Sample,right:Sample,sample:(x:Decimal)=>Sample|undefined):Sample|undefined {
  let a=left,b=right
  const start=D.min(a.diff.abs(),b.diff.abs())
  let best=a.diff.abs().lte(b.diff.abs())?a:b
  for(let i=0;i<275;i++) {
    const middle=a.x.plus(b.x.minus(a.x).div(2))
    if(middle.eq(a.x)||middle.eq(b.x))break
    const m=sample(middle)
    if(!m)return undefined
    if(balanced(m))return m
    if(m.diff.abs().lt(best.diff.abs()))best=m
    if(opposite(a,m))b=m
    else a=m
    if(b.x.minus(a.x).lte(xTolerance(best.x))&&best.diff.abs().lte(start.times('1e-10')))return best
  }
  if((b.x.minus(a.x).isZero()||b.x.minus(a.x).lte(xTolerance(best.x)))&&best.diff.abs().lte(start.times('1e-10')))return best
  return undefined
}
