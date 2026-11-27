import { D } from './numbers'
import { formatAnswer } from './format'
import type { Modes } from './modes'

const native = [
  'm','s','kg','N','L','K','mol','A','C','V','F','H','S','Wb','T','Hz','Pa','J','W',
  'cm','mm','km','dm','nm','ft','yd','mi','nmi','lb','oz','ton','mg','min','ms','mL','ha',
  'mph','kph','lbf','kPa','bar','atm','psi','kJ','cal','kcal','Wh','kWh','kW','hp','mA','mV','kHz','MHz','rad','deg',
] as const

const expressions: Readonly<Record<string,string>> = {
  ...Object.fromEntries(native.map(name=>[name,'_'+name])),
  in:'_inch', gal:'_galUS', qt:'(_galUS/4)', pt:'(_galUS/8)', cup:'(_galUS/16)', floz:'(_galUS/128)',
  hr:'_h', day:'(86400*_s)', wk:'(604800*_s)', gm:'_g', t:'(1000*_kg)', um:'(_m/10^6)',
  ac:'(43560*_ft^2)', fps:'(_ft/_s)', torr:'(101325*_Pa/760)', Btu:'(1055.05585262*_J)',
  'Ω':'_Ohm', kΩ:'(1000*_Ohm)', cd:'_qzcd', lm:'_qzcd', lx:'(_qzcd/_m^2)',
  '°C':'_K', '°F':'(5*_K/9)', '°R':'(5*_K/9)',
}

const first=['m','ft','s','kg','N','in','L','gal','°C','°F']
export const unitMenu=[...first,...Object.keys(expressions).filter(name=>!first.includes(name))].map(name=>'_'+name)

const workUnits = new Set(Object.values(expressions).flatMap(expression=>expression.match(/_[A-Za-z][A-Za-z0-9]*/gu)??[]))
const nativeNames = new Set([...Array.from(workUnits, name=>name.slice(1)),'mn'])
const labels: Readonly<Record<string,string>> = {inch:'in',galUS:'gal',h:'hr',g:'gm',Ohm:'Ω',qzcd:'cd',mn:'min'}
const nonSI=new Set(['ft','in','yd','mi','nmi','lb','oz','ton','gal','qt','pt','cup','floz','ac','mph','fps','lbf','psi','Btu','hp'])

export const isUnitName=(name:string):boolean=>Object.hasOwn(expressions,name)
export const engineUnit=(name:string):string=>expressions[name]
export const isUnitIdentifier=(name:string):boolean=>name==='_'||workUnits.has(name)||nativeNames.has(name)
export const hasUSUnit=(tokens:readonly string[]):boolean=>tokens.some(token=>token.startsWith('cas:_')&&nonSI.has(token.slice(5)))

export interface UnitTarget { expression:string; label:string; temperatureOffset?:string; temperatureScale?:string }

export const temperatures: Readonly<Record<string,{scale:string;offset:string}>> = {
  K:{scale:'1',offset:'0'}, '°C':{scale:'1',offset:'27315/100'},
  '°F':{scale:'5/9',offset:'45967/100'}, '°R':{scale:'5/9',offset:'0'},
}

const exponentGlyphs:Readonly<Record<string,string>>={'-':'⁻','0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'}
const exponent=(n:string)=>[...n].map(d=>exponentGlyphs[d]).join('')
export function targetUnitLabel(tokens:readonly string[]):string {
  return tokens.map(token=>token.startsWith('cas:_')?token.slice(5):({
    'mp:pow':'^','mp:end':'',neg:'-', '×':'·','÷':'/','fractionBar':'/',
  } as Record<string,string>)[token]??token).join('').replace(/\^(-?\d+)/gu,(_,n:string)=>exponent(n))
}

// Output from Giac can have a named unit or a compound suffix, e.g. (m*s^-2.0).
const quantityPattern=/^(.*[0-9)])_(?:\(([A-Za-z0-9_.*^+()/ -]+)\)|([A-Za-z][A-Za-z0-9]*))$/u
export const hasQuantity=(expression:string):boolean=>quantityPattern.test(expression)||
  (expression.match(/_[A-Za-z][A-Za-z0-9]*/gu)??[]).some(unit=>workUnits.has(unit))

function unitText(native:string):string {
  const normalized=native.replace(/\^(-?\d+)\.0+(?!\d)/gu,'^$1')
  const factors=[...normalized.matchAll(/([*/]?)([A-Za-z][A-Za-z0-9]*)(?:\^(-?\d+))?/gu)]
  if (factors.map(match=>match[0]).join('')!==normalized)
    return normalized.replace(/[A-Za-z][A-Za-z0-9]*/gu,unit=>labels[unit]??unit).replace(/\^(-?\d+)/gu,(_,n:string)=>exponent(n))
  const powers=new Map<string,number>()
  for (const [,op,name,power] of factors) powers.set(name,(powers.get(name)??0)+Number(power??'1')*(op==='/'?-1:1))
  const top:string[]=[],bottom:string[]=[]
  for (const [name,power] of powers) {
    if (!power) continue
    const text=(labels[name]??name)+(Math.abs(power)===1?'':exponent(String(Math.abs(power))))
    const list=power>0?top:bottom
    list.push(text)
  }
  return !top.length&&!bottom.length?'':(top.join('·')||'1')+(bottom.length?'/' + (bottom.length===1?bottom[0]:'('+bottom.join('·')+')'):'')
}

const realLiteral=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu
export function formatUnitAmount(value:string,modes:Modes):string {
  const plain=value.startsWith('(')&&value.endsWith(')')?value.slice(1,-1):value
  const [num,den]=plain.split('/')
  if (realLiteral.test(plain)) return formatAnswer(new D(plain).toString(),modes)
  if (plain.split('/').length===2&&realLiteral.test(num)&&realLiteral.test(den)&&!new D(den).isZero())
    return formatAnswer(new D(num).div(den).toString(),modes)
  return value.replace(/\*/gu,'·').replace(/-/gu,'−')
}

export function quantityText(expression:string,modes:Modes):string | undefined {
  const match=quantityPattern.exec(expression)
  if (match) {
    const unit=unitText(match[2]??match[3])
    return formatUnitAmount(match[1],modes)+(unit?'_'+unit:'')
  }
}
