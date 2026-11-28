import type { DeferredMilestone } from './availability'
import type { Template } from './templates'
import { listToMatrix, matrixCommands, matrixNames, matrixToList } from './matrix-catalog'
import { distributionCommands, shadeKind } from './distributions'
import { baseLists } from './stats-state'
import { colorCommands,drawCommands,drawStoreCommands,pointCommands,stringNames } from './program-commands'
import { statsVariables,tableVariables,windowVariables,zoomVariables } from './system-labels'
import { financeFunctions,tvmFunctions,tvmKeys } from './finance'
import { casLabel,casTabs,casToken } from './cas-commands'
import { engineeringMenu, type EngineeringTool } from './engineering-state'

export interface MenuItem {
  label: string
  token?: string
  template?: Template
  action?:'solver'|EngineeringTool
  submenu?:string
  milestone?: DeferredMilestone
}
interface Tab { title: string; items: readonly MenuItem[] }

const token = (value: string, label = value): MenuItem => ({ label, token: value })
const template = (label: string, kind: Template, classic: string): MenuItem =>
  ({ label, template: kind, token: classic })
const names = (...tokens: string[]): MenuItem[] => tokens.map(value => token(value))
const sub=(label:string,submenu:string):MenuItem=>({label,submenu})
const slots=(prefix:string):MenuItem[]=>names(...Array.from('1234567890',n=>prefix+n))
const varTabs=(labels:readonly string[],groups:readonly (readonly string[])[]):Tab[]=>
  groups.map((group,i)=>({title:labels[i],items:names(...group)}))

const fraction = template('n/d', 'mp:frac', 'fractionBar')
const mixed = template('Un/d', 'mp:mixed', 'mixedBar')
const toggle = token('►F◄D')
const mixedToggle = token('n/d◄►Un/d')
const abs = template('abs(', 'mp:abs', 'abs(')
const nth = template('ˣ√', 'mp:root', 'nthRoot')
const derive = template('nDeriv(', 'mp:deriv', 'nDeriv(')
const integrate = template('fnInt(', 'mp:int', 'fnInt(')
const sum = template('Σ(', 'mp:sum', 'Σ(')
const log = template('logBASE(', 'mp:log', 'logBASE(')

const fracTab = { title: 'FRAC', items: [fraction, mixed, toggle, mixedToggle] }
export const menus = {
  cas:Object.entries(casTabs).map(([title,names])=>({
    title,items:names.map(name=>token(casToken(name),casLabel(name))),
  })),
  finance:[
    {title:'FINANCE',items:names(tvmFunctions[3],tvmFunctions[1],tvmFunctions[2],tvmFunctions[0],tvmFunctions[4],
      ...financeFunctions.map(name=>name+'('),'Pmt_End','Pmt_Bgn')},
    {title:'VARS',items:tvmKeys.map(label=>token('tvm:'+label,label))},
  ],
  engineering:[{title:'ENGINEERING',items:engineeringMenu.map(([action,label])=>({action,label}))}],
  vars:[
    {title:'VARS',items:[sub('Window…','varWindow'),sub('Zoom…','varZoom'),sub('GDB…','varGdb'),
      sub('Picture & Background…','varPicture'),sub('Statistics…','varStats'),sub('Table…','varTable'),sub('String…','varString')]},
    {title:'Y-VARS',items:[sub('Function…','yvar'),sub('Parametric…','ypar'),sub('Polar…','ypolar'),sub('On/Off…','varOnOff')]},
    {title:'COLOR',items:names(...colorCommands)},
  ],
  varWindow:varTabs(['X/Y','T/θ','U/V/W'],windowVariables),
  varZoom:varTabs(['ZX/ZY','ZT/Zθ','ZU'],zoomVariables),
  varGdb:[{title:'GDB',items:slots('GDB')}],
  varPicture:[{title:'PICTURE',items:slots('Pic')},{title:'BACKGROUND',items:slots('Image')}],
  varStats:statsVariables.map((group,i)=>({title:['XY','Σ','EQ','TEST','PTS'][i],items:group.map(label=>token('stat:'+label,label))})),
  varTable:[{title:'TABLE',items:names(...tableVariables)}],
  varString:[{title:'STRING',items:names(...stringNames)}],
  varOnOff:[{title:'ON/OFF',items:names('FnOn','FnOff')}],
  draw:[
    {title:'DRAW',items:names(...drawCommands)},
    {title:'POINTS',items:names(...pointCommands)},
    {title:'STO',items:names(...drawStoreCommands)},
  ],
  math: [
    {
      title: 'MATH',
      items: [
        ...names('►Frac', '►Dec', '³', '∛('), nth, ...names('fMin(', 'fMax('),
        derive, integrate, sum, log, token('piecewise('), { label: 'Numeric Solver…', action:'solver' },
      ],
    },
    {
      title: 'NUM',
      items: [
        abs, ...names('round(', 'iPart(', 'fPart(', 'int(', 'min(', 'max(', 'lcm(', 'gcd(', 'remainder('),
        mixedToggle, toggle, mixed, fraction,
      ],
    },
    { title: 'CMPLX', items: names('conj(', 'real(', 'imag(', 'angle(', 'abs(', '►Rect', '►Polar') },
    { title: 'PROB', items: names('rand', 'nPr', 'nCr', '!', 'randInt(', 'randNorm(', 'randBin(', 'randIntNoRep(') },
    fracTab,
  ],
  test: [
    { title: 'TEST', items: names('=', '≠', '>', '≥', '<', '≤') },
    { title: 'LOGIC', items: names('and', 'or', 'xor', 'not(') },
  ],
  angle: [{ title: 'ANGLE', items: [
    ...names('°', '′'), token('rad', 'ʳ'), ...names('►DMS', 'R►Pr(', 'R►Pθ(', 'P►Rx(', 'P►Ry('),
  ] }],
  frac: [fracTab],
  func: [{ title: 'FUNC', items: [
    abs, derive, integrate, sum, template('√(', 'mp:sqrt', '√('), nth, log, ...names('nPr', 'nCr', '!'),
  ] }],
  mtrx: [{title:'NAMES',items:names(...matrixNames)},
    {title:'MATH',items:names(...matrixCommands)},
    {title:'EDIT',items:names(...matrixNames)}],
  yvar: [{ title: 'YVAR', items: names(...Array.from('1234567890', number => 'Y' + number)) }],
  ypar: [{ title:'YVAR', items:names(...Array.from('123456', i=>['X'+i+'T','Y'+i+'T']).flat()) }],
  ypolar: [{ title:'YVAR', items:names(...Array.from('123456',i=>'r'+i)) }],
  ysequence: [{ title:'YVAR', items:names('u','v','w') }],
  list:[
    {title:'NAMES',items:names(...baseLists)},
    {title:'OPS',items:[...names('SortA(','SortD(','dim(','Fill(','seq(','cumSum(','ΔList(','Select(','augment('),
      ...names(listToMatrix,matrixToList,'∟')]},
    {title:'MATH',items:names('min(','max(','mean(','median(','sum(','prod(','stdDev(','variance(')},
  ],
  distr:[
    {title:'DISTR',items:names(...distributionCommands.filter(name=>!shadeKind(name)).map(name=>name+'('))},
    {title:'DRAW',items:names(...distributionCommands.filter(shadeKind).map(name=>name+'('))},
  ],
} satisfies Record<string, readonly Tab[]>

export type MenuGroup = keyof typeof menus
export function itemsForMenu(group:MenuGroup,tab:number,lists:Readonly<Record<string,readonly string[]>>):readonly MenuItem[] {
  return group==='list'&&tab===0?names(...Object.keys(lists)):menus[group][tab].items
}

export const menuIndex = (key: string): number => {
  if (/^[1-9]$/u.test(key)) return Number(key) - 1
  if (key === '0') return 9
  if (/^[A-Z]$/u.test(key)) return key.charCodeAt(0) - 55
  return -1
}

export const menuLabel = (index: number): string =>
  index < 9 ? String(index + 1) : index === 9 ? '0' : String.fromCharCode(index + 55)
