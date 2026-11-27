import { CalcError } from './errors'
import { D,real,type Value } from './numbers'
import type { Modes } from './modes'

const dateFormats=['MDY','DMY','YMD'] as const
const timeFormats=['12h','24h'] as const
const parts=(date:Date)=>[date.getFullYear(),date.getMonth()+1,date.getDate()]
const time=(date:Date)=>[date.getHours(),date.getMinutes(),date.getSeconds()]

export function clockCommand(name:string,args:InstanceType<typeof D>[],clock:Modes['clock'],now=Date.now()):
  Value|string|Modes['clock'] {
  const wanted=['setDate(','setTime(','dayOfWk('].includes(name)?3:name.endsWith('(')?1:0
  if(args.length!==wanted)throw new CalcError('ARGUMENT',0)
  const current=new Date(now+clock.offset)
  const nums=args.map(a=>a.toNumber())
  const dateFormat=()=>{const fmt=dateFormats[nums[0]-1];if(!fmt)throw new CalcError('DOMAIN',0);return fmt}
  const timeFormat=()=>{const fmt=nums[0]===12?timeFormats[0]:nums[0]===24?timeFormats[1]:null;if(!fmt)throw new CalcError('DOMAIN',0);return fmt}
  if(name==='ClockOn'||name==='ClockOff')return {...clock,shown:name==='ClockOn'}
  if(name==='getDate')return parts(current).map(real)
  if(name==='getTime')return time(current).map(real)
  if(name==='getDtFmt')return real(dateFormats.indexOf(clock.dateFormat)+1)
  if(name==='getTmFmt')return real(clock.timeFormat==='12h'?12:24)
  if(name==='isClockOn')return real(Number(clock.shown))
  if(name==='startTmr')return real(Math.floor((now+clock.offset)/1000))
  if(name==='checkTmr(') {
    const elapsed=new D(Math.floor((now+clock.offset)/1000)).minus(args[0])
    if(elapsed.lt(0))throw new CalcError('DOMAIN',0)
    return real(elapsed)
  }
  if(name==='timeCnv(') {
    let seconds=args[0]
    if(seconds.lt(0))throw new CalcError('DOMAIN',0)
    return [86400,3600,60,1].map(divisor=>{
      const amount=divisor===1?seconds:seconds.div(divisor).floor()
      seconds=seconds.minus(amount.times(divisor))
      return real(amount)
    })
  }
  if(name==='getDtStr(') {
    const [y,m,d]=parts(current),fmt=dateFormat()
    return (fmt==='MDY'?[m,d,y]:fmt==='DMY'?[d,m,y]:[y,m,d]).join('/')
  }
  if(name==='getTmStr(') {
    const [h,m,s]=time(current),fmt=timeFormat()
    const two=(n:number)=>String(n).padStart(2,'0')
    return (fmt==='24h'?two(h):String(h%12||12))+':'+two(m)+':'+two(s)+(fmt==='12h'?(h>=12?' PM':' AM'):'')
  }
  if(name==='setDtFmt(')return {...clock,dateFormat:dateFormat()}
  if(name==='setTmFmt(')return {...clock,timeFormat:timeFormat()}
  if(name==='setTime(') {
    if(nums.some((n,i)=>!Number.isInteger(n)||n<0||n>(i===0?23:59)))throw new CalcError('DOMAIN',0)
    current.setHours(nums[0],nums[1],nums[2],0)
    return {...clock,offset:current.getTime()-now}
  }
  const [year,month,day]=nums
  if(!nums.every(Number.isInteger)||year<1000||year>9999)throw new CalcError('DOMAIN',0)
  current.setFullYear(year,month-1,day)
  if(parts(current).some((part,i)=>part!==nums[i]))throw new CalcError('DOMAIN',0)
  return name==='dayOfWk('?real(current.getDay()+1):{...clock,offset:current.getTime()-now}
}
