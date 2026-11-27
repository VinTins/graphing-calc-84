import type { Modifier } from './calculator'
import type { CalculatorStore } from './calculator-state'
import { CalcError } from './errors'
import { GraphMath } from './graph-math'
import { type MatrixName } from './matrix-catalog'
import { resize,size } from './matrix-math'
import { emptyGrid,matrixDimensions,matrixLiteral,type MatrixView } from './matrix-state'
import { editTokens,type EditKey } from './token-editor'
import { inputText } from './tokens'

export class MatrixController {
  constructor(private readonly store:CalculatorStore,private readonly key:(id:string,modifier:Modifier)=>EditKey,
    private readonly paste:(origin:'home'|'graph',tokens:string[],execute:boolean)=>void) {}

  openNamed(name:MatrixName,fromStats=false):void {
    this.store.patch({matrix:{...this.store.state.matrix,view:{kind:'named',name,stage:'rows',...emptyGrid(),
      ...(fromStats?{fromStats:true}:{})}},screen:{kind:'matrix'}})
  }

  openQuick(origin:'home'|'graph'):void {
    this.store.patch({matrix:{...this.store.state.matrix,view:{kind:'quick',origin,stage:'rows',height:2,width:2,cells:[],...emptyGrid()}},
      screen:{kind:'matrix'}})
  }

  private get state() {return this.store.state.matrix}

  private save(view:MatrixView):void {this.store.patch({matrix:{...this.state,view}})}

  press(id:string,modifier:Modifier):void {
    const view=this.state.view
    if(!view)return
    try {
      if(view.kind==='quick'&&view.stage!=='cells') this.quickSize(view,id)
      else if(view.kind==='named'&&view.stage!=='cells') this.namedSize(view,id,modifier)
      else this.cell(view,id,modifier)
    } catch(error) {
      if(!(error instanceof CalcError))throw error
      const failed=this.state.view??view
      this.save({...failed,cursor:Math.min(error.position,failed.draft?.length??0)})
      this.store.patch({screen:{kind:'error',code:error.code,at:error.position,selected:0,fromMatrix:true}})
    }
  }

  private expression(tokens:string[]) {
    const {graph,modes,memory,stats,matrix}=this.store.state
    return new GraphMath(graph,modes,{...memory,matrices:matrix.values},stats).expression(tokens)
  }

  private cancel(view:MatrixView):void {
    this.store.patch({matrix:{...this.state,view:null},screen:view.kind==='quick'?{kind:view.origin}:view.fromStats?{kind:'stats'}:
      {kind:'menu',group:'mtrx',tab:2,selected:0}})
  }

  private quickSize(view:Extract<MatrixView,{kind:'quick'}>,id:string):void {
    if(id==='clear') {this.cancel(view);return}
    if(id==='up'||id==='down') {
      const tabs=['rows','columns','confirm'] as const
      const index=tabs.findIndex(item=>item===view.stage)
      this.save({...view,stage:tabs[(index+(id==='up'?2:1))%3]})
    } else if(id==='enter') this.save({...view,stage:'cells',cells:resize([],view.height,view.width,['0'])})
    else if(view.stage!=='confirm') {
      const field=view.stage==='rows'?'height':'width'
      if(/^[1-6]$/u.test(id))this.save({...view,[field]:Number(id)})
      if(id==='left'||id==='right')this.save({...view,[field]:Math.max(1,Math.min(6,view[field]+(id==='left'?-1:1)))})
    }
  }

  private namedSize(view:Extract<MatrixView,{kind:'named'}>,id:string,modifier:Modifier):void {
    if(id==='clear'&&!view.draft) {this.cancel(view);return}
    if(id==='enter'||id==='down'||id==='up') {
      const [rows,cols]=matrixDimensions(this.state.values,view.name)
      const value=view.draft?.length?size(this.expression(view.draft),view.cursor):view.stage==='rows'?rows:cols
      const next=resize(this.state.values[view.name]??[],view.stage==='rows'?value:rows,view.stage==='columns'?value:cols,'0')
      this.store.patch({matrix:{values:{...this.state.values,[view.name]:next},view:{...view,...emptyGrid(),
        stage:id==='up'?'rows':view.stage==='rows'?'columns':'cells'}}})
      return
    }
    const result=editTokens(view.draft??[],view.cursor,id,this.key(id,modifier))
    if(result)this.save({...view,...result})
  }

  private cell(view:MatrixView,id:string,modifier:Modifier):void {
    if(id==='clear'&&!view.draft) {this.cancel(view);return}
    const confirm=id==='enter'||(view.kind==='quick'&&id==='right'&&((view.draft?.length??0)===view.cursor))
    if(confirm) {this.moveCell(view,1,0,true,id==='enter');return}
    if(id==='up'||id==='down'||(!view.draft&&(id==='left'||id==='right'))) {
      if(view.kind==='named'&&id==='up'&&view.row===0&&!view.draft) {this.save({...view,...emptyGrid(),stage:'columns'});return}
      const edit=view.draft?editTokens(view.draft,view.cursor,id):undefined
      if(edit) {this.save({...view,...edit});return}
      this.moveCell(view,id==='left'?-1:id==='right'?1:0,id==='up'?-1:id==='down'?1:0,false,false)
      return
    }
    const result=editTokens(view.draft??[],view.cursor,id,this.key(id,modifier))
    if(result)this.save({...view,...result})
  }

  private moveCell(view:MatrixView,dx:number,dy:number,rowMajor:boolean,execute:boolean):void {
    const [height,width]=view.kind==='named'?matrixDimensions(this.state.values,view.name):[view.height,view.width]
    const {row,column,draft}=view
    const linear=row*width+column+dx
    const finish=rowMajor&&linear>=height*width&&view.kind==='quick'
    const nextRow=rowMajor?Math.min(height-1,Math.floor(linear/width)):Math.max(0,Math.min(height-1,row+dy))
    const nextColumn=rowMajor?linear%width:Math.max(0,Math.min(width-1,column+dx))
    const moved={row:nextRow,column:nextColumn,draft:null,cursor:0}
    if(view.kind==='named') {
      const current=this.state.values[view.name]??[['0']]
      const values=draft?.length?current.map((values,r)=>r===row?values.map((value,c)=>c===column?this.expression(draft).toString():value):values):current
      this.store.patch({matrix:{values:{...this.state.values,[view.name]:values},view:{...view,...moved}}})
    } else {
      const cells=draft?.length?view.cells.map((values,r)=>r===row?values.map((value,c)=>c===column?draft:value):values):view.cells
      if(finish) {
        this.store.patch({matrix:{...this.state,view:null},screen:{kind:view.origin}})
        this.paste(view.origin,matrixLiteral(cells,cell=>cell),execute)
      } else this.save({...view,...moved,cells})
    }
  }
}

export function matrixStatus(view:MatrixView|null):string {
  if(!view)return 'MATRIX'
  const name=view.kind==='named'?view.name:'MTRX'
  const cursor=view.stage==='cells'?'('+String(view.row+1)+','+String(view.column+1)+')':` ${view.stage}`
  return name+cursor+(view.draft?' '+inputText(view.draft):'')
}
