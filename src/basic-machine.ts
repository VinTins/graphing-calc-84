import { BasicExpression,tokenizeBasicExpression,type WorkingState } from './basic-expression'
import { argumentsOf,compileProgram,labelOf,ProgramError,type CompiledProgram,type Instruction } from './basic-source'
import { CalcError } from './errors'
import { activeWindow,graphColors,graphStyles } from './graph-state'
import { isMatrixName } from './matrix-catalog'
import { D } from './numbers'
import { drawCommands,drawStoreCommands,isProgramCall,isProgramName,isStringName,pointCommands } from './program-commands'
import { drawing,pixelValue } from './program-draw'
import { emptyOutput,homeColumns,homeRows,inputTarget,maxFrames,type ProgramFrame,type ProgramRun } from './program-runtime-state'
import { isListName,isVariable } from './tokens'

const limit=2_000_000
const drawingOps=new Set<string>([...drawCommands,...pointCommands.filter(token=>token!=='pxl-Test('),...drawStoreCommands])
const controlCondition=(value:InstanceType<typeof D>):boolean=>!value.isZero()
const integer=(value:InstanceType<typeof D>,lo:number,hi:number):number=>{
  if(!value.isInteger()||value.lt(lo)||value.gt(hi))throw new CalcError('DOMAIN',0)
  return value.toNumber()
}
function count(args:unknown[],min:number,max=min):void {
  if(args.length<min||args.length>max||args.some(arg=>Array.isArray(arg)&&!arg.length))throw new CalcError('ARGUMENT',0)
}
function output(run:ProgramRun,text:string):void {
  const content=Array.from(text)
  do {
    if(run.row>=homeRows) {run.lines.shift();run.lines.push('');run.row=homeRows-1}
    run.lines[run.row++]=content.splice(0,homeColumns).join('')
  } while(content.length)
  run.surface='home'
}

function outputAt(run:ProgramRun,row:number,col:number,text:string):void {
  const cells=Array.from(text)
  for(let r=row;r<homeRows&&cells.length;r++) {
    const start=r===row?col:0
    const line=Array.from(run.lines[r].padEnd(start,' '))
    const next=cells.splice(0,homeColumns-start)
    line.splice(start,next.length,...next)
    run.lines[r]=line.slice(0,homeColumns).join('')
  }
  run.surface='home'
}

function storeVariable(state:WorkingState,name:string,value:InstanceType<typeof D>):void {
  if(!value.isFinite())throw new CalcError('OVERFLOW',0)
  state.memory={...state.memory,variables:{...state.memory.variables,[name]:value.toString()}}
}

function go(frame:ProgramFrame,program:CompiledProgram,label:string):void {
  const position=program.labels.get(label)
  if(position===undefined)throw new CalcError('LABEL',0)
  for(const key of Object.keys(frame.loops)) {
    const index=Number(key),after=program.instructions[index]?.jump??0
    if(position<=index||position>=after)delete frame.loops[index]
  }
  frame.pc=position+1
}

function del(state:WorkingState,name:string):void {
  if(isVariable(name)) {
    const variables={...state.memory.variables};delete variables[name]
    state.memory={...state.memory,variables}
  } else if(isStringName(name)) {
    const strings={...state.program.strings};delete strings[name]
    state.program={...state.program,strings}
  } else if(isMatrixName(name)) {
    const values={...state.matrix.values};delete values[name]
    state.matrix={...state.matrix,values}
  } else if(isListName(name)) {
    const lists={...state.stats.lists}
    if(/^L[1-6]$/u.test(name))lists[name]=[]
    else delete lists[name]
    state.stats={...state.stats,lists,columns:state.stats.columns.filter(list=>Object.hasOwn(lists,list))}
  } else throw new CalcError('VARIABLE',0)
}

export class BasicMachine {
  private readonly cached=new Map<string,{source:string[][];program:CompiledProgram}>()

  program(state:WorkingState,name:string):CompiledProgram {
    const source=state.program.programs[name]
    if(!source)throw new CalcError('UNDEFINED',0)
    const known=this.cached.get(name)
    if(known?.source===source)return known.program
    const program=compileProgram(name,source)
    this.cached.set(name,{source,program})
    return program
  }

  expression(state:WorkingState,run:ProgramRun,key:()=>number=()=>0):BasicExpression {
    const expr:BasicExpression=new BasicExpression(state,key,(name,args)=>name==='pxl-Test('?pixelValue(args,run,expr):undefined)
    return expr
  }

  step(state:WorkingState,run:ProgramRun,key:()=>number=()=>0,now=Date.now()):void {
    if(run.status!=='running'||run.pending)return
    const frame=run.frames.at(-1)
    if(!frame) {this.complete(run);return}
    const program=this.program(state,frame.name)
    const index=frame.pc, instruction=program.instructions[index]
    if(!instruction) {
      run.frames.pop()
      if(!run.frames.length)this.complete(run)
      return
    }
    try {
      if(run.executed>=limit)throw new CalcError('ITERATIONS',0)
      run.executed++
      frame.pc++
      this.execute(state,run,frame,program,instruction,index,this.expression(state,run,key),now)
      if(run.status==='running'&&!run.pending&&!run.frames.length)this.complete(run)
    } catch(error) {
      if(!(error instanceof CalcError)||error instanceof ProgramError)throw error
      throw new ProgramError(error,frame.name,instruction.line,instruction.offset+error.position)
    }
  }

  private complete(run:ProgramRun):void {
    run.frames=[];run.pending=null;run.status='done'
  }

  private execute(state:WorkingState,run:ProgramRun,frame:ProgramFrame,program:CompiledProgram,instruction:Instruction,index:number,
    expr:BasicExpression,now:number):void {
    const [op,...rest]=instruction.tokens
    const args=()=>argumentsOf(rest,op.endsWith('('))
    if(op==='If'||op==='While') {
      if(!controlCondition(expr.real(rest)))frame.pc=instruction.jump!
    } else if(op==='Else')frame.pc=instruction.jump!
    else if(op==='Then'||op==='Lbl'||op==='Repeat')return
    else if(op==='For(') {
      const items=args();count(items,3,4)
      const name=items[0][0]
      if(items[0].length!==1||!isVariable(name))throw new CalcError('VARIABLE',0)
      const start=expr.real(items[1]),end=expr.real(items[2]),step=items[3]?expr.real(items[3]):new D(1)
      if(step.isZero())throw new CalcError('INCREMENT',0)
      storeVariable(state,name,start)
      if(step.isNeg()?start.lt(end):start.gt(end))frame.pc=instruction.jump!
      else frame.loops[index]={variable:name,end:end.toString(),step:step.toString()}
    } else if(op==='End') {
      const start=instruction.opener!,opening=program.instructions[start],entry=opening.tokens[0]
      if(entry==='While')frame.pc=start
      if(entry==='Repeat'&&!controlCondition(expr.real(opening.tokens.slice(1))))frame.pc=start+1
      if(entry==='For(') {
        const work=frame.loops[start]
        if(!work)throw new CalcError('SYNTAX',0)
        const stateVariable=expr.real([work.variable]).plus(work.step)
        storeVariable(state,work.variable,stateVariable)
        if(new D(work.step).isNeg()?stateVariable.gte(work.end):stateVariable.lte(work.end))frame.pc=start+1
        else delete frame.loops[start]
      }
    } else if(op==='Goto')go(frame,program,labelOf(rest))
    else if(op==='Menu(') {
      const items=args();count(items,3,19)
      if(items.length%2===0)throw new CalcError('ARGUMENT',0)
      const options=[]
      for(let i=1;i<items.length;i+=2)options.push({title:expr.display(items[i]),label:labelOf(items[i+1])})
      run.pending={kind:'menu',title:expr.display(items[0]),options,selected:0}
    } else if(op==='IS>('||op==='DS<(') {
      const items=args();count(items,2)
      const name=items[0][0]
      if(items[0].length!==1||!isVariable(name))throw new CalcError('VARIABLE',0)
      const increasing=op==='IS>(',value=expr.real([name]).plus(increasing?1:-1),check=expr.real(items[1])
      storeVariable(state,name,value)
      if(increasing?value.gt(check):value.lt(check))frame.pc++
    } else if(isProgramCall(op)||op==='prgm') {
      const name=isProgramCall(op)?op.slice(5):rest.join('')
      if(!isProgramName(name)||(isProgramCall(op)&&rest.length))throw new CalcError('SYNTAX',0)
      if(run.frames.length>=maxFrames)throw new CalcError('MEMORY',0)
      this.program(state,name)
      run.frames.push({name,pc:0,loops:{}})
    } else if(op==='Return')run.frames.pop()
    else if(op==='Stop')this.complete(run)
    else if(op==='Input'||op==='Prompt')this.prompt(state,run,expr,op,args())
    else if(op==='Disp') {
      run.surface='home'
      const items=args()
      for(const item of items)output(run,expr.display(item))
    } else if(op==='Output(') {
      const items=args();count(items,3)
      outputAt(run,integer(expr.real(items[0]),1,homeRows)-1,integer(expr.real(items[1]),1,homeColumns)-1,expr.display(items[2]))
    } else if(op==='ClrHome') {run.lines=emptyOutput();run.row=0;run.surface='home'}
    else if(op==='DispGraph'||op==='Trace')run.surface='graph'
    else if(op==='DispTable'||op==='ClrTable') {
      run.surface='table'
      if(op==='ClrTable')state.graph={...state.graph,table:{...state.graph.table,manual:[],revealed:[]}}
    } else if(op==='Pause'||op==='Wait') {
      const items=args();count(items,op==='Wait'?1:0,op==='Wait'?1:2)
      if(op==='Pause'&&items.length)output(run,expr.display(items[0]))
      const time=items[op==='Pause'?1:0]
      if(time) {
        const seconds=expr.real(time)
        if(seconds.lt(0)||seconds.gt(86400))throw new CalcError('DOMAIN',0)
        if(seconds.gt(0))run.pending={kind:'wait',until:now+seconds.times(1000).ceil().toNumber()}
      } else run.pending={kind:'pause'}
    } else if(op==='DelVar')del(state,rest.join(''))
    else if(op==='Equ►String('||op==='String►Equ(')this.convertEquation(state,expr,op,args())
    else if(['GraphStyle(','GraphColor(','AxesOn','AxesOff','PlotsOn','PlotsOff','FnOn','FnOff'].includes(op))this.graphCommand(state,op,args(),expr)
    else if(drawingOps.has(op)) {
      if(!drawing(instruction.tokens,run,state,expr))throw new CalcError('INVALID',0)
    } else if(op==='"'&&!rest.some(token=>token==='→'))return
    else expr.assign(instruction.tokens)
  }

  private prompt(state:WorkingState,run:ProgramRun,expr:BasicExpression,op:string,args:string[][]):void {
    if(op==='Input'&&!args.length) {
      const window=activeWindow(state.graph,state.modes)
      run.pending={kind:'graphInput',x:new D(window.Xmin).plus(window.Xmax).div(2).toString(),y:new D(window.Ymin).plus(window.Ymax).div(2).toString()}
      run.surface='graph';return
    }
    count(args,1,op==='Input'?2:99)
    let label:string|undefined
    if(op==='Input'&&args.length===2)label=expr.display(args.shift()!)
    const targets=args.map(arg=>{
      if(arg.length!==1||!inputTarget(arg[0]))throw new CalcError('VARIABLE',0)
      return arg[0]
    })
    run.surface='home'
    run.pending={kind:'input',targets,label:label??(op==='Prompt'?targets[0]+'=?':'?'),draft:[],cursor:0}
  }

  private convertEquation(state:WorkingState,expr:BasicExpression,op:string,args:string[][]):void {
    count(args,2)
    const intoString=op==='Equ►String('
    const name=args[intoString?0:1].join(''),index='1234567890'.indexOf(name[1])
    if(!/^Y[0-9]$/u.test(name))throw new CalcError('VARIABLE',0)
    if(intoString) {
      const destination=args[1].join('')
      if(!isStringName(destination))throw new CalcError('VARIABLE',0)
      let printed=''
      for(const token of state.graph.equations.FUNC[index].tokens)printed+=token==='neg'?'-':token
      expr.storeString(destination,printed)
    } else {
      const text=expr.display(args[0])
      const tokens=tokenizeBasicExpression(text)
      state.graph={...state.graph,equations:{...state.graph.equations,FUNC:state.graph.equations.FUNC.map((item,i)=>i===index?{...item,tokens}:item)}}
    }
  }

  private graphCommand(state:WorkingState,op:string,args:string[][],expr:BasicExpression):void {
    const {graph,stats}=state
    if(op==='AxesOn'||op==='AxesOff') {
      state.graph={...graph,format:{...graph.format,axes:op==='AxesOn'?'Light':'AxesOff'}}
    } else if(op==='GraphColor('||op==='GraphStyle(') {
      count(args,2)
      const slot=integer(expr.real(args[0]),0,10),selected=slot===0?9:slot-1
      const value=expr.real(args[1])
      const style=op==='GraphStyle('?{style:integer(value,1,graphStyles.length)-1}:{color:(integer(value,10,24)-10)%graphColors.length}
      state.graph={...graph,equations:{...graph.equations,FUNC:graph.equations.FUNC.map((item,i)=>i===selected?{...item,...style}:item)}}
    } else if(op.startsWith('Plots')) {
      const indices=args.map(item=>integer(expr.real(item),1,3)-1)
      state.stats={...stats,plots:stats.plots.map((item,i)=>!indices.length||indices.includes(i)?{...item,enabled:op==='PlotsOn'}:item) as typeof stats.plots}
    } else {
      const indices=args.map(item=>integer(expr.real(item),0,9))
      state.graph={...graph,equations:{...graph.equations,FUNC:graph.equations.FUNC.map((item,i)=>
        !indices.length||indices.includes(i===9?0:i+1)?{...item,enabled:op==='FnOn'}:item)}}
    }
  }

  enter(run:ProgramRun,state:WorkingState):void {
    const pending=run.pending
    if(!pending)return
    if(pending.kind==='input') {
      const name=pending.targets[0]
      if(!pending.draft.length&&!isStringName(name))throw new CalcError('SYNTAX',0)
      this.expression(state,run).input(pending.draft,name)
      output(run,pending.label+pending.draft.map(token=>token==='neg'?'−':token).join(''))
      const targets=pending.targets.slice(1)
      run.pending=targets.length?{kind:'input',targets,label:targets[0]+'=?',draft:[],cursor:0}:null
    } else if(pending.kind==='menu') {
      const frame=run.frames.at(-1)!
      go(frame,this.program(state,frame.name),pending.options[pending.selected].label)
      run.pending=null
    } else if(pending.kind==='graphInput') {
      storeVariable(state,'X',new D(pending.x));storeVariable(state,'Y',new D(pending.y));run.pending=null
    } else run.pending=null
  }
}
