import type { BasicExpression,WorkingState } from './basic-expression'
import { hasArchiveValue,isArchivable } from './archive'
import { argumentsOf } from './basic-source'
import { clockSetters,formatCommands,modeCommands,plotTypesCommands } from './catalog-commands'
import { clockCommand } from './clock-commands'
import { CalcError } from './errors'
import { graphColors,graphModes,graphStyles } from './graph-state'
import type { Modes } from './modes'
import { baseLists,marks,type StatPlot } from './stats-state'
import { isListName } from './tokens'

function count(args:readonly string[][],min:number,max=min) {
  if(args.length<min||args.length>max)throw new CalcError('ARGUMENT',0)
}
const typeOfPlot={Boxplot:'Box',ModBoxplot:'Modified box',NormProbPlot:'Normal probability'} as const
const plotType=(name:string):StatPlot['type']=>typeOfPlot[name as keyof typeof typeOfPlot]??name as StatPlot['type']
const colors=['Blue','White','Gray','Gray','Green','Gray','Gray','Blue','Blue','Gray','White','Gray','Gray','Gray','Gray'] as const

export function applyCalculatorCommand(input:readonly string[],state:WorkingState,expr:BasicExpression):boolean {
  const [op,...rest]=input
  const args=()=>argumentsOf(rest,op.endsWith('('))
  const int=(tokens:string[],min:number,max:number)=>{
    const value=expr.real(tokens)
    if(!value.isInteger()||value.lt(min)||value.gt(max))throw new CalcError('DOMAIN',0)
    return value.toNumber()
  }
  const {modes,graph,stats}=state
  if(op==='Pmt_End'||op==='Pmt_Bgn') {
    count(args(),0);state.program={...state.program,finance:{...state.program.finance,begin:op==='Pmt_Bgn'}}
  } else if(op==='Archive'||op==='UnArchive') {
    const data=args();count(data,1,99)
    const {program}=state,next=new Set(program.archived)
    for(const tokens of data) {
      const name=tokens[0]==='prgm'?'prgm:'+tokens.slice(1).join(''):tokens.join('')
      if(!isArchivable(name))throw new CalcError('VARIABLE',0)
      if(!hasArchiveValue(name,state))throw new CalcError('UNDEFINED',0)
      if(op==='Archive')next.add(name)
      else next.delete(name)
    }
    state.program={...program,archived:[...next]}
  } else if(Object.hasOwn(modeCommands,op)) {
    count(args(),0)
    const mode=modeCommands[op]
    state.modes={...modes,...mode}
    const style=mode.style
    if(style) {
      const index=graphStyles.indexOf(style.toLowerCase() as typeof graphStyles[number])
      state.graph={...graph,equations:Object.fromEntries(graphModes.map(name=>[name,graph.equations[name].map(e=>({...e,style:index}))])) as typeof graph.equations}
    }
  } else if(Object.hasOwn(formatCommands,op)) {
    const data=args()
    count(data,0,op==='GridLine'||op==='GridDot'?1:0)
    state.graph={...graph,format:{...graph.format,...formatCommands[op],...(data.length?{gridColor:colors[int(data[0],10,24)-10]}:{})}}
  } else if((clockSetters as readonly string[]).includes(op)) {
    const value=clockCommand(op,args().map(arg=>expr.real(arg)),modes.clock)
    state.modes={...modes,clock:value as Modes['clock']}
  } else if(op==='Fix') {
    const data=args();count(data,1)
    state.modes={...modes,digits:String(int(data[0],0,9)) as Modes['digits']}
  } else if(op==='IndpntAuto'||op==='IndpntAsk'||op==='DependAuto'||op==='DependAsk') {
    count(args(),0)
    state.graph={...graph,table:{...graph.table,[op.startsWith('Indpnt')?'independent':'dependent']:op.endsWith('Ask')?'Ask':'Auto'}}
  } else if(op==='AxesOff'||op==='AxesOn'||op==='BorderColor') {
    const data=args();count(data,op==='BorderColor'?1:0,op==='AxesOff'?0:1)
    const color=data.length?colors[int(data[0],10,24)-10]:'Gray'
    state.graph={...graph,format:{...graph.format,...(op==='BorderColor'?{border:color}:
      {axes:op==='AxesOff'?'AxesOff':color==='Blue'||color==='Green'?color:'Light'})}}
  } else if(op==='GraphColor('||op==='GraphStyle('||op==='FnOn'||op==='FnOff') {
    const data=args(),range=op==='GraphColor('||op==='GraphStyle('
    if(range)count(data,2)
    const options=range?data.slice(0,1):data
    const indices=options.map(item=>int(item,0,10)).map(n=>n===0||n===10?9:n-1)
    const patch=range?op==='GraphStyle('?{style:int(data[1],1,graphStyles.length)-1}:
      {color:(int(data[1],10,24)-10)%graphColors.length}:{enabled:op==='FnOn'}
    state.graph={...graph,equations:{...graph.equations,FUNC:graph.equations.FUNC.map((e,i)=>
      !indices.length||indices.includes(i)?{...e,...patch}:e)}}
  } else if(op==='PlotsOn'||op==='PlotsOff') {
    const selected=args().map(item=>int(item,1,3)-1)
    state.stats={...stats,plots:stats.plots.map((plot,i)=>!selected.length||selected.includes(i)?{...plot,enabled:op==='PlotsOn'}:plot) as typeof stats.plots}
  } else if(/^Plot[1-3]\($/u.test(op)) {
    const data=args();count(data,2,5)
    const name=data[0][0],x=data[1][0]
    if(!(plotTypesCommands as readonly string[]).includes(name)||!isListName(x))throw new CalcError('ARGUMENT',0)
    const i=Number(op[4])-1,plots=[...stats.plots] as typeof stats.plots
    const type=plotType(name),paired=type==='Scatter'||type==='xyLine'
    const y=paired?data[2]?.[0]:undefined
    if(paired&&!isListName(y))throw new CalcError('ARGUMENT',0)
    const freq=!paired&&isListName(data[2]?.[0])?data[2][0]:plots[i].frequency
    const mark=data[3]?.length?marks[int(data[3],1,3)-1]:plots[i].mark
    const color=data[4]?.length?(int(data[4],10,24)-10)%graphColors.length:plots[i].color
    plots[i]={...plots[i],enabled:true,type,x,...(y?{y}:{}),frequency:freq,mark,color}
    state.stats={...stats,plots}
  } else if(op==='SetUpEditor'||op==='ClrAllLists') {
    const requested=args(),names=requested.length?requested.map(item=>item.join('')):[...baseLists]
    if(op==='ClrAllLists')count(requested,0)
    if(names.length>20||names.some(name=>!isListName(name)))throw new CalcError('VARIABLE',0)
    if(new Set(names).size!==names.length)throw new CalcError('DUPLICATE',0)
    const lists={...stats.lists}
    if(op==='ClrAllLists')for(const key of Object.keys(lists))lists[key]=[]
    else for(const name of names)lists[name]??=[]
    state.stats={...stats,lists,columns:op==='SetUpEditor'?names:stats.columns}
  } else if(op==='Clear Entries') {
    count(args(),0);state.home={...state.home,entries:[],recallIndex:null}
  } else if(/^SEQ\(n(?:\+[12])?\)$/u.test(op)) {
    count(args(),0)
    state.graph={...graph,sequenceOffset:op==='SEQ(n+1)'?1:op==='SEQ(n+2)'?2:0}
  } else return false
  return true
}
