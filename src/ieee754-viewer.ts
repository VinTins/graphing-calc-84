import { EngineeringInputError } from './engineering-circuits'

const formats={
  single:{exponentBits:8,mantissaBits:23,maximumOrder:38,minimumOrder:-46},
  double:{exponentBits:11,mantissaBits:52,maximumOrder:308,minimumOrder:-324},
} as const
export type FloatPrecision=keyof typeof formats

function roundEven(numerator:bigint,denominator:bigint):bigint {
  const quotient=numerator/denominator
  const twice=(numerator%denominator)*2n
  return twice>denominator||(twice===denominator&&(quotient&1n)!==0n)?quotient+1n:quotient
}

export function ieee754View(source:string,precision:FloatPrecision) {
  const input=source.trim().replaceAll('−','-')
  const sign=input.startsWith('-')?'1':'0'
  const body=input.replace(/^[+-]/u,'')
  const {exponentBits,mantissaBits,maximumOrder,minimumOrder}=formats[precision]
  const specialExponent=(1<<exponentBits)-1,bias=(specialExponent-1)/2
  const implicitBit=1n<<BigInt(mantissaBits)
  const pack=(exponent:number,fraction:bigint)=>{
    const exponentField=exponent.toString(2).padStart(exponentBits,'0')
    const mantissa=fraction.toString(2).padStart(mantissaBits,'0')
    const hex='0x'+BigInt('0b'+sign+exponentField+mantissa).toString(16).toUpperCase().padStart(precision==='single'?8:16,'0')
    const classification=exponent===specialExponent?(fraction?'NaN':'Infinity'):
      exponent===0?(fraction?'Subnormal':'Zero'):'Normal'
    return {sign,exponent:exponentField,mantissa,hex,classification}
  }
  if (/^(?:inf|infinity|∞)$/iu.test(body)) return pack(specialExponent,0n)
  if (/^nan$/iu.test(body)) return pack(specialExponent,implicitBit>>1n)
  const literal=/^(\d*)(?:\.(\d*))?(?:[Eeᴇ]([+-]?\d+))?$/u.exec(body)
  if (!literal||!(literal[1]||literal[2])) throw new EngineeringInputError('Enter a decimal number, Infinity, or NaN.')
  const fraction=literal[2]??'',digits=(literal[1]+fraction).replace(/^0+/u,'')
  if (!digits) return pack(0,0n)
  const decimalExponent=Number(literal[3]??0)-fraction.length
  const order=decimalExponent+digits.length-1
  if (order>maximumOrder) return pack(specialExponent,0n)
  if (order<minimumOrder) return pack(0,0n)

  // Round from the exact decimal rational so binary32 does not round through binary64 first.
  const integer=BigInt(digits)
  const numerator=decimalExponent>=0?integer*10n**BigInt(decimalExponent):integer
  const denominator=decimalExponent<0?10n**BigInt(-decimalExponent):1n
  let exponent=numerator.toString(2).length-denominator.toString(2).length
  if (exponent>=0 ? numerator<(denominator<<BigInt(exponent)) : (numerator<<BigInt(-exponent))<denominator)
    exponent--
  exponent=Math.max(exponent,1-bias)
  if (exponent>bias) return pack(specialExponent,0n)
  const shift=mantissaBits-exponent
  let significand=shift>=0 ? roundEven(numerator<<BigInt(shift),denominator) :
    roundEven(numerator,denominator<<BigInt(-shift))
  if (significand>=implicitBit*2n) {significand>>=1n;exponent++}
  if (exponent>bias) return pack(specialExponent,0n)
  return significand>=implicitBit ? pack(exponent+bias,significand-implicitBit) : pack(0,significand)
}
