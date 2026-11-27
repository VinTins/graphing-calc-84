import { alphabeticalLabels,symbolLabels } from './catalog-reference'
import { casLabel,casNames,casToken } from './cas-commands'
import { extraCatalogTokens } from './catalog-commands'
import { baseLists } from './stats-state'
import { distributionCommands } from './distributions'
import { matrixCommands,matrixNames } from './matrix-catalog'
import { menus,type MenuItem } from './menus'
import { colorCommands,drawCommands,drawStoreCommands,pointCommands,programCommandTokens,stringNames,unavailableProgramTokens } from './program-commands'
import { calcItems,testItems } from './stat-catalog'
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
const unsupported=new Set(['GarbageCollect'])
for(const name of [...functionNames,...distributionCommands])put(name+'(')
for(const token of [...matrixCommands,...matrixNames,...baseLists,...programCommandTokens,...extraCatalogTokens,'rand','Ans','EE','neg','nPr','nCr','not(',
  '►Frac','►Dec','►DMS','►Rect','►Polar','►F◄D','n/d◄►Un/d','fractionBar','mixedBar','π','θ','e','i','n','u','v','w',
  '∟','LEFT','CENTER','RIGHT','and','or','xor','ᴇ','.',',',':','?','+','-', '×','÷','^','²','³','⁻¹','°','′','rad','!','#','%','&','$','σ','□','﹢','·',
  '=', '≠','>','≥','<','≤','→','(',')','{','}','[',']','"','nthRoot','SetUpEditor',
  ...Array.from('1234567890',digit=>'Y'+digit),
  ...Array.from('123456',digit=>['X'+digit+'T','Y'+digit+'T','r'+digit]).flat()]) {
  if(isToken(token)&&!unavailableProgramTokens.has(token)&&!unsupported.has(token))put(token)
}
for(const item of existingMenus)if(item.token&&isToken(item.token))supported.set(item.label,item.token)

const aliases:Readonly<Record<string,string>>={
  '(-)':'neg','n/d':'fractionBar','Un/d':'mixedBar','ClrList':'ClrList(','Fpdf(':'Fpdf(','Fcdf(':'Fcdf(',
  '1-VarStats':'1-Var Stats','2-VarStats':'2-Var Stats',
  'solve(':'Numeric Solver','ANOVA(':'ANOVA','Z-Test(':'Z-Test','χ²-Test(':'χ²-Test',
  '$(':'$',
}
for(const name of [...calcItems,...testItems,'Numeric Solver'])supported.set(name,name)

const programOnly=new Set<string>(programCommandTokens.filter(token=>!(
  [...stringNames,...colorCommands,...drawCommands,...drawStoreCommands,...pointCommands,'length(','sub(','inString(','expr(','eval(','getKey',
    'FnOn','FnOff','AxesOn','AxesOff','PlotsOn','PlotsOff','GraphColor(','GraphStyle(','Trace','ClrHome','ClrTable','DispGraph','DispTable'].includes(token)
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
  const token=candidate&&(isToken(candidate)||candidate==='Numeric Solver')?candidate:undefined
  return {label,token,template:token?templates.get(token):undefined,
    letter:names.includes(label)?orderKey(label).match(/^[A-Z]/u)?.[0]:undefined,
    programOnly:token?programOnly.has(token):false,
    homeOnly:token?[...calcItems,...testItems,'Numeric Solver','Pen'].includes(token):false,
  }
})

export const catalogRows=9
const casItems:CatalogItem[]=casNames.map(name=>({label:casLabel(name),token:casToken(name),homeOnly:true,
  letter:name.startsWith('►')||!/[A-Z]/iu.test(name[0])?undefined:name[0].toUpperCase()}))
const casLabels=new Set(casItems.map(item=>item.label.toLowerCase()))
// Prime already has a symbol position in the TI-84 CATALOG.
casLabels.delete('′')
const extendedCatalog=[
  ...[...catalogItems.filter(item=>item.letter&&!casLabels.has(item.label.toLowerCase())),...casItems.filter(item=>item.letter)]
    .sort((a,b)=>sortKey(a.label).localeCompare(sortKey(b.label),'en',{ignorePunctuation:true,sensitivity:'base'})),
  ...catalogItems.filter(item=>!item.letter&&!casLabels.has(item.label.toLowerCase())),...casItems.filter(item=>!item.letter&&item.label!=='′'),
]
export const catalogFor=(cas=false):readonly CatalogItem[]=>cas?extendedCatalog:catalogItems
export function catalogJump(letter:string,cas=false):number {
  return catalogFor(cas).findIndex(item=>letter==='θ'?!item.letter:item.letter===letter)
}
