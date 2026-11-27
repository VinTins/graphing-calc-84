import type Decimal from 'decimal.js'
import { BasicExpression,type WorkingState } from './basic-expression'
import { argumentsOf } from './basic-source'
import { CalcError } from './errors'
import { activeWindow } from './graph-state'
import { D } from './numbers'
import { drawCommands,drawStoreCommands,pointCommands } from './program-commands'
import { maxGraphics,type ProgramGraphic,type ProgramRun } from './program-runtime-state'

export const programColors=['#2a77dd','#e65555','#12181a','#d76db8','#4cbb71','#ef9a43','#9e673d','#263b74',
  '#72b9ff','#e7be63','#ecf0f0','#acb7b5','#808f8d','#5c6c6b','#3d4545'] as const
export const pixelWidth=265,pixelHeight=165
const argCount=(args:unknown[],low:number,high=low):void=>{
  if(args.length<low||args.length>high||args.some(arg=>Array.isArray(arg)&&!arg.length))throw new CalcError('ARGUMENT',0)
}
const integer=(value:Decimal,min:number,max:number):number=>{
  if(!value.isInteger()||value.lt(min)||value.gt(max))throw new CalcError('DOMAIN',0)
  return value.toNumber()
}
const xy=(a:Decimal,b:Decimal):[string,string]=>[a.toString(),b.toString()]
const color=(n?:Decimal)=>n===undefined?0:integer(n,10,24)-10

function add(run:ProgramRun,entry:ProgramGraphic):void {
  if(run.graphics.length>=maxGraphics)throw new CalcError('MEMORY',0)
  run.graphics.push(entry)
}

function drawPoint(op:string,args:string[][],run:ProgramRun,expr:BasicExpression):void {
  const pixel=op.startsWith('Pxl'), remove=op.endsWith('Off('),toggle=op.endsWith('Change(')
  argCount(args,2,pixel?(remove?2:3):(remove?3:4))
  const [a,b,c,d]=args.map(tokens=>expr.real(tokens))
  if(pixel) {integer(a,0,pixelHeight-1);integer(b,0,pixelWidth-1)}
  const point=pixel?xy(b,a):xy(a,b),space=pixel?'pixel':'graph'
  const duplicate=run.graphics.findIndex(entry=>entry.type==='point'&&entry.space===space&&String(entry.points[0])===String(point))
  if(duplicate>=0&&(remove||toggle))run.graphics.splice(duplicate,1)
  else if(!remove&&duplicate<0)add(run,{type:'point',space,points:[point],color:color(pixel?c:d),
    ...(!pixel&&c?{mark:integer(c,1,3) as 1|2|3}:{})})
}

export function pixelValue(args:string[][],run:ProgramRun,expr:BasicExpression):Decimal {
  argCount(args,2)
  const row=integer(expr.real(args[0]),0,pixelHeight-1),column=integer(expr.real(args[1]),0,pixelWidth-1)
  const active=run.graphics.some(item=>item.type==='point'&&item.space==='pixel'&&item.points[0][0]===String(column)&&item.points[0][1]===String(row))
  return new D(Number(active))
}

const pointOps=new Set(['Pt-On(','Pt-Off(','Pt-Change(','Pxl-On(','Pxl-Off(','Pxl-Change('])
const operations=new Set<string>([...drawCommands,...drawStoreCommands,...pointCommands])
export const isDrawingCommand=(op:string):boolean=>operations.has(op)&&op!=='pxl-Test('&&op!=='Pen'

function storageSlot(args:string[][],expr:BasicExpression,prefix:string):string {
  argCount(args,1)
  const label=args[0][0]
  if(args[0].length===1&&label.startsWith(prefix)&&/^[0-9]$/u.test(label.slice(prefix.length)))return label.at(-1)!
  return String(integer(expr.real(args[0]),0,9))
}

export function drawing(tokens:readonly string[],run:ProgramRun,state:WorkingState,expr:BasicExpression):boolean {
  const [op,...rest]=tokens
  const args=argumentsOf(rest,op.endsWith('('))
  const values=()=>args.map(tokens=>expr.real(tokens))
  const window=activeWindow(state.graph,state.modes)
  if(op==='ClrDraw') {
    argCount(args,0);run.graphics=[]
  } else if(pointOps.has(op))drawPoint(op,args,run,expr)
  else if(op==='Line(') {
    argCount(args,4,6)
    const [a,b,c,d,on,ink]=values()
    const points=[xy(a,b),xy(c,d)]
    if(on?.isZero())run.graphics=run.graphics.filter(item=>item.type!=='line'||String(item.points)!==String(points))
    else add(run,{type:'line',space:'graph',points,color:color(ink??(on?.gte(10)?on:undefined))})
  } else if(op==='Horizontal'||op==='Vertical') {
    argCount(args,1,2)
    const [position,ink]=values()
    const horizontal=op==='Horizontal'
    const points=horizontal?[xy(new D(window.Xmin),position),xy(new D(window.Xmax),position)]:[
      xy(position,new D(window.Ymin)),xy(position,new D(window.Ymax))]
    add(run,{type:'line',space:'graph',points,color:color(ink)})
  } else if(op==='Circle(') {
    argCount(args,3,5)
    const [a,b,radius,ink]=values()
    if(radius.lte(0))throw new CalcError('DOMAIN',0)
    add(run,{type:'circle',space:'graph',points:[xy(a,b)],radius:radius.toString(),color:color(ink?.gte(10)?ink:undefined)})
  } else if(op==='Text(') {
    argCount(args,3,30)
    const row=integer(expr.real(args[0]),-1,pixelHeight-1),column=integer(expr.real(args[1]),0,pixelWidth-1)
    const text=args.slice(2).map(value=>expr.display(value)).join('')
    add(run,{type:'text',space:'pixel',points:[[String(column),String(Math.max(0,row))]],label:text.slice(0,999),color:state.program.textColor})
  } else if(op==='TextColor(') {
    argCount(args,1)
    state.program={...state.program,textColor:color(expr.real(args[0]))}
    return true
  } else if(op==='DrawF'||op==='DrawInv'||op==='Tangent('||op==='Shade(') {
    drawFunction(op,args,run,state,expr)
  } else if(op==='StoPic'||op==='RclPic') {
    const name=storageSlot(args,expr,'Pic')
    if(op==='StoPic') {
      const {program}=state
      state.program={...program,pictures:{...program.pictures,[name]:structuredClone(run.graphics)}}
      return true
    }
    const picture=state.program.pictures[name]
    if(!picture)throw new CalcError('UNDEFINED',0)
    if(picture.length+run.graphics.length>maxGraphics)throw new CalcError('MEMORY',0)
    run.graphics.push(...structuredClone(picture))
  } else if(op==='StoGDB'||op==='RclGDB') {
    const name=storageSlot(args,expr,'GDB')
    if(op==='StoGDB') {
      const {program,graph,modes}=state
      state.program={...program,graphDatabases:{...program.graphDatabases,[name]:{graph,mode:modes.graph}}}
      return true
    }
    const saved=state.program.graphDatabases[name]
    if(!saved)throw new CalcError('UNDEFINED',0)
    state.graph={...state.graph,equations:saved.graph.equations,windows:saved.graph.windows,format:saved.graph.format,
      sequenceOffset:saved.graph.sequenceOffset,plot:null}
    state.modes={...state.modes,graph:saved.mode}
  } else if(op==='BackgroundOn'||op==='BackgroundOff') {
    const slot=op==='BackgroundOn'?storageSlot(args,expr,'Image'):null
    if(slot&&!state.program.pictures[slot])throw new CalcError('UNDEFINED',0)
    if(slot===null)argCount(args,0)
    state.program={...state.program,background:slot}
  } else return false
  run.surface='graph'
  return true
}

function drawFunction(op:string,args:string[][],run:ProgramRun,state:WorkingState,expr:BasicExpression):void {
  const shaded=op==='Shade(',tangent=op==='Tangent('
  argCount(args,shaded||tangent?2:1,shaded?7:tangent?3:2)
  const viewport=activeWindow(state.graph,state.modes)
  const left=shaded&&args[2]?expr.real(args[2]):new D(viewport.Xmin)
  const right=shaded&&args[3]?expr.real(args[3]):new D(viewport.Xmax)
  if(left.gte(right))throw new CalcError('BOUND',0)
  const original=state.memory
  const at=(tokens:string[],x:Decimal):Decimal|undefined=>{
    state.memory={...original,variables:{...original.variables,X:x.toString()}}
    try {return expr.real(tokens)}
    catch(error) {if(error instanceof CalcError&&['DOMAIN','DIVIDE BY 0','OVERFLOW','NONREAL ANS'].includes(error.code))return undefined;throw error}
    finally {state.memory=original}
  }
  const ink=color(args[shaded?6:tangent?2:1]?expr.real(args[shaded?6:tangent?2:1]):undefined)
  if(tangent) {
    const x=expr.real(args[1]),mid=at(args[0],x),delta=D.max('.0001',x.abs().times('1e-8'))
    const before=at(args[0],x.minus(delta)),after=at(args[0],x.plus(delta))
    if(!mid||!before||!after)throw new CalcError('DOMAIN',0)
    const slope=after.minus(before).div(delta.times(2))
    const image=(p:Decimal)=>xy(p,mid.plus(p.minus(x).times(slope)))
    add(run,{type:'line',space:'graph',points:[image(left),image(right)],color:ink})
    return
  }
  let points:[string,string][]=[],top:[string,string][]=[]
  const flush=()=>{
    if(points.length>1)add(run,{type:'path',space:'graph',points:shaded?[...points,...top.reverse()]:points,color:ink,...(shaded?{fill:true}:{})})
    points=[];top=[]
  }
  for(let i=0;i<=100;i++) {
    const x=left.plus(right.minus(left).times(i).div(100)),y=at(args[0],x)
    const upper=shaded?at(args[1],x):undefined
    if(y===undefined||(shaded&&upper===undefined)) {flush();continue}
    const previous=points.at(-1), range=new D(viewport.Ymax).minus(viewport.Ymin)
    if(!shaded&&previous&&new D(previous[1]).isNeg()!==y.isNeg()&&y.minus(previous[1]).abs().gt(range.times(2)))flush()
    points.push(op==='DrawInv'?xy(y,x):xy(x,y))
    if(upper!==undefined)top.push(xy(x,upper))
  }
  flush()
}
