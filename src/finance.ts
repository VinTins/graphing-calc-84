import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { asReal,binary,D,isSavedNumber,real,type Value } from './numbers'
import { record } from './state-values'

export const tvmKeys=['N','I%','PV','PMT','FV','P/Y','C/Y'] as const
type TVMKey=typeof tvmKeys[number]
export const tvmFunctions=['tvm_N','tvm_I%','tvm_PV','tvm_Pmt','tvm_FV'] as const
export const financeFunctions=['npv','irr','bal','ΣPrn','ΣInt','►Nom','►Eff','dbd'] as const
export interface FinanceState {values:Record<TVMKey,string>;begin:boolean}
export const initialFinance=():FinanceState=>({begin:false,values:{N:'0','I%':'0',PV:'0',PMT:'0',FV:'0','P/Y':'1','C/Y':'1'}})
export const isFinanceVariable=(token:string|undefined):token is `tvm:${TVMKey}`=>!!token&&token.startsWith('tvm:')&&tvmKeys.includes(token.slice(4) as TVMKey)
export function readFinance(value:unknown):FinanceState {
  const raw=record(value),values=record(raw.values)
  if(typeof raw.begin!=='boolean')throw new Error('Invalid payment mode.')
  const entries=tvmKeys.map(name=>{
    const value=values[name]
    if(!isSavedNumber(value)||/[;\[]/u.test(value)||((name==='P/Y'||name==='C/Y')&&new D(value).lte(0)))
      throw new Error('Invalid saved TVM value.')
    return [name,value]
  })
  return {begin:raw.begin,values:Object.fromEntries(entries) as FinanceState['values']}
}

const amount=(value:Value)=>asReal(value,0)
const count=(args:Value[],lo:number,hi=lo)=>{
  if(args.length<lo||args.length>hi)throw new CalcError('ARGUMENT',0)
}
const positive=(value:Decimal)=>{
  if(!value.isFinite()||value.lte(0))throw new CalcError('DOMAIN',0)
  return value
}
function paymentRate(rate:Decimal,payments:Decimal,compounds:Decimal):Decimal {
  return positive(rate.div(compounds).div(100).plus(1)).pow(positive(compounds).div(positive(payments))).minus(1)
}
function growth(r:Decimal,n:Decimal,begin:boolean):[Decimal,Decimal] {
  if(r.isZero())return [new D(1),n]
  const base=r.plus(1),compound=base.pow(n)
  return [compound,compound.minus(1).div(r).times(begin?base:1)]
}
function rootOnRate(fn:(rate:Decimal)=>Decimal,guess:Decimal):Decimal {
  let x=D.max('-.999999999',guess)
  for(let i=0;i<64;i++) {
    const y=fn(x)
    if(y.isFinite()&&y.abs().lt('1e-10'))return x
    const delta=D.max('1e-9',x.abs().times('1e-7'))
    const next=x.minus(y.times(delta).div(fn(x.plus(delta)).minus(y)))
    if(!next.isFinite()||next.abs().gt('1e10'))break
    if(next.minus(x).abs().lt('1e-12')&&y.abs().lt('1e-6'))return x
    x=next.lte(-1)?x.minus(1).div(2):next
  }
  throw new CalcError('NO SIGN CHNG',0)
}
function tvm(name:string,args:Value[],state:FinanceState):Decimal {
  count(args,0,6)
  const target=name==='tvm_Pmt'?'PMT':name.slice(4) as TVMKey
  const keys=tvmKeys.filter(key=>key!==target)
  const data={...state.values}
  args.forEach((arg,i)=>{data[keys[i]]=amount(arg).toString()})
  const [n,rate,pv,pmt,fv,py,cy]=tvmKeys.map(key=>new D(data[key]))
  if(target==='I%') {
    const r=rootOnRate(value=>{
      const [g,a]=growth(value,n,state.begin)
      return pv.times(g).plus(pmt.times(a)).plus(fv)
    },paymentRate(rate,py,cy))
    return r.plus(1).pow(positive(py).div(positive(cy))).minus(1).times(cy).times(100)
  }
  const r=paymentRate(rate,py,cy)
  if(target==='N') {
    if(r.isZero())return pv.plus(fv).neg().div(pmt)
    const payment=pmt.times(state.begin?r.plus(1):1).div(r)
    return positive(payment.minus(fv).div(pv.plus(payment))).ln().div(r.plus(1).ln())
  }
  const [g,a]=growth(r,n,state.begin)
  if(target==='PMT')return pv.times(g).plus(fv).neg().div(a)
  if(target==='PV')return fv.plus(pmt.times(a)).neg().div(g)
  return pv.times(g).plus(pmt.times(a)).neg()
}
function cashFlows(args:Value[],offset:number):{value:Decimal;repeat:number}[] {
  const amounts=args[offset],frequencies=args[offset+1]
  if(!Array.isArray(amounts)||!amounts.length)throw new CalcError('DATA TYPE',0)
  if(frequencies!==undefined&&(!Array.isArray(frequencies)||frequencies.length!==amounts.length))throw new CalcError('DIM MISMATCH',0)
  const flows=amounts.map((value,i)=>{
    const repeat=Array.isArray(frequencies)?amount(frequencies[i]):new D(1)
    if(!repeat.isInteger()||repeat.lt(1)||repeat.gt(999))throw new CalcError('DOMAIN',0)
    return {value:amount(value),repeat:repeat.toNumber()}
  })
  if(flows.reduce((sum,flow)=>sum+flow.repeat,0)>10000)throw new CalcError('INVALID DIM',0)
  return flows
}
function netPresent(rate:Decimal,seed:Decimal,flows:ReturnType<typeof cashFlows>):Decimal {
  const discount=positive(rate.plus(1))
  let index=0,sum=seed
  for(const {value,repeat} of flows)for(let i=0;i<repeat;i++)sum=sum.plus(value.div(discount.pow(++index)))
  return sum
}
function dateCode(n:Decimal):number {
  if(n.isNeg()||n.decimalPlaces()>4)throw new CalcError('DOMAIN',0)
  const [front,after]=n.toFixed(4).split('.')
  const american=Number(front)<=12
  const month=american?Number(front):Number(front.slice(-2))
  const day=american?Number(after.slice(0,2)):Number(front.slice(0,-2))
  const short=Number(american?after.slice(2):after.slice(0,2)),year=short+(short>=80?1900:2000)
  if(!american&&after.slice(2)!=='00')throw new CalcError('DOMAIN',0)
  const time=Date.UTC(year,month-1,day),date=new Date(time)
  if(date.getUTCFullYear()!==year||date.getUTCMonth()+1!==month||date.getUTCDate()!==day)throw new CalcError('DOMAIN',0)
  return time
}
function amortize(name:string,args:Value[],state:FinanceState):Decimal {
  count(args,name==='bal'?1:2,name==='bal'?2:3)
  const period=(i:number)=>{
    const n=amount(args[i])
    if(!n.isInteger()||n.lt(1)||n.gt(10000))throw new CalcError('DOMAIN',0)
    return n.toNumber()
  }
  const lo=name==='bal'?1:period(0),hi=period(name==='bal'?0:1)
  if(lo>hi)throw new CalcError('DOMAIN',0)
  const digits=args[name==='bal'?1:2]
  const rounding=digits===undefined?undefined:amount(digits)
  if(rounding&&(!rounding.isInteger()||rounding.lt(0)||rounding.gt(9)))throw new CalcError('DOMAIN',0)
  const round=(n:Decimal)=>rounding===undefined?n:n.toDecimalPlaces(rounding.toNumber())
  const {values}=state
  const r=paymentRate(new D(values['I%']),new D(values['P/Y']),new D(values['C/Y']))
  const payment=round(new D(values.PMT))
  let balance=round(new D(values.PV)),interest=new D(0),principal=new D(0)
  for(let i=1;i<=hi;i++) {
    const accrual=state.begin&&i===1?new D(0):round(balance.times(r))
    const paid=payment.plus(accrual);balance=round(balance.plus(paid))
    if(i>=lo) {interest=interest.minus(accrual);principal=principal.plus(paid)}
  }
  return name==='bal'?balance:name==='ΣPrn'?principal:interest
}

export function financeValue(name:string,args:Value[],state:FinanceState):Value {
  if(name.startsWith('tvm_')) {
    const value=tvm(name,args,state)
    if(!value.isFinite())throw new CalcError('DIVIDE BY 0',0)
    return real(value)
  }
  if(name==='dbd') {
    count(args,2)
    return binary(args[0],args[1],0,(a,b)=>real((dateCode(amount(b))-dateCode(amount(a)))/86400000))
  }
  if(name==='►Eff'||name==='►Nom') {
    count(args,2)
    const r=amount(args[0]).div(100),n=positive(amount(args[1]))
    return real((name==='►Eff'?positive(r.div(n).plus(1)).pow(n).minus(1):positive(r.plus(1)).pow(new D(1).div(n)).minus(1).times(n)).times(100))
  }
  if(name==='npv'||name==='irr') {
    const offset=name==='npv'?2:1
    count(args,offset+1,offset+2)
    const seed=amount(args[offset-1]),flows=cashFlows(args,offset)
    const net=(r:Decimal)=>netPresent(r,seed,flows)
    return real(name==='npv'?net(amount(args[0]).div(100)):rootOnRate(net,new D('.1')).times(100))
  }
  return real(amortize(name,args,state))
}
