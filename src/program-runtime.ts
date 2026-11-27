import { BasicMachine } from './basic-machine'
import type { WorkingState } from './basic-expression'
import { ProgramError } from './basic-source'
import type { Modifier } from './calculator'
import type { CalculatorStore } from './calculator-state'
import { CalcError } from './errors'
import { activeWindow } from './graph-state'
import { keyRows } from './keys'
import { D } from './numbers'
import { newRun,type ProgramRun } from './program-runtime-state'
import { editTokens,type EditKey } from './token-editor'

const keyCodes=new Map(keyRows.flatMap((row,i)=>row.map((key,j)=>[key.id,(i+1)*10+j+1] as const)))
for(const [key,code] of [['left',24],['up',25],['right',26],['down',34]] as const)keyCodes.set(key,code)

export class ProgramRuntime {
  private readonly machine=new BasicMachine()
  private timer:ReturnType<typeof setTimeout>|undefined
  private lastKey=0

  constructor(private readonly store:CalculatorStore,private readonly key:(id:string,modifier:Modifier)=>EditKey) {}

  get active():ProgramRun|null {
    const {screen,program}=this.store.state
    return screen.kind==='program'&&program.view.kind==='run'?program.run:null
  }

  start(name:string):void {
    this.lastKey=0
    clearTimeout(this.timer)
    const run=newRun(name),state={...this.store.state}
    run.graphics=structuredClone(state.program.drawing)
    try {
      this.machine.program(state,name)
    } catch(error) {
      this.fail(state,run,error)
      return
    }
    this.store.patch({program:{...state.program,view:{kind:'run'},run},screen:{kind:'program'}})
    this.pump()
  }

  resume():void {
    clearTimeout(this.timer)
    this.schedule()
  }

  exit():void {
    clearTimeout(this.timer)
    const {program}=this.store.state
    this.store.patch({program:{...program,view:{kind:'menu',tab:0,selected:0},run:null},screen:{kind:'home'}})
  }

  press(id:string,modifier:Modifier):void {
    const current=this.active
    if(!current)return
    if(current.status!=='running') {if(id==='enter'||id==='clear'||id==='on')this.exit();return}
    const run=structuredClone(current),state={...this.store.state}
    if(id==='on') {
      const error=new CalcError('BREAK',0)
      this.fail(state,run,this.lastStatement(state,run,error))
      return
    }
    const pending=run.pending
    if(!pending||pending.kind==='wait') {
      this.lastKey=keyCodes.get(id)??this.lastKey
      return
    }
    if(pending.kind==='input'&&id!=='enter') {
      const edit=editTokens(pending.draft,pending.cursor,id,this.key(id,modifier))
      if(edit&&edit.draft.length<=999)Object.assign(pending,edit)
    } else if(pending.kind==='menu'&&id!=='enter') {
      if(id==='up'||id==='down')pending.selected=(pending.selected+(id==='up'?-1:1)+pending.options.length)%pending.options.length
      else if(/^[1-9]$/u.test(id)&&Number(id)<=pending.options.length) {
        pending.selected=Number(id)-1
        this.advance(state,run)
        return
      }
    } else if(pending.kind==='graphInput'&&id!=='enter') {
      const w=activeWindow(state.graph,state.modes)
      const dx=new D(w.Xmax).minus(w.Xmin).div(100).times(modifier==='second'?10:1)
      const dy=new D(w.Ymax).minus(w.Ymin).div(100).times(modifier==='second'?10:1)
      if(id==='left'||id==='right')pending.x=D.max(w.Xmin,D.min(w.Xmax,new D(pending.x).plus(id==='left'?dx.neg():dx))).toString()
      if(id==='up'||id==='down')pending.y=D.max(w.Ymin,D.min(w.Ymax,new D(pending.y).plus(id==='down'?dy.neg():dy))).toString()
    } else if(id==='enter') {
      this.advance(state,run)
      return
    }
    this.save(state,run)
  }

  private advance(state:WorkingState,run:ProgramRun):void {
    try {
      this.machine.enter(run,state)
      this.save(state,run)
      this.pump()
    } catch(error) {
      this.fail(state,run,error instanceof CalcError?this.lastStatement(state,run,error):error)
    }
  }

  private lastStatement(state:WorkingState,run:ProgramRun,error:CalcError):CalcError {
    const frame=run.frames.at(-1)
    if(!frame)return error
    const instruction=this.machine.program(state,frame.name).instructions[Math.max(0,frame.pc-1)]
    return new ProgramError(error,frame.name,instruction?.line??0,(instruction?.offset??0)+error.position)
  }

  private fail(state:WorkingState,run:ProgramRun,cause:unknown):void {
    clearTimeout(this.timer)
    if(!(cause instanceof CalcError))throw cause
    run.pending=null
    run.frames=[]
    run.status='stopped'
    this.save(state,run)
    this.store.patch({screen:{kind:'error',code:cause.code,at:cause instanceof ProgramError?cause.cursor:cause.position,selected:0,
      ...(cause instanceof ProgramError?{fromProgram:{name:cause.nameOfProgram,line:cause.line}}:{})}})
  }

  private save(state:WorkingState,run:ProgramRun):void {
    this.store.patch({home:state.home,memory:state.memory,graph:state.graph,matrix:state.matrix,stats:state.stats,modes:state.modes,
      program:{...state.program,run,drawing:run.graphics}})
  }

  private pump():void {
    const current=this.active
    if(current?.status!=='running')return
    const run=structuredClone(current),state={...this.store.state}
    if(run.pending?.kind==='wait'&&run.pending.until<=Date.now())run.pending=null
    if(run.pending) {this.schedule();return}
    const start=performance.now()
    try {
      for(let i=0;i<96&&run.status==='running'&&!run.pending&&performance.now()-start<8;i++) {
        this.machine.step(state,run,()=>{const code=this.lastKey;this.lastKey=0;return code})
      }
    } catch(error) {
      this.fail(state,run,error)
      return
    }
    this.save(state,run)
    this.schedule()
  }

  private schedule():void {
    const run=this.active
    if(run?.status!=='running')return
    if(!run.pending)this.timer=setTimeout(()=>this.pump(),4)
    else if(run.pending.kind==='wait')this.timer=setTimeout(()=>this.pump(),Math.max(4,run.pending.until-Date.now()))
  }
}
