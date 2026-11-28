import { CasClient } from './cas-client'
import type { CalculatorStore } from './calculator-state'
import { runTransform } from './engineering-transforms'
import { engineeringMenu, transformChoices, validEngineeringField, type EngineeringAttempt,
  type EngineeringTool, type Transform } from './engineering-state'

export class EngineeringController {
  private worker?:CasClient

  constructor(private readonly store:CalculatorStore,private readonly redraw:()=>void) {}

  get busy():boolean {return !!this.worker}

  open(tool:EngineeringTool):void {
    if (!this.busy) this.store.patch({screen:{kind:'engineering',tool}})
  }

  back():void {
    const screen=this.store.state.screen
    if (screen.kind==='engineering'&&!this.busy)
      this.store.patch({screen:{kind:'menu',group:'engineering',tab:0,
        selected:engineeringMenu.findIndex(([tool])=>tool===screen.tool)}})
  }

  edit(name:string,value:string):void {
    const {engineering,screen}=this.store.state
    if (screen.kind!=='engineering'||this.busy||!validEngineeringField(screen.tool,name,value)) return
    const current=engineering.drafts[screen.tool]
    if (current[name]===value) return
    const fields={...current,[name]:value}
    if (screen.tool==='transform'&&name==='kind') {
      const {from,to}=transformChoices[value as Transform]
      Object.assign(fields,{from,to})
    }
    this.store.patch({engineering:{...engineering,drafts:{...engineering.drafts,[screen.tool]:fields}}})
  }

  submit():void {
    const {engineering,screen}=this.store.state
    if (screen.kind!=='engineering'||this.busy) return
    const {tool}=screen,fields={...engineering.drafts[tool]}
    if (tool!=='transform') {this.save(tool,{fields});return}
    const worker=new CasClient()
    this.worker=worker
    this.redraw()
    void runTransform(worker,fields.kind as Transform,fields.expression,fields.from,fields.to).then(text=>{
      this.save(tool,{fields,transform:{kind:'result',text}})
    },(error:unknown)=>{
      const text=error instanceof Error?error.message:'Giac could not evaluate this transform.'
      this.save(tool,{fields,transform:{kind:'error',text}})
    }).finally(()=>{
      worker.cancel()
      this.worker=undefined
      this.redraw()
    })
  }

  cancel():void {this.worker?.cancel()}

  private save(tool:EngineeringTool,attempt:EngineeringAttempt):void {
    const {engineering,screen}=this.store.state
    if (screen.kind==='engineering'&&screen.tool===tool)
      this.store.patch({engineering:{...engineering,attempts:{...engineering.attempts,[tool]:attempt}}})
  }
}
