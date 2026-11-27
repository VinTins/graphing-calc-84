import type { Modifier } from './calculator'
import type { CalculatorStore } from './calculator-state'
import { unavailableMessage } from './availability'
import { CalcError } from './errors'
import { menuIndex,type MenuGroup } from './menus'
import {
  colorCommands,controlCommands,drawCommands,drawStoreCommands,ioCommands,isProgramCall,isProgramName,pointCommands,unavailableProgramTokens,
} from './program-commands'
import { MAX_PROGRAM_LINES,MAX_PROGRAM_TOKENS,type ProgramEditor,type ProgramState,type ProgramView } from './program-state'
import { isStructure, validStructures } from './templates'
import { editTokens,type EditKey } from './token-editor'
import { inputText, isDigit, isVariable } from './tokens'

export const programTabs=['EXEC','EDIT','NEW'] as const
export const commandTabs={prgm:['CTL','I/O','COLOR','EXEC'],draw:['DRAW','POINTS','STO'],tools:['EDIT TOOLS']} as const
const editorTools=['Run','Insert Line','Delete Line','Rename'] as const

export function programNames(state:ProgramState):string[] {return Object.keys(state.programs).sort()}
export function programMenuItems(state:ProgramState,tab:number):string[] {return tab===2?['Create New']:programNames(state)}
export function programCommandItems(state:ProgramState,menu:'prgm'|'draw'|'tools',tab:number):readonly string[] {
  if(menu==='tools')return editorTools
  if(menu==='draw')return [drawCommands,pointCommands,drawStoreCommands][tab]
  return [controlCommands,ioCommands,colorCommands,programNames(state).map(name=>'prgm:'+name)][tab]
}

interface EditorActions {
  key(id:string,modifier:Modifier):EditKey
  home(token:string):void
  openMenu(group:MenuGroup):void
  run(name:string):void
  notice(message:string):void
}

export class ProgramController {
  constructor(private readonly store:CalculatorStore,private readonly actions:EditorActions){}

  private get state():ProgramState {return this.store.state.program}
  private save(patch:Partial<ProgramState>):void {this.store.patch({program:{...this.state,...patch}})}
  private open(view:ProgramView):void {this.store.patch({program:{...this.state,view},screen:{kind:'program'}})}

  showMenu(tab=0):void {this.open({kind:'menu',tab,selected:0})}

  paste(tokens:readonly string[]):void {
    const editor=this.state.editor
    if(!editor)return
    const source=this.state.programs[editor.name][editor.line]
    const line=[...source]
    line.splice(editor.cursor,0,...tokens)
    this.changeLine(editor,line,editor.cursor+tokens.length,{insert:false})
  }

  edit(name:string,line?:number,cursor?:number):void {
    const current=this.state.editor
    const body=this.state.programs[name]
    if(!body) {this.showMenu(1);return}
    const target=line===undefined&&current?.name===name?current.line:Math.min(line??0,body.length-1)
    const pos=cursor??(current?.name===name&&target===current.line?current.cursor:0)
    this.store.patch({program:{...this.state,editor:{name,line:target,cursor:Math.min(pos,body[target].length),insert:false},
      view:{kind:'edit'}},screen:{kind:'program'}})
  }

  press(id:string,modifier:Modifier):void {
    try {
      const view=this.state.view
      switch(view.kind) {
        case 'menu':this.selectProgram(id,modifier,view);break
        case 'name':this.name(id,modifier,view);break
        case 'edit':this.editLine(id,modifier);break
        case 'commands':this.selectCommand(id,modifier,view);break
        case 'delete':this.delete(id,view);break
        case 'run':break
      }
    } catch(error) {
      if(!(error instanceof CalcError))throw error
      this.actions.notice(error.message)
    }
  }

  private selectProgram(id:string,modifier:Modifier,view:Extract<ProgramView,{kind:'menu'}>):void {
    const {tab,selected}=view
    if(id==='clear') {this.store.patch({screen:{kind:'home'}});return}
    if(id==='left'||id==='right') {this.showMenu((tab+(id==='left'?2:1))%3);return}
    const items=programMenuItems(this.state,tab)
    const target=this.choose(items.length,selected,id,modifier,i=>this.save({view:{...view,selected:i}}))
    if(id==='delete'&&tab===1&&items[selected]) {this.open({kind:'delete',name:items[selected],confirmed:false});return}
    if(target===undefined)return
    if(tab===2)this.open({kind:'name',draft:''})
    else if(tab===1)this.edit(items[target])
    else {
      this.store.patch({screen:{kind:'home'}})
      this.actions.home('prgm:'+items[target])
    }
  }

  private choose(size:number,selected:number,id:string,modifier:Modifier,move:(target:number)=>void):number|undefined {
    if(!size)return undefined
    if(id==='up'||id==='down') {
      const step=modifier==='alpha'||modifier==='lock'?8:1
      move((selected+(id==='up'?-step:step)%size+size)%size)
      return undefined
    }
    const index=id==='enter'?selected:menuIndex(modifier==='alpha'||modifier==='lock'?this.actions.key(id,modifier).token??'':id)
    return index>=0&&index<size?index:undefined
  }

  private name(id:string,modifier:Modifier,view:Extract<ProgramView,{kind:'name'}>):void {
    if(id==='clear') {this.showMenu(view.previous?1:2);return}
    if(id==='delete'||id==='left') {this.save({view:{...view,draft:view.draft.slice(0,-1)}});return}
    if(id==='enter') {
      const name=view.draft
      if(!isProgramName(name)||(name!==view.previous&&Object.hasOwn(this.state.programs,name)))
        throw new CalcError(name?'DUPLICATE':'VARIABLE',0)
      const programs={...this.state.programs}
      const previous=view.previous
      programs[name]=previous?programs[previous]:[[]]
      if(previous&&previous!==name) {
        delete programs[previous]
        for(const [label,body] of Object.entries(programs)) {
          programs[label]=body.map(line=>line.map(token=>token==='prgm:'+previous?'prgm:'+name:token))
        }
      }
      this.save({programs,editor:null})
      this.edit(name)
      return
    }
    const key=this.actions.key(id,'alpha').token
    const letter=modifier==='second'&&isDigit(id)?id:isVariable(key)?key:undefined
    if(letter&&isProgramName(view.draft+letter))this.save({view:{...view,draft:view.draft+letter}})
  }

  private delete(id:string,view:Extract<ProgramView,{kind:'delete'}>):void {
    if(id==='clear'||id==='1'||(id==='enter'&&!view.confirmed)) {this.showMenu(1);return}
    if(id==='up'||id==='down') {this.save({view:{...view,confirmed:!view.confirmed}});return}
    if(id==='2'||(id==='enter'&&view.confirmed)) {
      const programs={...this.state.programs}
      delete programs[view.name]
      this.save({programs,editor:this.state.editor?.name===view.name?null:this.state.editor})
      this.showMenu(1)
    }
  }

  private selectCommand(id:string,modifier:Modifier,view:Extract<ProgramView,{kind:'commands'}>):void {
    if(id==='clear') {this.open({kind:'edit'});return}
    if(id==='left'||id==='right') {
      const size=commandTabs[view.menu].length
      this.save({view:{...view,tab:(view.tab+(id==='left'?size-1:1))%size,selected:0}})
      return
    }
    const items=programCommandItems(this.state,view.menu,view.tab)
    const target=this.choose(items.length,view.selected,id,modifier,i=>this.save({view:{...view,selected:i}}))
    if(target===undefined)return
    if(view.menu==='tools') {
      const editor=this.state.editor!
      if(target===0)this.actions.run(editor.name)
      if(target===1)this.insertLine(editor,true)
      if(target===2)this.removeLine(editor)
      if(target===3)this.open({kind:'name',draft:editor.name,previous:editor.name})
    } else {
      if(unavailableProgramTokens.has(items[target])) {this.actions.notice(unavailableMessage(7));return}
      this.paste([items[target]])
      this.open({kind:'edit'})
    }
  }

  private changeLine(editor:ProgramEditor,tokens:string[],cursor:number,options:Partial<ProgramEditor>={}):void {
    if(tokens.length>MAX_PROGRAM_TOKENS)throw new CalcError('MEMORY',cursor)
    const body=[...this.state.programs[editor.name]]
    body[editor.line]=tokens
    this.save({programs:{...this.state.programs,[editor.name]:body},editor:{...editor,...options,cursor}})
  }

  private insertLine(editor:ProgramEditor,blankAbove=false):void {
    const body=[...this.state.programs[editor.name]]
    if(body.length>=MAX_PROGRAM_LINES)throw new CalcError('MEMORY',editor.cursor)
    const tokens=body[editor.line]
    const first=tokens.slice(0,editor.cursor),second=tokens.slice(editor.cursor)
    const at=blankAbove?editor.line:editor.line+1
    if(!blankAbove&&validStructures(first)&&validStructures(second))body.splice(editor.line,1,first,second)
    else body.splice(at,0,[])
    this.save({programs:{...this.state.programs,[editor.name]:body},editor:{...editor,line:at,cursor:0,insert:false},view:{kind:'edit'}})
  }

  private removeLine(editor:ProgramEditor):void {
    const body=this.state.programs[editor.name].filter((_,i)=>i!==editor.line)
    if(!body.length)body.push([])
    this.save({programs:{...this.state.programs,[editor.name]:body},editor:{...editor,line:Math.min(editor.line,body.length-1),cursor:0,insert:false},
      view:{kind:'edit'}})
  }

  private editLine(id:string,modifier:Modifier):void {
    const editor=this.state.editor!
    const {line,cursor,insert}=editor,body=this.state.programs[editor.name],tokens=body[line]
    if(id==='program'&&(modifier==='normal'||modifier==='second')) {
      this.open({kind:'commands',menu:modifier==='second'?'draw':'prgm',tab:0,selected:0});return
    }
    if(id==='graph'&&(modifier==='alpha'||modifier==='lock')) {
      this.open({kind:'commands',menu:'tools',tab:0,selected:0});return
    }
    const group:MenuGroup|undefined=modifier==='second'?({math:'test',apps:'angle',stat:'list',vars:'distr',inverse:'mtrx'} as const)[id as 'math']:
      modifier==='normal'&&id==='math'?'math':modifier==='alpha'||modifier==='lock' ?
        ({'y-equations':'frac',window:'func',trace:'yvar'} as const)[id as 'trace']:undefined
    if(group) {this.actions.openMenu(group);return}
    if(modifier==='second'&&id==='delete') {this.save({editor:{...editor,insert:!insert}});return}
    if(modifier==='second'&&(id==='left'||id==='right')) {this.save({editor:{...editor,cursor:id==='left'?0:tokens.length}});return}
    if(id==='enter') {this.insertLine(editor);return}
    if(id==='up'||id==='down') {
      const target=Math.max(0,Math.min(body.length-1,line+(id==='up'?-1:1)))
      this.save({editor:{...editor,line:target,cursor:Math.min(cursor,body[target].length),insert:false}})
      return
    }
    if(id==='delete'&&cursor===tokens.length&&!tokens.length&&body.length>1) {this.removeLine(editor);return}
    const key=modifier==='normal'&&id==='graph'?{token:'DispGraph'}:this.actions.key(id,modifier)
    const source=key.token&&!insert&&!isStructure(tokens[cursor])?[...tokens.slice(0,cursor),...tokens.slice(cursor+1)]:tokens
    const result=editTokens(source,cursor,id,key,true)
    if(result)this.changeLine(editor,result.draft,result.cursor,{insert:id==='left'||id==='right'?false:insert})
  }

  static invoked(tokens:readonly string[]):string|undefined {
    if(tokens.length===1&&isProgramCall(tokens[0]))return tokens[0].slice(5)
    if(tokens[0]==='prgm') {
      const name=tokens.slice(1).join('')
      if(isProgramName(name))return name
    }
  }
}

export function programStatus(state:ProgramState):string {
  const view=state.view
  if(view.kind==='menu')return 'PRGM '+programTabs[view.tab]+' '+(programMenuItems(state,view.tab)[view.selected]??'')
  if(view.kind==='name')return 'Name='+view.draft
  if(view.kind==='delete')return 'Delete '+view.name+'?'
  if(view.kind==='commands')return commandTabs[view.menu][view.tab]+' '+(programCommandItems(state,view.menu,view.tab)[view.selected]??'')
  if(view.kind==='edit'&&state.editor) {
    const {name,line}=state.editor
    return 'PROGRAM:'+name+' Line '+(line+1)+' '+inputText(state.programs[name][line])
  }
  return 'PROGRAM'
}
