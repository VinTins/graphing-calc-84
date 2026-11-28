import { EngineeringInputError, engineeringNumber } from './engineering-circuits'
import { D } from './numbers'

export const digitColors=['black','brown','red','orange','yellow','green','blue','violet','gray','white'] as const
export const multiplierColors=['silver','gold',...digitColors] as const
export const toleranceColors={
  gray:'0.05',violet:'0.1',blue:'0.25',green:'0.5',brown:'1',red:'2',gold:'5',silver:'10',
} as const
type ToleranceColor=keyof typeof toleranceColors

const spelling=(color:string)=>color.trim().toLowerCase().replace('grey','gray')

export function decodeResistor(bands:readonly string[]) {
  if (bands.length!==4&&bands.length!==5) throw new EngineeringInputError('Choose four or five bands.')
  const colors=bands.map(spelling)
  const digits=colors.slice(0,-2).map(color=>(digitColors as readonly string[]).indexOf(color))
  const multiplier=(multiplierColors as readonly string[]).indexOf(colors.at(-2)!)
  const tolerance=colors.at(-1)! as ToleranceColor
  if (digits[0]<=0||digits.some(digit=>digit<0)||multiplier<0||!Object.hasOwn(toleranceColors,tolerance))
    throw new EngineeringInputError('Check the band colors. The first band cannot be black.')
  const resistance=new D(digits.join('')).times(new D(10).pow(multiplier-2))
  return {resistance,tolerance:toleranceColors[tolerance]}
}

export function encodeResistor(resistanceText:string,toleranceText:string,count:4|5):string[] {
  const resistance=engineeringNumber(resistanceText,'resistance')
  if (resistance.lte(0)) throw new EngineeringInputError('Resistance must be greater than zero.')
  const tolerance=engineeringNumber(toleranceText.replace(/%$/u,''),'tolerance')
  const toleranceColor=Object.entries(toleranceColors).find(([,value])=>tolerance.eq(value))?.[0]
  if (!toleranceColor) throw new EngineeringInputError('Choose a standard resistor tolerance.')
  const digits=count-2
  const exponent=resistance.e-digits+1
  const multiplier=multiplierColors[exponent+2]
  if (!multiplier) throw new EngineeringInputError('This resistance is outside the range for this band count.')
  const significand=resistance.div(new D(10).pow(exponent))
  if (!significand.isInteger()) throw new EngineeringInputError('This resistance cannot be encoded exactly with this band count.')
  return [...String(significand.toNumber()).split('').map(digit=>digitColors[Number(digit)]),multiplier,toleranceColor]
}
