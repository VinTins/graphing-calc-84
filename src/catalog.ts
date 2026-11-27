import { alphabeticalLabels,symbolLabels } from './catalog-reference'
import { baseLists } from './stats-state'
import { distributionCommands } from './distributions'
import { matrixCommands,matrixNames } from './matrix-catalog'
import { menus,type MenuItem } from './menus'
import { colorCommands,programCommandTokens,stringNames,unavailableProgramTokens } from './program-commands'
import { calcItems } from './stat-catalog'
import { functionNames,glyph,isToken } from './tokens'

export type CatalogOrigin='home'|'graph'|'program'
interface CatalogItem extends MenuItem {
  letter?: string
  programOnly?: boolean
  homeOnly?: boolean
}

const existingMenus:readonly MenuItem[]=Object.values(menus).flatMap(group=>group.flatMap(tab=>[...tab.items]))
const templates=new Map(existingMenus.filter(item=>item.token&&item.template).map(item=>[item.token!,item.template!]))
const supported=new Map<string,string>()
const put=(token:string)=>supported.set(glyph(token).trim(),token)
for(const name of [...functionNames,...distributionCommands])put(name+'(')
for(const token of [...matrixCommands,...matrixNames,...baseLists,...programCommandTokens,'rand','Ans','EE','neg','nPr','nCr','not(',
  '►Frac','►Dec','►DMS','►Rect','►Polar','►F◄D','n/d◄►Un/d','fractionBar','mixedBar','π','θ','e','i','n','u','v','w',
  '∟','LEFT','CENTER','RIGHT','and','or','xor','ᴇ','.',',',':','?','+','-', '×','÷','^','²','³','⁻¹','°','′','rad','!',
  '=', '≠','>','≥','<','≤','→','(',')','{','}','[',']','"','nthRoot','SetUpEditor',
  ...Array.from('1234567890',digit=>'Y'+digit),
  ...Array.from('123456',digit=>['X'+digit+'T','Y'+digit+'T','r'+digit]).flat()]) {
  if(isToken(token)&&!unavailableProgramTokens.has(token))put(token)
}

const aliases:Readonly<Record<string,string>>={
  '(-)':'neg','n/d':'fractionBar','Un/d':'mixedBar','ClrList':'ClrList(','Fpdf(':'Fpdf(','Fcdf(':'Fcdf(',
  '1-VarStats':'1-Var Stats','2-VarStats':'2-Var Stats',
}
for(const name of calcItems) {
  if(name!=='Manual-Fit'&&name!=='QuickPlot & Fit-EQ')supported.set(name,name)
}

const programOnly=new Set<string>(programCommandTokens.filter(token=>!(
  [...stringNames,...colorCommands,'length(','sub(','inString(','expr(','eval(','getKey'].includes(token)
)))
const symbolSet=new Set<string>(symbolLabels)
const names=[...new Set(alphabeticalLabels)].filter(label=>!symbolSet.has(label))
const orderKey=(label:string)=>label.replace(/^\d+-/u,'').toUpperCase()
const sortKey=(label:string)=>label==='a+bi'?'AZZ':orderKey(label).replace(/►/gu,'')
names.sort((a,b)=>sortKey(a).localeCompare(sortKey(b),'en',{ignorePunctuation:true,sensitivity:'base'}))
const references=[...matrixNames,...baseLists,...Array.from('1234567890',digit=>'Y'+digit),
  ...Array.from('123456',digit=>['X'+digit+'T','Y'+digit+'T','r'+digit]).flat(),'u','v','w','n']

export const catalogItems:readonly CatalogItem[]=[...new Set([...names,...symbolLabels,...references])].map(label=>{
  const candidate=aliases[label]??supported.get(label)??(label.endsWith('(')?supported.get(label.slice(0,-1)):undefined)
  const token=isToken(candidate)?candidate:undefined
  return {label,token,template:token?templates.get(token):undefined,
    letter:names.includes(label)?orderKey(label).match(/^[A-Z]/u)?.[0]:undefined,
    programOnly:token?programOnly.has(token):false,
    homeOnly:token?[...calcItems,'SetUpEditor'].includes(token):false,
  }
})

export const catalogRows=9
export function catalogJump(letter:string):number {
  return catalogItems.findIndex(item=>letter==='θ'?!item.letter:item.letter===letter)
}
