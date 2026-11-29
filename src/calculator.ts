import { deferredKeys, unavailableMessage,unsupportedMessage } from './availability'
import { archivedValues } from './archive'
import { BasicExpression,needsBasicExpression } from './basic-expression'
import { applyCalculatorCommand } from './calculator-commands'
import { catalogZooms } from './catalog-commands'
import { catalogFor,catalogJump,catalogRows } from './catalog'
import { CasController } from './cas-controller'
import type { CasClient } from './cas-client'
import { type CalculatorStore, type HomeState, type Screen, CALCULATION_LIMIT, HISTORY_LIMIT } from './calculator-state'
import { changeClock, clockDraft, clockLabels, storeClock } from './clock'
import { CalcError } from './errors'
import { EngineeringController } from './engineering-controller'
import { isEngineeringTool } from './engineering-state'
import { formatAnswer } from './format'
import { keys } from './keys'
import { GraphController } from './graph-controller'
import { GraphMath, type GraphHit } from './graph-math'
import type { Position } from './graph-touch'
import type { SliderRange } from './graph-coefficients'
import { activeWindow,graphView, type WindowValues } from './graph-state'
import { isMatrixName, matrixTranspose } from './matrix-catalog'
import { MatrixController } from './matrix-controller'
import { matrixLiteral } from './matrix-state'
import { evaluate } from './math'
import { menus, itemsForMenu, menuIndex, type MenuGroup } from './menus'
import { modeRowCount, modeRows, selectedModeColumn } from './modes'
import { D,decode, isMatrix, type Scalar, type Value } from './numbers'
import { newWizard, sampler } from './probability-wizard'
import { ProgramController,programNames } from './program-controller'
import { stringLiteralToken } from './program-commands'
import { programErrorLines,ProgramFileError,writeProgramFile,type ProgramFile } from './program-file'
import { drawing,isDrawingCommand,pixelValue } from './program-draw'
import { maxGraphics,newRun } from './program-runtime-state'
import { ProgramRuntime } from './program-runtime'
import { SolverController } from './solver-controller'
import { StatsController } from './stats-controller'
import { isStructure, newTemplate, templateSpan, verticalTemplateMove, type Template } from './templates'
import { isDigit, isToken, isUnrecognizedInput } from './tokens'
import { editTokens } from './token-editor'
import { tokenizeTypedInput } from './typed-input'

export type Modifier = 'normal' | 'second' | 'alpha' | 'lock'

export interface MemoryActions {
  backup(): void
  restore(): void
  reset(): void
  rememberShareScreen?(): void
  share?(): void
  importProgram?():void
  saveProgram?(name:string,data:Uint8Array<ArrayBuffer>):void
}

export const menuItems = {
  mem: ['RAM reset', 'Backup', 'Restore', 'Import .8xp', 'Export .8xp','About','Sessions','Share'],
  reset: ['No', 'Reset'],
  error: ['Quit', 'Goto'],
} as const

const mainTokens: Readonly<Record<string, string>> = {
  inverse: '⁻¹', power: '^', square: '²', comma: ',', open: '(',
  close: ')', divide: '÷', multiply: '×', subtract: '-', store: '→', add: '+',
  decimal: '.', negate: 'neg', sin: 'sin(', cos: 'cos(', tan: 'tan(', log: 'log(', ln: 'ln(',
}
const secondTokens: Readonly<Record<string, string>> = {
  square: '√(', power: 'π', comma: 'EE', open: '{', close: '}', divide: 'e',
  negate: 'Ans', decimal: 'i', sin: 'asin(', cos: 'acos(', tan: 'atan(',
  log: '10^(', ln: 'exp(', '7':'u', '8':'v', '9':'w', '1':'L1','2':'L2','3':'L3','4':'L4','5':'L5','6':'L6',
  multiply:'[',subtract:']',
}
const joinsAns = new Set([
  '+', '-', '×', '÷', '^', '²', '³', '⁻¹', '!', 'nPr', 'nCr', 'nthRoot', 'fractionBar', 'mixedBar',
  '►Frac', '►Dec', '►F◄D', 'n/d◄►Un/d', '►Rect', '►Polar', '►DMS', '°', '′', 'rad',
  '=', '≠', '>', '≥', '<', '≤', 'and', 'or', 'xor', matrixTranspose,
])
const shortcutKeys: Readonly<Record<string, MenuGroup>> = {
  'y-equations': 'frac', window: 'func', zoom: 'mtrx', trace: 'yvar',
}
const graphVariables = { FUNC: 'X', PAR: 'T', POL: 'θ', SEQ: 'n', '3D':'X' }

export class Calculator {
  modifier: Modifier = 'normal'
  private readonly graph: GraphController
  private readonly stats: StatsController
  private readonly matrices:MatrixController
  private readonly solver:SolverController
  private readonly programs:ProgramController
  private readonly runtime:ProgramRuntime
  private readonly symbolic:CasController
  readonly engineering:EngineeringController
  private catalogLetterJump=true

  constructor(
    readonly store: CalculatorStore,
    private readonly memoryActions: MemoryActions,
    private readonly redraw: () => void,
    private readonly notice: (message: string) => void = () => undefined,
    casClient?:CasClient,
  ) {
    this.symbolic=new CasController(store,redraw,notice,casClient)
    this.engineering=new EngineeringController(store,redraw)
    const key=(id:string,modifier:Modifier)=>this.graphKey(id,modifier)
    this.graph = new GraphController(store,key,notice)
    this.stats = new StatsController(store,key,token=>this.type(token),curve=>this.graph.drawTestCurve(curve))
    this.solver=new SolverController(store,key)
    this.runtime=new ProgramRuntime(store,(id,modifier)=>this.programKey(id,modifier))
    this.programs=new ProgramController(store,{
      key:(id,modifier)=>this.programKey(id,modifier),home:token=>this.type(token),
      openMenu:group=>this.openMenu(this.currentYvars(group),false,false,true),
      run:name=>this.runtime.start(name),notice,
    })
    this.matrices=new MatrixController(store,key,(origin,tokens,execute)=>{
      if(origin==='graph')this.graph.insertTokens(tokens)
      else {this.pasteTokens(tokens);if(execute)this.submit()}
    })
  }

  clearModifier(): void {
    this.modifier = 'normal'
    this.catalogLetterJump=true
    this.redraw()
  }

  resumeProgram():void {this.runtime.resume()}
  resumeCas():void {
    if(this.store.state.modes.cas==='ON')this.symbolic.warm()
    else this.symbolic.off()
  }
  restoreCas():void {this.symbolic.restored()}
  get casStatus():string {return this.symbolic.status}
  openEngineeringMenu():void {this.openMenu('engineering')}
  moveSurface(yaw:number,pitch:number,scale:number):void {this.graph.moveSurface(yaw,pitch,scale)}
  touchGraphWindow():WindowValues|undefined {return this.graph.touchWindow()}
  moveGraphByTouch(base:WindowValues,from:Position,to:Position,scale:number,remember:boolean):boolean {
    return this.graph.moveByTouch(base,from,to,scale,remember)
  }
  previousGraphByTouch():void {this.graph.previousByTouch()}
  traceGraphByTouch(hit:GraphHit):void {this.graph.traceByTouch(hit)}
  selectGraphSlider(name:string):void {this.graph.selectSlider(name)}
  setGraphSlider(name:string,value:string,range?:SliderRange):boolean {return this.graph.setSlider(name,value,range)}

  importProgram({name,lines}:ProgramFile):void {
    const {program}=this.store.state
    if(Object.hasOwn(program.programs,name))throw new ProgramFileError('Program '+name+' already exists. Rename it in PRGM before importing.')
    this.store.patch({program:{...program,programs:{...program.programs,[name]:lines}}})
  }

  showProgramFileError(error:unknown):void {
    const message=error instanceof ProgramFileError?error.message:'The program file could not be opened.'
    this.store.patch({screen:{kind:'programFileError',message,offset:0}})
  }

  press(id: string, holdForSecond = false): void {
    if (this.engineering.busy) {
      if (id==='on') this.engineering.cancel()
      return
    }
    if(this.symbolic.busy) {
      if(id==='on')this.symbolic.cancel()
      return
    }
    const screen = this.store.state.screen
    const run=this.runtime.active
    if(run?.status==='running'&&(!run.pending||run.pending.kind==='wait')) {
      this.runtime.press(id,'normal')
      return
    }
    if (screen.kind === 'off') {
      if (id === 'on') this.store.patch({ screen: { kind: 'home' } })
      return
    }
    const modifier = holdForSecond ? 'second' : this.modifier
    if(screen.kind==='catalog'&&id==='alpha'&&modifier!=='second') {
      this.catalogLetterJump=!this.catalogLetterJump
      this.modifier='normal'
      this.redraw()
      return
    }
    if (id === 'second') {
      this.modifier = modifier === 'second' ? 'normal' : 'second'
    } else if (id === 'alpha') {
      if (modifier === 'second') this.modifier = 'lock'
      else this.modifier = modifier === 'normal' ? 'alpha' : 'normal'
    } else {
      if (modifier !== 'lock') this.modifier = 'normal'
      if(run) {
        if(id==='mode'&&modifier==='second')this.runtime.exit()
        else this.runtime.press(id,modifier)
        this.redraw()
        return
      }
      const milestone=screen.kind==='catalog'?undefined:deferredKeys[modifier==='lock'?'alpha':modifier][id]
      if (milestone) this.notice(unsupportedMessage)
      else if (modifier === 'second' && id === 'on') this.store.patch({ screen: { kind: 'off' } })
      else if (modifier === 'second' && id === 'mode') this.quit(screen)
      else if(modifier==='second'&&id==='0'&&screen.kind!=='catalog') {
        const origin=screen.kind==='program'&&this.store.state.program.view.kind==='edit'?'program':
          screen.kind==='graph'&&this.graph.acceptsMenu()?'graph':'home'
        this.catalogLetterJump=true
        this.store.patch({screen:{kind:'catalog',selected:0,origin,...(origin==='home'&&this.store.state.modes.cas==='ON'?{cas:true}:{})}})
      }
      else if(screen.kind==='catalog')this.pressCatalog(screen,id,modifier)
      else if(screen.kind==='drawPen')this.pressPen(screen,id)
      else if (modifier === 'normal' && id === 'mode') this.openMode(1)
      else if(modifier==='normal'&&id==='apps') {
        const editing=screen.kind==='program'&&this.store.state.program.view.kind==='edit'
        this.openMenu(!editing&&this.store.state.modes.cas==='ON'?'cas':'finance',false,false,editing)
      }
      else if(modifier==='normal'&&id==='vars')this.openMenu('vars',screen.kind==='graph'&&this.graph.acceptsMenu(),false,
        screen.kind==='program'&&this.store.state.program.view.kind==='edit')
      else if(modifier==='second'&&id==='program'&&screen.kind!=='program')this.openMenu('draw')
      else if(screen.kind==='program')this.programs.press(id,modifier)
      else if(modifier==='normal'&&id==='program')this.programs.showMenu()
      else if(modifier==='second'&&id==='inverse')this.openMenu('mtrx',screen.kind==='graph',screen.kind==='stats')
      else if(screen.kind==='solver'&&((modifier==='normal'&&id==='graph')||(modifier==='alpha'&&id==='enter')||(modifier==='lock'&&id==='enter'))) {
        this.modifier='normal'
        this.solver.press(id,modifier)
      }
      else if (this.stats.shortcut(id,modifier)) { /* The statistics controller opened its menu. */ }
      else if (this.graph.shortcut(id, modifier, screen)) { /* The graph controller handled the shortcut. */ }
      else if (screen.kind === 'graph') {
        if (!this.graph.acceptsMenu() || !this.graphMenu(id, modifier)) this.graph.press(id, modifier)
      } else if(screen.kind==='matrix')this.matrices.press(id,modifier)
      else if(screen.kind==='solver')this.solver.press(id,modifier)
      else if (screen.kind === 'stats') this.stats.press(id,modifier)
      else if (screen.kind === 'home') this.pressHome(id, modifier)
      else if (screen.kind === 'mode') this.pressMode(screen, id)
      else if (screen.kind==='engineering') {
        if (id==='clear') this.engineering.back()
        else if (id==='enter') this.engineering.submit()
      }
      else if (screen.kind === 'clock') this.pressClock(screen, id)
      else if (screen.kind === 'menu') this.pressMathMenu(screen, id, modifier)
      else if (screen.kind === 'pieces') this.pressPieces(screen, id)
      else if (screen.kind === 'wizard') this.pressProbabilityWizard(screen, id, modifier)
      else if(screen.kind==='programExport'||screen.kind==='programFileError')this.pressProgramFiles(screen,id)
      else if(screen.kind==='about') {
        if(id==='clear'||id==='enter')this.store.patch({screen:{kind:'mem',selected:5}})
      }
      else if (screen.kind!=='python'&&screen.kind!=='formulas'&&screen.kind!=='sessions') this.pressSystemMenu(screen, id)
    }
    this.redraw()
  }

  private openPen():void {
    const {graph,modes}=this.store.state,w=activeWindow(graph,modes)
    this.store.patch({screen:{kind:'drawPen',x:new D(w.Xmin).plus(w.Xmax).div(2).toString(),
      y:new D(w.Ymin).plus(w.Ymax).div(2).toString(),down:false}})
  }

  private pressPen(screen:Extract<Screen,{kind:'drawPen'}>,id:string):void {
    const {graph,modes,program}=this.store.state
    if(id==='clear') {this.store.patch({graph:{...graph,view:graphView('plot')},screen:{kind:'graph'}});return}
    if(id==='enter') {this.store.patch({screen:{...screen,down:!screen.down}});return}
    if(!['left','right','up','down'].includes(id))return
    const w=activeWindow(graph,modes),x=new D(screen.x),y=new D(screen.y)
    const dx=new D(w.Xmax).minus(w.Xmin).div(100),dy=new D(w.Ymax).minus(w.Ymin).div(100)
    const at=(value:typeof x,step:typeof x,min:string,max:string,dir:number)=>D.max(min,D.min(max,value.plus(step.times(dir)))).toString()
    const next={...screen,x:at(x,dx,w.Xmin,w.Xmax,id==='left'?-1:id==='right'?1:0),
      y:at(y,dy,w.Ymin,w.Ymax,id==='down'?-1:id==='up'?1:0)}
    if(next.x===screen.x&&next.y===screen.y)return
    if(screen.down&&program.drawing.length>=maxGraphics) {this.notice('ERR:MEMORY');return}
    this.store.patch({screen:next,...(screen.down?{program:{...program,drawing:[
      ...program.drawing,{type:'line',space:'graph',points:[[screen.x,screen.y],[next.x,next.y]],color:0},
    ]}}:{})})
  }

  private pressProgramFiles(screen:Extract<Screen,{kind:'programExport'|'programFileError'}>,id:string):void {
    const close=()=>this.store.patch({screen:{kind:'mem',selected:screen.kind==='programExport'?4:3}})
    if(id==='clear'||(id==='enter'&&screen.kind==='programFileError')) {close();return}
    if(screen.kind==='programFileError') {
      if(id==='up'||id==='down') {
        const offset=Math.max(0,Math.min(programErrorLines(screen.message).length-1,screen.offset+(id==='up'?-1:1)))
        this.store.patch({screen:{...screen,offset}})
      }
      return
    }
    const {program}=this.store.state,names=programNames(program)
    if(!names.length)return
    if(id==='up'||id==='down') {
      const selected=(screen.selected+(id==='up'?-1:1)+names.length)%names.length
      this.store.patch({screen:{...screen,selected}})
      return
    }
    const index=id==='enter'?screen.selected:menuIndex(id)
    const name=names[index]
    if(!name)return
    try {
      this.memoryActions.saveProgram?.(name,writeProgramFile({name,lines:program.programs[name]}))
      this.notice('Exported '+name+'.8xp')
    } catch(error) {this.showProgramFileError(error)}
  }

  private pressCatalog(screen:Extract<Screen,{kind:'catalog'}>,id:string,modifier:Modifier):void {
    const {selected,origin,help}=screen
    const catalogItems=catalogFor(screen.cas)
    if(help&&id==='clear') {
      this.store.patch({screen:{kind:'catalog',selected,origin,...(screen.cas?{cas:true}:{})}});return
    }
    if(!help&&id==='add'&&modifier==='normal') {
      this.store.patch({screen:{...screen,help:{draft:[],cursor:0}}});return
    }
    if(help&&id!=='enter') {
      const edit=editTokens(help.draft,help.cursor,id,this.programKey(id,modifier),true)
      if(edit)this.store.patch({screen:{...screen,help:edit}})
      return
    }
    const pick=(index:number)=>this.store.patch({screen:{...screen,selected:index}})
    if(id==='clear') {this.store.patch({screen:{kind:origin}});return}
    if(id==='up'||id==='down'||id==='left'||id==='right') {
      const direction=id==='up'||id==='left'?-1:1,size=catalogItems.length
      if(id==='up'||id==='down')pick((selected+direction+size)%size)
      else pick(Math.max(0,Math.min(size-1,selected+direction*catalogRows)))
      return
    }
    if(id==='enter') {
      const item=catalogItems[selected]
      if(!item.token) {this.notice(unsupportedMessage);return}
      if(item.programOnly&&origin!=='program') {this.notice('Use this command in the program editor.');return}
      if(item.homeOnly&&origin!=='home') {this.notice('Use this command on the home screen.');return}
      this.modifier='normal'
      this.store.patch({screen:{kind:origin}})
      const pasted=[item.token,...(help?.draft??[])]
      if(item.token==='Numeric Solver')this.solver.open()
      else if(item.token==='Pen')this.openPen()
      else if(origin==='program')this.programs.paste(pasted)
      else if(origin==='graph'&&help?.draft.length)this.graph.insertTokens(pasted)
      else if(origin==='graph')this.graph.insert({token:item.token,template:this.mathPrint?item.template:undefined})
      else if(help?.draft.length)this.pasteTokens(pasted)
      else if(item.token==='piecewise('&&this.mathPrint)this.store.patch({screen:{kind:'pieces',count:2}})
      else if(item.template&&this.mathPrint)this.insertTemplate(item.template)
      else this.type(item.token)
      return
    }
    const jump=keys.get(id)?.alpha
    if(this.catalogLetterJump||modifier==='alpha'||modifier==='lock') {
      const next=jump?catalogJump(jump,screen.cas):-1
      if(next>=0)pick(next)
    }
  }

  private get mathPrint(): boolean {
    return this.store.state.modes.entry === 'MATHPRINT'
  }

  private pressHome(id: string, modifier: Modifier): void {
    if (modifier === 'second') {
      if (id === 'delete') this.edit({ insert: !this.store.state.home.insert })
      else if (id === 'add') {
        this.memoryActions.rememberShareScreen?.()
        this.store.patch({ screen: { kind: 'mem', selected: 0 } })
      }
      else if (id === 'enter') this.recall()
      else if (id === 'math') this.openMenu('test')
      else if (id === 'apps') this.openMenu('angle')
      else if (id === 'stat') this.openMenu('list')
      else if (id === 'vars') this.openMenu('distr')
      else if (id === 'square' && this.mathPrint) this.insertTemplate('mp:sqrt')
      else if ((id === 'log' || id === 'ln') && this.mathPrint) {
        this.insertTemplate('mp:pow', id === 'log' ? ['1', '0'] : ['e'])
      } else if (secondTokens[id]) this.type(secondTokens[id])
      return
    }
    if (modifier === 'alpha' || modifier === 'lock') {
      if(id==='enter') {this.modifier='normal';this.solver.open();return}
      const shortcut = shortcutKeys[id]
      if (shortcut) {
        if(shortcut==='mtrx'&&this.mathPrint)this.matrices.openQuick('home')
        else if(shortcut!=='mtrx') this.openMenu(this.currentYvars(shortcut))
        else this.notice('MTRX shortcut requires MathPrint.')
        return
      }
      const label = keys.get(id)?.alpha
      const token = label === 'space' ? ' ' : label
      if (isToken(token)) {
        this.type(token)
        return
      }
      if (modifier === 'alpha' || id === 'enter') return
    }
    if (id === 'up' || id === 'down') this.moveVertical(id === 'up' ? -1 : 1)
    else if (id === 'left' || id === 'right') this.move(id === 'left' ? -1 : 1)
    else if (id === 'delete') this.remove()
    else if (id === 'clear') this.clear()
    else if (id === 'enter') this.submit()
    else if (id === 'math') this.openMenu('math')
    else if (id === 'power' && this.mathPrint) this.insertTemplate('mp:pow')
    else if (id === 'variable') this.type(graphVariables[this.store.state.modes.graph])
    else if (isDigit(id)) this.type(id)
    else if (mainTokens[id]) this.type(mainTokens[id])
  }

  private type(token: string): void {
    const home = this.store.state.home
    const input = [...home.input]
    let cursor = home.cursor
    if (input.length === 0 && joinsAns.has(token)) input[cursor++] = 'Ans'
    input.splice(cursor, home.insert || isStructure(input[cursor]) ? 0 : 1, token)
    this.edit({ input, cursor: cursor + 1, selection: null, recallIndex: null })
  }

  replaceTypedInput(start: number, previousLength: number, source: string, offset: number): number {
    const { home, modes, screen } = this.store.state
    if (screen.kind !== 'home' || this.symbolic.busy) return previousLength
    const prefix = home.input.slice(0, start)
    const typed = tokenizeTypedInput(source, offset, prefix.at(-1), modes)
    if (!prefix.length && joinsAns.has(typed.tokens[0])) {
      typed.tokens.unshift('Ans')
      typed.cursor++
    }
    this.modifier = 'normal'
    this.edit({
      input: [...prefix, ...typed.tokens, ...home.input.slice(start + previousLength)],
      cursor: start + typed.cursor, selection: null, recallIndex: null,
    })
    this.redraw()
    return typed.tokens.length
  }

  backspaceTypedInput(): void {
    const { home, screen } = this.store.state
    if (screen.kind !== 'home' || this.symbolic.busy || home.cursor === 0) return
    const position = home.cursor - 1
    if (isStructure(home.input[position])) {
      this.move(-1)
      return
    }
    const input = [...home.input]
    input.splice(position, 1)
    this.edit({ input, cursor: position, selection: null, recallIndex: null })
  }

  private pasteTokens(tokens:readonly string[]):void {
    const {home}=this.store.state
    const input=[...home.input]
    input.splice(home.cursor,0,...tokens)
    this.edit({input,cursor:home.cursor+tokens.length,selection:null,recallIndex:null})
  }

  private insertTemplate(template: Template, base: string[] = []): void {
    const { home } = this.store.state
    const input = [...home.input]
    const prefix = template === 'mp:pow' && !base.length && !input.length ? ['Ans'] : base
    input.splice(home.cursor, 0, ...prefix, ...newTemplate(template))
    this.edit({ input, cursor: home.cursor + prefix.length + 1, selection: null, recallIndex: null })
  }

  private move(direction: number): void {
    const { cursor, input, insert } = this.store.state.home
    const next = Math.max(0, Math.min(input.length, cursor + direction))
    this.edit({ cursor: next, selection: null, insert: next === cursor && insert })
  }

  private remove(): void {
    const { input, cursor, selection } = this.store.state.home
    if (selection !== null) {
      this.removeCalculation(selection)
      return
    }
    if (cursor === input.length) return
    const span = templateSpan(input, cursor)
    const cut = span?.start ?? cursor
    const end = span?.end ?? cursor
    this.edit({ input: [...input.slice(0, cut), ...input.slice(end + 1)], cursor: cut, selection: null, recallIndex: null })
  }

  private clear(): void {
    const { home, modes } = this.store.state
    if (home.selection !== null && modes.keepHistory === 'OFF') {
      this.removeCalculation(home.selection)
      return
    }
    this.edit({
      input: [], cursor: 0, insert: false, selection: null, recallIndex: null,
      hiddenBefore: home.input.length ? home.hiddenBefore : home.transcript.length,
    })
  }

  private removeCalculation(selection: number): void {
    const { transcript, hiddenBefore } = this.store.state.home
    const index = Math.floor(selection / 2)
    const remaining = transcript.filter((_, i) => i !== index)
    this.edit({
      transcript: remaining, hiddenBefore: hiddenBefore - (index < hiddenBefore ? 1 : 0),
      selection: remaining.length ? Math.min(index, remaining.length - 1) * 2 : null,
    })
  }

  private moveVertical(direction: number): void {
    const { input, cursor, transcript, selection } = this.store.state.home
    const templatePosition = verticalTemplateMove(input, cursor, direction)
    if (templatePosition !== undefined) {
      this.edit({ cursor: templatePosition, insert: false })
      return
    }
    const end = transcript.length * 2
    if (!end) return
    const next = Math.max(0, (selection ?? end) + direction)
    this.edit({ selection: next >= end ? null : next, insert: false })
  }

  private recall(): void {
    const { entries, recallIndex } = this.store.state.home
    if (!entries.length) return
    const index = ((recallIndex ?? entries.length) - 1 + entries.length) % entries.length
    const input = [...entries[index]]
    this.edit({ input, cursor: input.length, recallIndex: index, selection: null, insert: false })
  }

  private submit(): void {
    const { home, memory, modes, stats, graph, matrix } = this.store.state
    if (home.selection !== null) {
      const selection = home.selection
      const line = home.transcript[Math.floor(selection / 2)]
      const value = decode(line.result)
      if(selection%2!==0&&line.stringValue===undefined&&
          (line.shown==='Done'||((Array.isArray(value)||isMatrix(value))&&modes.keepHistory==='OFF')))return
      if(selection%2!==0&&modes.cas==='ON'&&line.casResult&&!line.casResult.paste)return
      const tokens=selection%2===0?line.tokens:modes.cas==='ON'&&line.casResult?.paste?['cas-result:'+line.casResult.paste]:
        line.stringValue!==undefined?[stringLiteralToken(line.stringValue)]:valueTokens(value)
      const input = [...home.input]
      input.splice(home.cursor, 0, ...tokens)
      this.edit({ input, cursor: home.cursor + tokens.length, selection: null, recallIndex: null })
      return
    }
    const input = home.input.length ? home.input : home.entries.at(-1)
    if (!input) return
    const entries = [...home.entries, [...input]].slice(-HISTORY_LIMIT)
    const unknown = input.findIndex(isUnrecognizedInput)
    if (unknown >= 0) {
      this.store.patch({
        home: { ...home, entries, input: [...input], recallIndex: null },
        screen: { kind: 'error', code: 'SYNTAX', at: unknown, selected: 0 },
      })
      return
    }
    const program=ProgramController.invoked(input)
    if(program) {
      this.edit({entries,input:[],cursor:0,insert:false,recallIndex:null})
      this.runtime.start(program)
      return
    }
    try {
      if(this.stats.runHome(input)) {
        this.edit({entries,input:[],cursor:0,insert:false,recallIndex:null})
        return
      }
      const environment={...memory,lists:stats.lists,matrices:matrix.values}
      const working={...this.store.state}
      const draw=newRun('HOME')
      draw.graphics=[...working.program.drawing]
      const expr:BasicExpression=new BasicExpression(working,undefined,(name,args)=>name==='pxl-Test('?pixelValue(args,draw,expr):undefined,false)
      if((catalogZooms as readonly string[]).includes(input[0])) {
        if(input.length!==1)throw new CalcError('ARGUMENT',1)
        this.edit({entries,input:[],cursor:0,insert:false,recallIndex:null})
        this.graph.selectZoom(input[0])
        return
      }
      if(['Trace','DispGraph','ClrHome','ClrTable','DispTable'].includes(input[0])) {
        if(input.length!==1)throw new CalcError('ARGUMENT',1)
        this.edit({entries,input:[],cursor:0,insert:false,recallIndex:null,
          hiddenBefore:input[0]==='ClrHome'?home.transcript.length:home.hiddenBefore})
        if(input[0]==='Trace'||input[0]==='DispGraph')this.graph.shortcut(input[0]==='Trace'?'trace':'graph','normal',{kind:'home'})
        else if(input[0]!=='ClrHome')this.store.patch({graph:{...graph,view:graphView('table'),
          table:input[0]==='ClrTable'?{...graph.table,manual:[],revealed:[]}:graph.table},screen:{kind:'graph'}})
        return
      }
      if(applyCalculatorCommand(input,working,expr)) {
        this.store.patch({home:{...working.home,entries:working.home.entries===home.entries?entries:working.home.entries,
          input:[],cursor:0,insert:false,recallIndex:null},modes:working.modes,graph:working.graph,stats:working.stats,program:working.program})
        return
      }
      if(isDrawingCommand(input[0])) {
        drawing(input,draw,working,expr)
        this.edit({entries,input:[],cursor:0,insert:false,recallIndex:null})
        this.store.patch({program:{...working.program,drawing:draw.graphics},modes:working.modes,
          graph:draw.surface==='graph'?{...working.graph,view:graphView('plot')}:working.graph,
          ...(draw.surface==='graph'?{screen:{kind:'graph'}}:{})})
        return
      }
      if(modes.cas==='ON'&&!input.some(token=>token==='"'||token.startsWith('string:')||/^Str[0-9]$/u.test(token))) {
        this.symbolic.submit(input)
        return
      }
      const basic=needsBasicExpression(input,working.program.stringAns)?expr.evaluate(input):undefined
      const stringValue=basic&&'text' in basic?basic.text:undefined
      const result=basic?('result' in basic?basic.result:{value:memory.ans}):
        evaluate(input,environment,modes,new GraphMath(graph,modes,environment,stats).reference)
      const variables = result.target ? { ...memory.variables, [result.target]: result.value } : memory.variables
      const shown=stringValue!==undefined?'"'+stringValue+'"':result.done?'Done':formatAnswer(result.value, modes, result.presentation)
      const seed = result.seed ?? memory.seed
      const lists={...stats.lists,...result.lists,...(result.list?{[result.list.name]:result.list.values}:{})}
      const transcript=[...home.transcript,{tokens:[...input],result:result.value,shown,
        ...(stringValue===undefined?{}:{stringValue})}]
      const dropped = Math.max(0, transcript.length - CALCULATION_LIMIT)
      this.store.patch({
        home: {
          ...home, entries, input: [], cursor: 0, insert: false, recallIndex: null,
          transcript: transcript.slice(dropped), hiddenBefore: Math.max(0, home.hiddenBefore - dropped),
        },
        memory: result.done||stringValue!==undefined?{...memory,...(seed?{seed}:{})}:{
          variables, ans: result.value, ...(seed ? { seed } : {}),
          ...(result.presentation ? { ansPresentation: result.presentation } : {}),
        },
        ...(result.list||result.lists?{stats:{...stats,lists}}:{}),
        ...(result.matrices?{matrix:{...matrix,values:{...matrix.values,...result.matrices}}}:{}),
        ...(working.graph!==graph?{graph:working.graph}:{}),
        ...(modes.cas==='OFF'&&!result.done&&stringValue===undefined&&this.store.state.cas.ans!==undefined?
          {cas:{...this.store.state.cas,ans:undefined}}:{}),
        ...(stringValue!==undefined||result.done?{program:working.program}:(
          working.program!==this.store.state.program||working.program.stringAns!==undefined?{program:{...working.program,stringAns:undefined}}:{})),
      })
      if(result.shade) this.graph.drawDistribution(result.shade)
      if(result.selectionLists) this.stats.selectPoints(result.selectionLists)
    } catch (cause) {
      const error = cause instanceof RangeError ? new CalcError('MEMORY', home.cursor) : cause
      if (!(error instanceof CalcError)) throw error
      this.store.patch({
        home: { ...home, entries, input: [...input], recallIndex: null },
        screen: { kind: 'error', code: error.code, at: error.position, selected: 0 },
      })
    }
  }

  private currentYvars(group: MenuGroup): MenuGroup {
    if (group !== 'yvar') return group
    return ({FUNC:'yvar',PAR:'ypar',POL:'ypolar',SEQ:'ysequence','3D':'yvar'} as const)[this.store.state.modes.graph]
  }

  private graphMenu(id: string, modifier: Modifier): boolean {
    const group = modifier === 'normal' && id === 'math' ? 'math' :
      modifier === 'second' && id === 'math' ? 'test' : modifier === 'second' && id === 'apps' ? 'angle' :
      modifier === 'second' && id === 'stat' ? 'list' : modifier === 'second' && id === 'vars' ? 'distr' :
      modifier === 'alpha' || modifier === 'lock' ? shortcutKeys[id] : undefined
    if (!group) return false
    if(group==='mtrx'&&this.mathPrint)this.matrices.openQuick('graph')
    else if (group === 'mtrx') this.notice('MTRX shortcut requires MathPrint.')
    else this.openMenu(this.currentYvars(group), true)
    return true
  }

  private graphKey(id: string, modifier: Modifier): { token?: string; template?: Template; prefix?: string[] } {
    if (modifier === 'second') {
      if (this.mathPrint && id === 'square') return { template:'mp:sqrt' }
      if (this.mathPrint && (id === 'log' || id === 'ln')) {
        return { template:'mp:pow', prefix:id==='log'?['1','0']:['e'] }
      }
      return { token:secondTokens[id] }
    }
    if (modifier === 'alpha' || modifier === 'lock') {
      const alpha=keys.get(id)?.alpha
      const token=alpha==='space'?' ':alpha
      if (isToken(token)) return { token }
      if (modifier === 'alpha') return {}
    }
    if (id==='variable') return { token:graphVariables[this.store.state.modes.graph] }
    if (this.mathPrint && id==='power') return { template:'mp:pow' }
    return { token:isDigit(id)?id:mainTokens[id] }
  }

  private programKey(id:string,modifier:Modifier): {token?:string} {
    const key=this.graphKey(id,modifier)
    return {token:key.token??(key.template?(modifier==='second'?secondTokens[id]:mainTokens[id]):undefined)}
  }

  private openMenu(group:MenuGroup,fromGraph=false,fromStats=false,fromProgram=false):void {
    this.store.patch({screen:{kind:'menu',group,tab:0,selected:0,
      ...(fromGraph?{fromGraph:true}:{}),...(fromStats?{fromStats:true}:{}),...(fromProgram?{fromProgram:true}:{})}})
  }

  private pressMathMenu(screen: Extract<Screen, { kind: 'menu' }>, id: string, modifier: Modifier): void {
    const tabs = menus[screen.group]
    const items = itemsForMenu(screen.group,screen.tab,this.store.state.stats.lists)
    if (id === 'clear') {
      if (screen.fromGraph) this.store.patch({screen:{kind:'graph'}})
      else if(screen.fromStats)this.store.patch({screen:{kind:'stats'}})
      else if(screen.fromProgram)this.store.patch({screen:{kind:'program'}})
      else this.quit(screen)
    } else if (id === 'right' || id === 'left') {
      const next = (screen.tab + (id === 'right' ? 1 : -1) + tabs.length) % tabs.length
      this.store.patch({ screen: { ...screen, tab: next, selected: 0 } })
    } else if (id === 'up' || id === 'down') {
      const direction = id === 'up' ? -1 : 1
      const step = modifier === 'alpha' || modifier === 'lock' ? 9 : 1
      const next = step === 1 ? (screen.selected + direction + items.length) % items.length
        : Math.max(0, Math.min(items.length - 1, screen.selected + direction * step))
      this.store.patch({ screen: { ...screen, selected: next } })
    } else {
      const numeric = modifier === 'alpha' || modifier === 'lock' ? keys.get(id)?.alpha ?? '' : id
      const item = items[id === 'enter' ? screen.selected : menuIndex(numeric)]
      if (item?.milestone) {
        this.notice(unavailableMessage(item.milestone))
        return
      }
      if(item?.action==='solver') {this.solver.open();return}
      if(isEngineeringTool(item?.action)) {this.engineering.open(item.action);return}
      if(item?.submenu&&Object.hasOwn(menus,item.submenu)) {
        this.openMenu(item.submenu as MenuGroup,screen.fromGraph,screen.fromStats,screen.fromProgram)
        return
      }
      if(item?.token==='Pen'&&screen.group==='draw') {this.openPen();return}
      if (!item?.token) return
      if(screen.fromProgram) {
        this.programs.paste([item.token])
        this.store.patch({screen:{kind:'program'}})
        return
      }
      if(screen.group==='mtrx'&&screen.tab===2&&isMatrixName(item.token)) {this.matrices.openNamed(item.token,screen.fromStats);return}
      if(screen.fromStats) {
        this.store.patch({screen:{kind:'stats'}})
        this.stats.insertMatrixItem(item.token)
        return
      }
      if (screen.fromGraph) {
        this.store.patch({screen:{kind:'graph'}})
        this.graph.insert({token:item.token,template:this.mathPrint?item.template:undefined})
        return
      }
      const sample = sampler(item.token)
      if (sample && this.store.state.modes.wizards === 'ON') {
        this.store.patch({ screen: { kind: 'wizard', ...newWizard(sample) } })
        return
      }
      if (item.token === 'piecewise(' && this.mathPrint) {
        this.store.patch({ screen: { kind: 'pieces', count: 2 } })
        return
      }
      this.store.patch({ screen: { kind: 'home' } })
      if (this.mathPrint && item.template) this.insertTemplate(item.template)
      else this.type(item.token)
    }
  }

  private pressPieces(screen: Extract<Screen, { kind: 'pieces' }>, id: string): void {
    if (id === 'clear') this.quit(screen)
    else if (id === 'left' || id === 'right') {
      const count = ((screen.count - 1 + (id === 'right' ? 1 : -1) + 5) % 5) + 1
      this.store.patch({ screen: { ...screen, count } })
    } else if (/^[1-5]$/u.test(id)) this.store.patch({ screen: { ...screen, count: Number(id) } })
    else if (id === 'enter') {
      this.store.patch({ screen: { kind: 'home' } })
      this.insertTemplate(('mp:piece' + screen.count) as Template)
    }
  }

  private pressProbabilityWizard(screen: Extract<Screen, { kind: 'wizard' }>, id: string, modifier: Modifier): void {
    const { selected, fields, cursor } = screen
    const field = fields[selected]
    if (id === 'up' || id === 'down' || (id === 'enter' && field)) {
      const direction = id === 'up' ? -1 : 1
      const next = (selected + direction + fields.length + 1) % (fields.length + 1)
      this.store.patch({ screen: { ...screen, selected: next, cursor: fields[next]?.length ?? 0 } })
      return
    }
    if (!field) {
      if (id === 'clear') this.quit(screen)
      else if (id === 'enter') {
        const items = [...fields]
        while (items.length&&!items.at(-1)?.length) items.pop()
        if (items.some(value => !value.length)) return
        const { home } = this.store.state
        const command = [screen.name + '(', ...items.flatMap((value, index) => index ? [',', ...value] : value), ')']
        const input = [...home.input]
        input.splice(home.cursor, 0, ...command)
        this.store.patch({ screen: { kind: 'home' } })
        this.edit({ input, cursor: home.cursor + command.length, selection: null, recallIndex: null })
      }
      return
    }
    if (id === 'left' || id === 'right') {
      if(screen.name==='invNorm'&&selected===3) {
        const options=['LEFT','CENTER','RIGHT']
        const next=options[(Math.max(0,options.indexOf(field[0]))+(id==='right'?1:2))%3]
        const updated=fields.map((value,index)=>index===3?[next]:value)
        this.store.patch({screen:{...screen,fields:updated,cursor:1}})
        return
      }
      this.store.patch({ screen: { ...screen, cursor: Math.min(field.length, Math.max(0, cursor + (id === 'left' ? -1 : 1))) } })
      return
    }
    const token = modifier === 'second' ? secondTokens[id] :
      modifier === 'alpha' || modifier === 'lock' ? keys.get(id)?.alpha :
      isDigit(id) ? id : mainTokens[id]
    const next = [...field]
    if (id === 'clear') next.length = 0
    else if (id === 'delete') next.splice(cursor, 1)
    else if (isToken(token) && token !== '→') next.splice(cursor, 0, token)
    else return
    const updated = [...fields]
    updated[selected] = next
    this.store.patch({ screen: { ...screen, fields: updated, cursor: id === 'clear' ? 0 : Math.min(next.length, cursor + (id === 'delete' ? 0 : 1)) } })
  }

  private openMode(row: number): void {
    this.store.patch({ screen: { kind: 'mode', row, column: selectedModeColumn(row, this.store.state.modes) } })
  }

  private pressMode(screen: Extract<Screen, { kind: 'mode' }>, id: string): void {
    const { modes } = this.store.state
    const row = modeRows[screen.row]
    if (id === 'clear') this.quit(screen)
    else if (id === 'up' || id === 'down') this.openMode((screen.row + (id === 'up' ? -1 : 1) + modeRowCount) % modeRowCount)
    else if ((id === 'left' || id === 'right') && row) {
      const next = (screen.column + (id === 'left' ? -1 : 1) + row.choices.length) % row.choices.length
      this.store.patch({ screen: { ...screen, column: next } })
    } else if (id === 'enter') {
      if (row) {
        const entryExplicit = modes.entryExplicit || row.key === 'entry'
        this.store.patch({ modes: { ...modes, [row.key]: row.choices[screen.column], entryExplicit } })
        if(row.key==='cas')this.resumeCas()
      } else if (screen.row === modeRows.length) this.store.patch({ screen: { kind: 'clock', ...clockDraft(modes.clock) } })
    }
  }

  private pressClock(screen: Extract<Screen, { kind: 'clock' }>, id: string): void {
    if (id === 'clear') this.openMode(modeRows.length)
    else if (id === 'enter') {
      if (screen.selected < clockLabels.length - 1) {
        this.store.patch({ screen: { ...screen, selected: screen.selected + 1 } })
        return
      }
      const clock = storeClock(screen)
      if (!clock) this.store.patch({ screen: { ...screen, invalid: true } })
      else {
        this.store.patch({ modes: { ...this.store.state.modes, clock } })
        this.openMode(modeRows.length)
      }
    } else {
      const draft = changeClock(screen, id)
      if (draft !== screen) this.store.patch({ screen: { kind: 'clock', ...draft } })
    }
  }

  private pressSystemMenu(screen: Extract<Screen, { kind: 'mem' | 'reset' | 'error' }>, id: string): void {
    if (id === 'clear') {
      this.quit(screen)
      return
    }
    const items = menuItems[screen.kind]
    if (id === 'up' || id === 'down') {
      const direction = id === 'up' ? -1 : 1
      this.store.patch({ screen: { ...screen, selected: (screen.selected + direction + items.length) % items.length } })
      return
    }
    const index = id === 'enter' ? screen.selected : menuIndex(id)
    if (index < 0 || index >= items.length) return
    if (screen.kind === 'mem') {
      if (index === 0) this.store.patch({ screen: { kind: 'reset', selected: 0 } })
      else if (index === 1) this.memoryActions.backup()
      else if(index===2)this.memoryActions.restore()
      else if(index===3)this.memoryActions.importProgram?.()
      else if(index===4)this.store.patch({screen:{kind:'programExport',selected:0}})
      else if(index<=6)this.store.patch({screen:{kind:index===5?'about':'sessions'}})
      else this.memoryActions.share?.()
    } else if (screen.kind === 'reset') {
      if (index === 0) this.store.patch({ screen: { kind: 'mem', selected: 0 } })
      else {
        this.modifier = 'normal'
        const saved=archivedValues(this.store.state)
        this.store.reset()
        this.resumeCas()
        if(saved.program.archived.length) {
          const fresh=this.store.state
          this.store.patch({memory:{...fresh.memory,variables:saved.memory.variables},
            matrix:{...fresh.matrix,values:saved.matrix.values},stats:{...fresh.stats,lists:{...fresh.stats.lists,...saved.stats.lists}},
            program:{...fresh.program,archived:saved.program.archived,programs:saved.program.programs,strings:saved.program.strings}})
        }
        this.memoryActions.reset()
      }
    } else if (screen.kind === 'error' && index === 1) {
      if (screen.fromGraph) {this.store.patch({screen:{kind:'graph'}}); return}
      if (screen.fromStats) {this.store.patch({screen:{kind:'stats'}}); return}
      if (screen.fromMatrix) {this.store.patch({screen:{kind:'matrix'}}); return}
      if (screen.fromSolver) {this.store.patch({screen:{kind:'solver'}}); return}
      if (screen.fromProgram) {this.programs.edit(screen.fromProgram.name,screen.fromProgram.line,screen.at);return}
      const home = this.store.state.home
      this.store.patch({
        home: { ...home, cursor: Math.min(screen.at, home.input.length), insert: false },
        screen: { kind: 'home' },
      })
    } else {
      this.quit(screen)
    }
  }

  private quit(screen: Screen): void {
    this.modifier = 'normal'
    this.store.patch({
      screen: { kind: 'home' },
      ...(screen.kind === 'error' ? {
        home: { ...this.store.state.home, cursor: 0, input: [], insert: false },
      } : {}),
    })
  }

  private edit(fields: Partial<HomeState>): void {
    this.store.patch({ home: { ...this.store.state.home, ...fields } })
  }
}

function digits(value: string): string[] {
  const normalized = value.replace('e+', 'e')
  return Array.from(normalized, char => char === '-' ? 'neg' : char === 'e' ? 'EE' : char)
}

function valueTokens(value: Value): string[] {
  if(isMatrix(value))return matrixLiteral(value.rows,n=>digits(n.toString()))
  if (!Array.isArray(value)) return numberTokens(value)
  return ['{', ...value.flatMap((element, index) => index ? [',', ...numberTokens(element)] : numberTokens(element)), '}']
}

function numberTokens(value: Scalar): string[] {
  if (value.im.isZero()) return digits(value.re.toString())
  return ['(', ...digits(value.re.toString()), value.im.isNeg() ? '-' : '+', ...digits(value.im.abs().toString()), 'i', ')']
}
