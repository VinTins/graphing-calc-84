import type { CalculatorStore } from './calculator-state'
import type { Modifier } from './calculator'
import { CalcError } from './errors'
import { numericTokens } from './graph-controller'
import { GraphMath } from './graph-math'
import { activeWindow } from './graph-state'
import { isMatrixName, matrixNames } from './matrix-catalog'
import { menuIndex } from './menus'
import { D, encode, scalar } from './numbers'
import { calcItems, testItems } from './stat-catalog'
import { hasStatDraw, resultRows, runStat, statFields, visibleStatFields, type StatCalculation } from './stat-commands'
import { scatterData } from './stat-plots'
import type { TestCurve } from './stat-tests'
import { pairs, regression } from './statistics'
import {
  baseLists, marks, plotTypes, statView, type StatPlot, type StatView, type StatsState,
} from './stats-state'
import { newTemplate, templateSpan, type Template } from './templates'
import { isListName } from './tokens'

type EditKey={token?:string;template?:Template;prefix?:string[]}
export const statTabs=['EDIT','CALC','TESTS'] as const
export const editItems=['Edit…','SortA(','SortD(','ClrList','SetUpEditor'] as const
export const plotItems=['Plot1','Plot2','Plot3','PlotsOff','PlotsOn'] as const
export const statMenuItems=[editItems,calcItems,testItems] as const
export const storedNames=(stats:StatsState):string[]=>Object.keys(stats.lists)

export const plotRows=(plot:StatPlot):[string,string][]=>[
  ['Plot',plot.enabled?'On':'Off'],['Type',plot.type],['Xlist',plot.x],
  ...(plot.type==='Scatter'||plot.type==='xyLine'?[['Ylist',plot.y]]:plot.type==='Normal probability'?
    [['Data Axis',plot.axis]]:[['Freq',plot.frequency]]) as [string,string][],
  ['Mark',plot.mark],['Color',String(plot.color+1)],
]

export class StatsController {
  constructor(private readonly store:CalculatorStore,private readonly key:(id:string,modifier:Modifier)=>EditKey,
    private readonly insertHome:(token:string)=>void,private readonly draw:(curve:TestCurve)=>void) {}

  private get state():StatsState { return this.store.state.stats }
  private get view():StatView { return this.state.view }
  private get math():GraphMath {
    const {graph,modes,memory,stats,matrix}=this.store.state
    return new GraphMath(graph,modes,{...memory,matrices:matrix.values},stats)
  }

  shortcut(id:string,modifier:Modifier):boolean {
    if (id==='stat'&&modifier==='normal') this.open('menu')
    else if (id==='y-equations'&&modifier==='second') this.open('plotMenu')
    else return false
    return true
  }

  open(panel:StatView['panel'],changes:Partial<StatView>={}):void {
    this.store.patch({stats:{...this.state,view:statView(panel,changes)},screen:{kind:'stats'}})
  }

  insertMatrixItem(token:string):void {
    const {panel,command,fields,row,cursor,draft}=this.view
    if(panel!=='form')return
    const current=visibleStatFields(command,fields)[row]
    if(!current)return
    const {field,index}=current
    const replace=field.kind==='matrix'||field.kind==='matrixOrList'
    if(replace&&!isMatrixName(token))return
    const next=replace?[]:[...draft??[]]
    const position=replace?0:cursor
    next.splice(position,0,token)
    this.edit({fields:fields.map((value,i)=>i===index?next:value),draft:next,cursor:position+1})
  }

  selectPoints(lists:[string,string]):void {
    const index=this.state.plots.findIndex(plot=>plot.enabled&&['Scatter','xyLine'].includes(plot.type))
    scatterData(this.state,index)
    this.open('fit',{command:'Select',fields:lists.map(value=>[value]),column:index})
  }

  private edit(changes:Partial<StatView>,state:Partial<StatsState>={}):void {
    this.store.patch({stats:{...this.state,...state,view:{...this.view,...changes}}})
  }

  private home():void { this.store.patch({screen:{kind:'home'}}) }

  press(id:string,modifier:Modifier):void {
    try {
      switch(this.view.panel) {
        case 'menu': this.menu(id,modifier);break
        case 'edit': this.listEditor(id,modifier);break
        case 'plotMenu': this.plotMenu(id,modifier);break
        case 'plot': this.plot(id,modifier);break
        case 'names': this.names(id,modifier);break
        case 'form': case 'result': case 'fit': this.commandPanel(id,modifier);break
      }
    } catch(error) {
      if (!(error instanceof CalcError)) throw error
      this.edit({cursor:Math.min(error.position,this.view.draft?.length??this.view.fields[this.view.row]?.length??0)})
      this.store.patch({screen:{kind:'error',code:error.code,at:error.position,selected:0,fromStats:true}})
    }
  }

  private cycle(id:string,modifier:Modifier,size:number): number | undefined {
    const {row}=this.view
    if (id==='up'||id==='down') {
      this.edit({row:(row+(id==='up'?-1:1)+size)%size})
      return undefined
    }
    const picked=id==='enter'?row:menuIndex(modifier==='alpha'||modifier==='lock'?this.key(id,modifier).token??'':id)
    return picked>=0&&picked<size?picked:undefined
  }

  private menu(id:string,modifier:Modifier):void {
    const {tab}=this.view
    if(id==='left'||id==='right') {this.edit({tab:(tab+(id==='left'?2:1))%3,row:0});return}
    if(id==='clear') {this.home();return}
    const picked=this.cycle(id,modifier,statMenuItems[tab].length)
    if(picked===undefined)return
    if(tab===0) {
      if(picked===0) this.open('edit')
      else {
        this.home()
        this.insertHome(picked===3?'ClrList(':editItems[picked])
      }
    } else {
      const command=statMenuItems[tab][picked]
      if(tab===1&&this.store.state.modes.wizards==='OFF'&&!isInteractive(command)) {
        this.home()
        this.insertHome(command)
      } else this.openCommand(command,tab)
    }
  }

  private changeList(name:string,values:string[],view:Partial<StatView>={}):void {
    this.edit(view,{lists:{...this.state.lists,[name]:values}})
  }

  private listEditor(id:string,modifier:Modifier):void {
    const {row,column,draft,command}=this.view
    const {lists,columns}=this.state
    const name=columns[column], values=lists[name]??[]
    if(draft) {
      if(id==='enter'||id==='up'||id==='down') {
        if(row===-1) {
          if(id==='up')return
          if(command==='clear-list') this.changeList(name,[],{row:0,draft:null,cursor:0,command:''})
          else {
            const label=draft.join('')
            const token=isListName(label)?label:'∟'+label
            if(!isListName(token))throw new CalcError('VARIABLE',0)
            if(columns.includes(token)&&token!==name)throw new CalcError('DUPLICATE',0)
            const next=[...columns]
            next[column]=token
            this.edit({row:0,draft:null,cursor:0,command:''},{columns:next,lists:{...lists,[token]:lists[token]??[]}})
          }
        } else {
          if(!draft.length) {this.edit({draft:null,cursor:0});return}
          const value=encode(scalar(this.math.evaluateValue(draft),0))
          const next=[...values]
          if(row>=999) throw new CalcError('INVALID DIM',0)
          next[row]=value
          this.changeList(name,next,{row:Math.max(-1,Math.min(next.length,row+(id==='up'?-1:1))),draft:null,cursor:0})
        }
      } else if(id==='clear') this.edit({draft:null,cursor:0,command:''})
      else {
        const changed=this.editField(id,modifier,draft)
        if(changed)this.edit(changed)
      }
      return
    }
    if(id==='left'||id==='right') {
      const next=Math.min(columns.length,Math.max(0,column+(id==='left'?-1:1)))
      this.edit({column:next,row:next===columns.length?-1:Math.min(row,lists[columns[next]].length)})
    } else if(id==='up'||id==='down') {
      this.edit({row:name?Math.max(-1,Math.min(values.length,row+(id==='up'?-1:1))):-1})
    } else if(id==='delete') {
      if(row===-1&&name) {
        const next=columns.filter(item=>item!==name)
        this.edit({column:Math.min(column,next.length),row:-1},{columns:next})
      } else if(name) this.changeList(name,values.filter((_,index)=>index!==row))
    } else if(id==='clear') {
      if(row===-1&&name) this.edit({draft:[],command:'clear-list'})
      else this.open('menu')
    } else if (id==='enter') {
      if(row===-1&&!name) this.edit({draft:[],cursor:0})
      else if(row===-1) this.edit({row:0})
      else if(row<values.length) this.edit({row:row+1})
    } else if(id!=='on') {
      const changed=this.editField(id,modifier,[])
      if(changed)this.edit(changed)
    }
  }

  private editField(id:string,modifier:Modifier,draft:string[]):{draft:string[];cursor:number}|undefined {
    let cursor= Math.min(this.view.cursor,draft.length)
    const next=[...draft]
    if(id==='left'||id==='right') cursor=Math.max(0,Math.min(draft.length,cursor+(id==='left'?-1:1)))
    else if(id==='delete') {
      const span=templateSpan(draft,cursor)
      if(span) {next.splice(span.start,span.end-span.start+1);cursor=span.start}
      else next.splice(cursor,1)
    } else {
      const item=this.key(id,modifier)
      const rowName=this.view.panel==='edit'&&this.view.row===-1
      const label=rowName&&modifier==='normal'?this.key(id,'alpha').token??item.token:item.token
      if(item.template&&!rowName) {
        const prefix=item.prefix??[]
        next.splice(cursor,0,...prefix,...newTemplate(item.template))
        cursor+=prefix.length+1
      } else if(label && (!rowName||/^([A-Z0-9]|L[1-6])$/u.test(label))) {next.splice(cursor++,0,label)}
      else return
    }
    return {draft:next,cursor}
  }

  private plotMenu(id:string,modifier:Modifier):void {
    if(id==='clear') {this.home();return}
    const picked=this.cycle(id,modifier,plotItems.length)
    if(picked===undefined)return
    if(picked<3) this.open('plot',{column:picked,row:0})
    else {
      const plots=this.state.plots.map(plot=>({...plot,enabled:picked===4})) as StatsState['plots']
      this.edit({}, {plots})
      this.home()
    }
  }

  private plot(id:string,modifier:Modifier):void {
    const {column,row}=this.view
    const item=this.state.plots[column]
    if (!item||id==='clear') {this.open('plotMenu',{row:column});return}
    if(id==='up'||id==='down') {
      this.edit({row:(row+(id==='up'?-1:1)+6)%6})
      return
    }
    const delta=id==='left'?-1:1
    const cycling=id==='left'||id==='right'||id==='enter'
    const next=<T,>(options:readonly T[],value:T):T=>options[(options.indexOf(value)+delta+options.length)%options.length]
    const token=this.key(id,modifier).token
    const list=token&&isListName(token)?token:undefined
    let plot=item
    if(row===0&&cycling) plot={...item,enabled:id==='left'?true:id==='right'?false:!item.enabled}
    if(row===1&&cycling) plot={...item,type:next(plotTypes,item.type)}
    if(row===2&&(cycling||list)) plot={...item,x:list??next(storedNames(this.state),item.x)}
    if(row===3) {
      if(item.type==='Scatter'||item.type==='xyLine') {
        if(cycling||list) plot={...item,y:list??next(storedNames(this.state),item.y)}
      } else if(item.type==='Normal probability') {
        if(cycling) plot={...item,axis:item.axis==='X'?'Y':'X'}
      } else if(cycling||list||id==='1') plot={...item,frequency:list??(id==='1'?'1':next(['1',...storedNames(this.state)],item.frequency))}
    }
    if(row===4&&cycling) plot={...item,mark:next(marks,item.mark)}
    if(row===5&&cycling) plot={...item,color:(item.color+delta+7)%7}
    if(plot!==item) {
      const plots:[StatPlot,StatPlot,StatPlot]=[...this.state.plots]
      plots[column]=plot
      this.edit({}, {plots})
    }
  }

  private names(id:string,modifier:Modifier):void {
    if(id==='clear') {this.home();return}
    const names=storedNames(this.state)
    const picked=this.cycle(id,modifier,names.length)
    if(picked!==undefined) {this.home();this.insertHome(names[picked])}
  }

  private openCommand(command:string,tab:number):void {
    this.open('form',{command,tab,fields:statFields(command).map(field=>[...field.initial])})
  }

  runHome(input:readonly string[]):boolean {
    const command=input[0]
    if(command==='SetUpEditor') {
      const requested=splitArguments(input.slice(1))
      const names=requested.length?requested.map(tokens=>tokens.join('')):[...baseLists]
      if(names.length>20)throw new CalcError('INVALID DIM',0)
      if(names.some(name=>!isListName(name)))throw new CalcError('VARIABLE',0)
      if(new Set(names).size!==names.length)throw new CalcError('DUPLICATE',0)
      const lists={...this.state.lists}
      for(const name of names) lists[name]??=[]
      this.edit({}, {columns:names,lists})
      return true
    }
    if((testItems as readonly string[]).includes(command)) {
      if(input.length!==1)throw new CalcError('ARGUMENT',1)
      this.openCommand(command,2)
      return true
    }
    if(isInteractive(command)&&(calcItems as readonly string[]).includes(command)) {
      if(input.length!==1)throw new CalcError('ARGUMENT',1)
      this.openCommand(command,1)
      return true
    }
    if(!(calcItems as readonly string[]).includes(command)||isInteractive(command))return false
    const schema=statFields(command)
    const entries=splitArguments(input.slice(1))
    if(entries.length>schema.length)throw new CalcError('ARGUMENT',0)
    const fields=schema.map((field,i)=>entries[i]??field.initial)
    this.complete(command,runStat(command,fields,tokens=>this.math.evaluateValue(tokens),this.store.state.modes),1)
    return true
  }

  private complete(command:string,calculation:StatCalculation,tab:number,draw=false):void {
    const values=resultRows(calculation.values)
    const {graph,stats,matrix}=this.store.state
    const {fit,destination,lists,matrices}=calculation
    const y=destination&&fit?('1234567890'.indexOf(destination[1])):-1
    const equation=y>=0&&fit?fit.equation:undefined
    const nextGraph=equation?{...graph,equations:{...graph.equations,FUNC:graph.equations.FUNC.map((item,index)=>
      index===y?{...item,tokens:equation,enabled:true}:item)}}:graph
    this.store.patch({graph:nextGraph,stats:{...stats,lists:{...stats.lists,...lists},result:{title:command,values},
      view:statView('result',{command,tab})},screen:{kind:'stats'},
      ...(matrices?{matrix:{...matrix,values:{...matrix.values,...matrices}}}:{})})
    if(draw&&calculation.curve)this.draw(calculation.curve)
  }

  private commandPanel(id:string,modifier:Modifier):void {
    if(this.view.panel==='fit'&&this.view.command==='Select') {this.selectRange(id);return}
    if(this.view.panel==='fit') {this.dropPoints(id);return}
    const {command,tab,row,fields}=this.view
    if(this.view.panel==='result') {
      if(id==='clear'||id==='enter')this.open('menu',{tab})
      if(id==='up'||id==='down') this.edit({row:Math.max(0,Math.min((this.state.result?.values.length??1)-1,row+(id==='up'?-1:1)))})
      return
    }
    const visible=visibleStatFields(command,fields)
    const current=visible[row], options=visible.length+(hasStatDraw(command)?2:1)
    if(id==='up'||id==='down'||(id==='enter'&&current)) {
      this.edit({row:(row+(id==='up'?-1:1)+options)%options,cursor:0,draft:null})
      return
    }
    if(!current) {
      if(id==='clear') this.open('menu',{tab})
      if(id==='enter') {
        if(isInteractive(command)) this.beginFit(command,fields)
        else this.complete(command,runStat(command,fields,tokens=>this.math.evaluateValue(tokens),this.store.state.modes),tab,row>visible.length)
      }
      return
    }
    const {field,index}=current
    const previous=fields[index]??[]
    let next:string[]|undefined,cursor=0
    if(id==='clear') {
      if(field.kind==='choice') this.open('menu',{tab})
      else next=[]
    } else if(field.kind==='choice'||(field.kind!=='number'&&(id==='left'||id==='right'))) {
      if(id!=='left'&&id!=='right')return
      const choices=field.choices??(field.kind==='equation'?['',...Array.from('1234567890',i=>'Y'+i)]:
        field.kind==='matrix'?matrixNames:field.kind==='matrixOrList'?[...matrixNames,...storedNames(this.state)]:['',...storedNames(this.state)])
      const pick=choices[(Math.max(0,choices.indexOf(previous[0]??''))+(id==='right'?1:choices.length-1))%choices.length]
      next=pick?[pick]:[]
    } else if(field.kind!=='matrix') {
      const changed=this.editField(id,modifier,this.view.draft??(id==='left'||id==='right'||id==='delete'?previous:[]))
      if(changed) {next=changed.draft;cursor=changed.cursor}
    }
    if(next) this.edit({fields:fields.map((value,i)=>i===index?next:value),draft:next,cursor})
  }

  private beginFit(command:string,fields:string[][]):void {
    const window=activeWindow(this.store.state.graph,this.store.state.modes)
    const x=new D(window.Xmin).plus(window.Xmax).div(2),y=new D(window.Ymin).plus(window.Ymax).div(2)
    const model=command==='Manual-Fit'?'LinReg(ax+b)':fields[0][0]
    const destination=command==='Manual-Fit'?fields[0]:fields[1]
    this.open('fit',{command,tab:1,fields:[[model],destination,numericTokens(x.toString()),numericTokens(y.toString()),[],[]]})
  }

  private dropPoints(id:string):void {
    const {command,fields}=this.view
    const window=activeWindow(this.store.state.graph,this.store.state.modes)
    const [model,destination,xTokens,yTokens,xPoints,yPoints]=fields
    const pointsX=pointTokens(xPoints), pointsY=pointTokens(yPoints)
    const x=this.math.expression(xTokens),y=this.math.expression(yTokens)
    if(id==='left'||id==='right'||id==='up'||id==='down') {
      const horizontal=id==='left'||id==='right'
      const min=new D(horizontal?window.Xmin:window.Ymin),max=new D(horizontal?window.Xmax:window.Ymax)
      const delta=max.minus(min).div(40).times(id==='left'||id==='down'?-1:1)
      const next=numericTokens(D.max(min,D.min(max,(horizontal?x:y).plus(delta))).toString())
      this.edit({fields:fields.map((value,index)=>index===(horizontal?2:3)?next:value)})
      return
    }
    if(id==='delete'&&pointsX.length) {
      const trim=(list:string[][])=>list.slice(0,-1).flatMap((part,index)=>index?[',',...part]:part)
      this.edit({fields:[model,destination,xTokens,yTokens,trim(pointsX),trim(pointsY)]})
    } else if(id==='enter') {
      if(pointsX.length>=99)throw new CalcError('INVALID DIM',0)
      const append=(list:string[],point:string[])=>[...list,...(list.length?[',']:[]),...point]
      this.edit({fields:[model,destination,xTokens,yTokens,append(xPoints,xTokens),append(yPoints,yTokens)]})
      if(command==='Manual-Fit'&&pointsX.length===1) this.dropPoints('clear')
    } else if(id==='clear') {
      if(pointsX.length<2) {this.open('menu',{tab:1});return}
      const xs=pointsX.map(tokens=>this.math.expression(tokens).toString()),ys=pointsY.map(tokens=>this.math.expression(tokens).toString())
      const fit=regression(model[0],pairs(xs,ys),{degrees:this.store.state.modes.angle==='DEGREE'})
      this.complete(command,{values:fit.values,fit,destination:destination[0]??'Y1',
        ...(command==='QuickPlot & Fit-EQ'?{lists:{'∟QPX':xs,'∟QPY':ys,'∟RESID':fit.residuals}}:{})},1)
    }
  }

  private selectRange(id:string):void {
    const {column,row,fields}=this.view
    if(id==='clear') {this.home();return}
    const points=scatterData(this.state,column).sort((a,b)=>new D(a[0]).cmp(b[0]))
    if(id==='left'||id==='right') this.edit({row:Math.max(0,Math.min(points.length-1,row+(id==='left'?-1:1)))})
    else if(id==='enter') {
      if(!fields[2]) {this.edit({fields:[...fields,Array.from(String(row))]});return}
      const lower=Number(fields[2].join(''))
      if(row<lower)throw new CalcError('BOUND',0)
      const selected=points.slice(lower,row+1)
      this.edit({}, {lists:{...this.state.lists,[fields[0][0]]:selected.map(pair=>pair[0]),[fields[1][0]]:selected.map(pair=>pair[1])}})
      this.home()
    }
  }
}

const isInteractive=(command:string):boolean=>command==='Manual-Fit'||command==='QuickPlot & Fit-EQ'

export function pointTokens(input:readonly string[]):string[][] {
  if(!input.length)return []
  const points:string[][]=[[]]
  for(const token of input) if(token===',')points.push([]);else points.at(-1)!.push(token)
  return points
}

function splitArguments(input:readonly string[]):string[][] {
  if(!input.length)return []
  const groups:string[][]=[[]]
  let depth=0
  for(const token of input) {
    if(token===','&&depth===0) {groups.push([]);continue}
    if(token.endsWith('(')||token==='{'||token==='mp:frac'||token==='mp:pow')depth++
    if(token===')'||token==='}'||token==='mp:end')depth--
    groups.at(-1)!.push(token)
  }
  return groups
}
