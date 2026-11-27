import type { Modifier } from './calculator'
import type { CalculatorStore } from './calculator-state'
import { CalcError } from './errors'
import { numericTokens } from './graph-controller'
import { GraphMath } from './graph-math'
import { asReal, D, decode } from './numbers'
import { solveEquation } from './solver-math'
import { solverVariables, type SolverState } from './solver-state'
import { editTokens, type EditKey } from './token-editor'
import { inputText } from './tokens'

export class SolverController {
  constructor(private readonly store:CalculatorStore,private readonly key:(id:string,modifier:Modifier)=>EditKey){}

  private get state():SolverState {return this.store.state.solver}
  private save(changes:Partial<SolverState>):void {this.store.patch({solver:{...this.state,...changes}})}

  open():void {
    const entry=this.store.state.modes.entry
    let solver=this.state
    if(entry!==solver.entry) {
      const [left,right]=solver.sides
      const sides:[string[],string[]]=entry==='CLASSIC'
        ?[['0'],left.length&&right.length?['(',...left,')','-','(',...right,')']:left.length?left:right]
        :[right,['0']]
      solver={...solver,entry,sides,stage:'equation',row:entry==='CLASSIC'?1:0,cursor:0,draft:null,result:undefined}
    }
    this.store.patch({screen:{kind:'solver'},solver})
  }

  press(id:string,modifier:Modifier):void {
    try {
      if(this.state.stage==='equation')this.equation(id,modifier)
      else this.values(id,modifier)
    } catch(error) {
      if(!(error instanceof CalcError))throw error
      const {stage,row,sides,draft}=this.state
      this.save({cursor:Math.min(error.position,(stage==='equation'?sides[row]:draft)?.length??0)})
      this.store.patch({screen:{kind:'error',code:error.code,at:error.position,selected:0,fromSolver:true}})
    }
  }

  private math(variables=this.store.state.memory.variables):GraphMath {
    const {graph,modes,memory,stats,matrix}=this.store.state
    return new GraphMath(graph,modes,{...memory,variables,matrices:matrix.values},stats)
  }

  private equation(id:string,modifier:Modifier):void {
    const {entry,row,sides,cursor}=this.state
    const classic=entry==='CLASSIC',first=classic?1:0
    if(id==='clear'&&(!sides[row]?.length||row===2)) {this.store.patch({screen:{kind:'home'}});return}
    if(id==='graph'||(id==='enter'&&row>=1)) {this.review();return}
    const tokens=sides[row]
    if(id==='up'||id==='down'||id==='enter') {
      const template=tokens?(id==='enter'?undefined:editTokens(tokens,cursor,id)):undefined
      if(template) {this.save({cursor:template.cursor});return}
      const next=Math.max(first,Math.min(2,row+(id==='up'?-1:1)))
      this.save({row:next,cursor:sides[next]?.length??0})
      return
    }
    if(!tokens)return
    const edit=editTokens(tokens,cursor,id,this.key(id,modifier))
    if(!edit)return
    const updated:[string[],string[]]=[...sides]
    updated[row]=edit.draft
    this.save({sides:updated,cursor:edit.cursor,result:undefined})
  }

  private review():void {
    const {sides,entry}=this.state
    const missing=sides.findIndex(tokens=>!tokens.length)
    if(missing>=0) {
      this.save({row:entry==='CLASSIC'?1:missing,cursor:0})
      throw new CalcError('SYNTAX',0)
    }
    const evaluate=this.math(), variables=solverVariables(this.state)
    if(!variables.length)throw new CalcError('VARIABLE',0)
    sides.forEach((tokens,row)=>{
      try {asReal(evaluate.evaluateValue(tokens),0)}
      catch(error) {
        if(!(error instanceof CalcError))throw error
        if(!['DOMAIN','NONREAL ANS','DIVIDE BY 0','OVERFLOW','SINGULARITY'].includes(error.code)) {
          this.save({row:entry==='CLASSIC'?1:row})
          throw error
        }
      }
    })
    this.save({stage:'variables',row:0,draft:null,cursor:0,result:undefined})
  }

  private commitValue(variable?:string):void {
    const {draft}=this.state
    if(!draft?.length)return
    const memory=this.store.state.memory, math=this.math()
    if(variable) {
      const value=math.expression(draft).toString()
      this.store.patch({memory:{...memory,variables:{...memory.variables,[variable]:value}},
        solver:{...this.state,draft:null,cursor:0,result:undefined}})
    } else {
      const value=math.evaluateValue(draft)
      if(!Array.isArray(value)||value.length!==2)throw new CalcError('BOUND',0)
      const low=asReal(value[0],0),high=asReal(value[1],0)
      if(low.gte(high))throw new CalcError('BOUND',0)
      this.save({bounds:[low.toString(),high.toString()],draft:null,cursor:0,result:undefined})
    }
  }

  private values(id:string,modifier:Modifier):void {
    const {row,draft,cursor,bounds,entry}=this.state
    const variables=solverVariables(this.state),variable=variables[row]
    if(id==='graph'||(id==='enter'&&(modifier==='alpha'||modifier==='lock'))) {
      if(!variable)throw new CalcError('VARIABLE',0)
      this.commitValue(variable)
      this.solve(variable)
      return
    }
    if(id==='clear'&&!draft) {
      const first=entry==='CLASSIC'?1:0
      this.save({stage:'equation',row:first,cursor:this.state.sides[first].length,result:undefined})
      return
    }
    if(id==='up'||id==='down'||id==='enter') {
      const edit=draft&&id!=='enter'?editTokens(draft,cursor,id):undefined
      if(edit) {this.save(edit);return}
      this.commitValue(variable)
      if(id==='up'&&row===0&&!draft) {
        const first=entry==='CLASSIC'?1:0
        this.save({stage:'equation',row:first,cursor:this.state.sides[first].length,result:undefined})
      } else this.save({row:Math.max(0,Math.min(variables.length,row+(id==='up'?-1:1))),draft:null,cursor:0})
      return
    }
    const editingDefault=draft===null&&(id==='left'||id==='right'||id==='delete')
    const current=editingDefault?(variable?numericTokens(asReal(decode(this.store.state.memory.variables[variable]??'0'),0).toString()):
      ['{',...numericTokens(bounds[0]),',',...numericTokens(bounds[1]),'}']):[]
    const edit=editTokens(draft??(editingDefault?current:[]),editingDefault?current.length:cursor,id,this.key(id,modifier))
    if(edit)this.save(edit)
  }

  private solve(variable:string):void {
    const memory=this.store.state.memory
    const [left,right]=this.state.sides
    const guess=asReal(decode(memory.variables[variable]??'0'),0)
    const [low,high]=this.state.bounds.map(value=>new D(value))
    const root=solveEquation(value=>{
      const math=this.math({...memory.variables,[variable]:value.toString()})
      return [math.expression(left),math.expression(right)]
    },guess,[low,high])
    const result={variable,value:root.value.toString(),residual:root.residual.toString()}
    this.store.patch({solver:{...this.state,result},memory:{...memory,variables:{...memory.variables,[variable]:result.value}}})
  }
}

export function solverStatus(state:SolverState):string {
  if(state.stage==='equation') {
    const label=state.entry==='CLASSIC'?'0=':'E'+(state.row+1)+'='
    return state.row===2?'Numeric Solver OK':'Numeric Solver '+label+inputText(state.sides[state.row])
  }
  const variable=solverVariables(state)[state.row]??'bound'
  return state.result?'Numeric Solver '+state.result.variable+'='+state.result.value+' residual='+state.result.residual:
    'Numeric Solver '+variable+(state.draft?' '+inputText(state.draft):'')
}
