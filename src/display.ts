import { menuItems, type Modifier } from './calculator'
import type { CalculatorStore, HomeState, Screen } from './calculator-state'
import { catalogFor,catalogRows } from './catalog'
import { catalogSyntax } from './catalog-help'
import { clockLabels, clockText, dateText } from './clock'
import { errorHelp } from './errors'
import { engineeringTools } from './engineering-state'
import { formatAnswer } from './format'
import { GraphDisplay, graphStatus, HORIZONTAL_HOME_TOP } from './graph-display'
import { GraphMath, type GraphHit } from './graph-math'
import type { Position } from './graph-touch'
import { activeWindow,graphView } from './graph-state'
import { matrixStatus } from './matrix-controller'
import { paintMatrix } from './matrix-display'
import { answerRows, expressionRows, type Box, type Caret } from './mathprint-layout'
import { itemsForMenu, menuLabel, menus } from './menus'
import { modeRows, selectedModeColumn, type Modes } from './modes'
import { probabilityFields } from './probability-wizard'
import { programNames,programStatus } from './program-controller'
import { programErrorLines } from './program-file'
import { paintProgram,paintProgramDrawing,runtimeStatus } from './program-display'
import { drawCaretBar, drawScreenTabs, drawSelection, screenPalette, setScreenFont, useScreenTheme } from './screen-theme'
import { solverStatus } from './solver-controller'
import { paintSolver } from './solver-display'
import { StatsDisplay, statsStatus } from './stats-display'
import { inputText } from './tokens'
import { traceLabels } from './surface-display'

const WIDTH = 320
const HEIGHT = 240
const PADDING = 15
const LINE_WIDTH = WIDTH - PADDING * 2
const FIRST_LINE = 53
const LINE_HEIGHT = 22
const HEAD = 34
const CALCULATION_GAP = 8

interface Row { box: Box; right?: boolean; selected?: boolean; separator?: boolean }
const titles = { mem: 'MEM', reset: 'RAM RESET', error: 'ERROR', mode: 'MODE', clock: 'SET CLOCK', pieces: 'PIECEWISE', wizard: 'PROB' }
type SystemScreen = Extract<Screen, { kind: 'mem' | 'reset' | 'error' }>

export class Display {
  private readonly context: CanvasRenderingContext2D
  private readonly graphDisplay: GraphDisplay
  private readonly statsDisplay: StatsDisplay
  private blink = true
  private lastState?:CalculatorStore['state']
  private lastModifier?:Modifier
  private lastCasStatus=''
  private widths = new Map<string, number>()
  private currentRows: { home: HomeState; entry: Modes['entry']; theme: Modes['screenTheme']; rows: Row[] } | undefined
  private entryLine?: { top: number; height: number }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly readout: HTMLOutputElement,
    private readonly nativeEntry: HTMLInputElement,
    private readonly store: CalculatorStore,
    private readonly getModifier: () => Modifier,
    private readonly getCasStatus:()=>string=()=>'',
  ) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('A 2D canvas is required.')
    this.context = context
    this.graphDisplay = new GraphDisplay(context,this.measure,()=>this.paint())
    this.statsDisplay = new StatsDisplay(context)
    void Promise.all([document.fonts.load('400 18px "Calc Inter"'), document.fonts.load('600 24px "Calc Inter"')])
      .then(() => {
        this.widths.clear()
        this.currentRows = undefined
        this.paint()
      }).catch(() => {})
    window.addEventListener('resize', () => this.paint())
    const screen = canvas.parentElement
    if (screen) new ResizeObserver(() => this.paint()).observe(screen)
    window.setInterval(() => {
      this.blink = !this.blink
      this.paint()
    }, 500)
  }

  refresh(): void {
    if(this.blink&&this.lastState===this.store.state&&this.lastModifier===this.getModifier()&&this.lastCasStatus===this.getCasStatus())return
    this.blink = true
    this.paint()
  }

  nearestGraphPoint(position:Position):GraphHit|undefined {
    if (this.canvas.hasAttribute('data-plot-touch')) return this.graphDisplay.nearest(position)
  }

  private setFont(size: number, bold = false): void {
    setScreenFont(this.context, size, bold ? 600 : 400)
  }

  private measure = (text: string, size: number, weight = 400): number => {
    const key = screenPalette(this.context).family + '|' + weight + '|' + size + '|' + text
    const known = this.widths.get(key)
    if (known !== undefined) return known
    setScreenFont(this.context, size, weight)
    const width = this.context.measureText(text).width
    if (this.widths.size >= 2048) this.widths.clear()
    this.widths.set(key, width)
    return width
  }

  private paint(): void {
    this.entryLine = undefined
    this.paintScreen()
    this.positionNativeEntry()
  }

  private positionNativeEntry(): void {
    const line = this.entryLine
    this.nativeEntry.hidden = !line
    if (!line) return
    this.nativeEntry.style.top = `calc(1px + (100% - 2px) * ${line.top / HEIGHT})`
    this.nativeEntry.style.height = `calc((100% - 2px) * ${line.height / HEIGHT})`
  }

  private paintScreen(): void {
    this.lastState=this.store.state
    this.lastModifier=this.getModifier()
    this.lastCasStatus=this.getCasStatus()
    const scale = window.devicePixelRatio || 1
    const bounds = this.canvas.getBoundingClientRect()
    const width = Math.round(Math.max(WIDTH, bounds.width - this.canvas.clientLeft * 2) * scale)
    const height = Math.round(Math.max(HEIGHT, bounds.height - this.canvas.clientTop * 2) * scale)
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
    const ctx = this.context
    ctx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0)
    const { home, screen, modes, graph, memory, stats, matrix,solver,program } = this.store.state
    useScreenTheme(ctx, modes.screenTheme)
    this.canvas.dataset.theme = modes.screenTheme
    const palette = screenPalette(ctx)
    this.canvas.toggleAttribute('data-surface',modes.graph==='3D'&&screen.kind==='graph'&&graph.view.panel==='plot')
    this.canvas.toggleAttribute('data-plot-touch',modes.graph!=='3D'&&screen.kind==='graph'&&graph.view.panel==='plot'&&
      ['free','trace','result'].includes(graph.plot?.intent??''))
    ctx.fillStyle = screen.kind === 'off' ? palette.off : palette.background
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    this.syncReadout(home, screen, modes)
    if (screen.kind === 'off'||screen.kind==='engineering'||screen.kind==='python'||screen.kind==='formulas'||screen.kind==='sessions') return
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    if(screen.kind==='about') {
      this.setFont(13,true);ctx.fillStyle=palette.result;ctx.fillText('ABOUT',PADDING,21)
      this.menuLine(0,'Graphing Calc 84')
      this.menuLine(2,'CAS engine: Giac / Xcas')
      this.menuLine(3,'Bernard Parisse, Renée De Graeve')
      this.menuLine(4,'and contributors')
      this.menuLine(6,'GNU GPL version 3')
      this.menuLine(7,'Source and notices in the repository')
      return
    }
    if(this.lastCasStatus&&(screen.kind==='mode'||screen.kind==='home')) {
      this.paintStatus(modes, home.insert)
      this.setFont(15,true);ctx.fillStyle=palette.result
      ctx.fillText(this.lastCasStatus,PADDING,56)
      if(this.lastCasStatus==='Calculating…')this.menuLine(2,'ON to cancel')
      return
    }
    const horizontal = modes.graph!=='3D' && modes.split === 'HORIZONTAL' && graph.view.panel === 'plot' && graph.plot
    if (horizontal && (screen.kind === 'home' || screen.kind === 'graph')) {
      this.graphDisplay.paintHorizontalHome(graph, modes, memory, stats, matrix.values, screen.kind === 'graph')
      this.paintDrawing(graph,modes,program)
      this.paintHome(home, modes, HORIZONTAL_HOME_TOP + 1, screen.kind === 'home')
      return
    }
    if (screen.kind === 'graph'||screen.kind==='drawPen') {
      this.graphDisplay.paint(screen.kind==='drawPen'?{...graph,view:graphView('plot')}:graph,modes,memory,stats,matrix.values)
      if(screen.kind==='drawPen'||graph.view.panel==='plot'||(graph.view.panel==='table'&&modes.split==='GRAPH-TABLE')) {
        if (modes.graph!=='3D') this.paintDrawing(graph,modes,program,screen.kind==='drawPen'?screen:undefined)
        this.canvas.dataset.graphResolution=modes.graph!=='3D'&&this.graphDisplay.pending?'preview':'full'
      } else delete this.canvas.dataset.graphResolution
      return
    }
    if (screen.kind === 'stats') { this.statsDisplay.paint(stats,modes,activeWindow(graph,modes)); return }
    if (screen.kind === 'matrix') { paintMatrix(ctx,matrix,modes); return }
    if(screen.kind==='solver') {paintSolver(ctx,solver,memory,modes,this.measure);return}
    if(screen.kind==='program') {
      const run=program.view.kind==='run'?program.run:null
      if(run&&run.surface!=='home'&&run.pending?.kind!=='menu'&&run.pending?.kind!=='input') {
        this.graphDisplay.paint({...graph,view:graphView(run.surface==='graph'?'plot':'table')},modes,memory,stats,matrix.values)
        if(run.surface==='graph') {
          const w=activeWindow(graph,modes)
          if(program.background!==null)paintProgramDrawing(ctx,program.pictures[program.background]??[],w,modes,graph.format.background)
          paintProgramDrawing(ctx,run.graphics,w,modes,graph.format.background,run.pending?.kind==='graphInput'?run.pending:undefined)
        }
        this.setFont(11);ctx.fillStyle=palette.result;ctx.fillText(runtimeStatus(run),15,232)
      } else paintProgram(ctx,program)
      return
    }
    if(screen.kind==='catalog') {
      const catalogItems=catalogFor(screen.cas)
      this.setFont(12,true);ctx.fillStyle=palette.result;ctx.fillText('CATALOG',PADDING,21)
      ctx.textAlign='right';ctx.fillText(String(screen.selected+1)+'/'+catalogItems.length,WIDTH-PADDING,21);ctx.textAlign='left'
      ctx.fillStyle=palette.rule;ctx.fillRect(PADDING,31,LINE_WIDTH,1)
      if(screen.help) {
        const item=catalogItems[screen.selected]
        const signature=catalogSyntax(item.token??'',item.label)
        const cursor=screen.help.cursor
        const left=item.label+inputText(screen.help.draft.slice(0,cursor))
        const right=inputText(screen.help.draft.slice(cursor))
        const offset=Math.max(0,this.measure(left,14)-274)
        ctx.save();ctx.beginPath();ctx.rect(PADDING,37,LINE_WIDTH,30);ctx.clip()
        this.setFont(14);ctx.fillStyle=palette.text;ctx.fillText(left+right,PADDING-offset,55)
        this.paintCursor({ size: 14, x: this.measure(left,14), y: 0 }, PADDING-offset, 55)
        ctx.restore()
        programErrorLines(signature).forEach((line,i)=>this.menuLine(i+2,line))
        this.setFont(11);ctx.fillStyle=palette.muted;ctx.fillText('CLEAR Back     ENTER Paste',PADDING,232)
        return
      }
      const first=Math.floor(screen.selected/catalogRows)*catalogRows
      catalogItems.slice(first,first+catalogRows).forEach(({label},i)=>this.menuLine(i,label,first+i===screen.selected))
      return
    }
    if(screen.kind==='programExport'||screen.kind==='programFileError') {
      this.setFont(12,true);ctx.fillStyle=screen.kind==='programFileError'?palette.error:palette.result
      ctx.fillText(screen.kind==='programExport'?'EXPORT .8XP':'PROGRAM FILE ERROR',PADDING,21)
      ctx.fillStyle=palette.rule;ctx.fillRect(PADDING,31,LINE_WIDTH,1)
      if(screen.kind==='programExport') {
        const names=programNames(program)
        const first=Math.max(0,screen.selected-7)
        if(!names.length)this.menuLine(0,'No saved programs')
        else names.slice(first,first+8).forEach((name,i)=>this.menuLine(i,menuLabel(first+i)+':'+name,screen.selected===first+i))
      } else {
        const lines=programErrorLines(screen.message)
        lines.slice(screen.offset,screen.offset+8).forEach((line,i)=>this.menuLine(i,line))
        this.setFont(11);ctx.fillStyle=palette.muted;ctx.fillText('ENTER to return',PADDING,232)
      }
      return
    }
    if (screen.kind === 'menu') this.paintTabs(screen)
    else if (screen.kind === 'home') this.paintStatus(modes, home.insert)
    else {
      this.setFont(11, true)
      ctx.fillStyle = palette.muted
      ctx.fillText(titles[screen.kind], PADDING, 21)
      if (screen.kind === 'clock') {
        ctx.textAlign = 'right'
        ctx.fillText(dateText(modes.clock), WIDTH - PADDING, 21)
        ctx.textAlign = 'left'
      }
    }
    ctx.fillStyle = palette.rule
    ctx.fillRect(PADDING, 31, LINE_WIDTH, 1)
    if (screen.kind === 'home') this.paintHome(home, modes)
    else if (screen.kind === 'menu') this.paintMathMenu(screen)
    else if (screen.kind === 'mode') this.paintMode(screen, modes)
    else if (screen.kind === 'clock') this.paintClock(screen)
    else if (screen.kind === 'pieces') {
      this.menuLine(0, 'Pieces   ' + screen.count, true)
      this.menuLine(2, 'ENTER to insert')
    } else if (screen.kind === 'wizard') this.paintProbabilityWizard(screen)
    else this.paintSystemMenu(screen)
  }

  private paintStatus(modes: Modes, insert: boolean): void {
    const ctx = this.context
    const { muted, accent, selected } = screenPalette(ctx)
    this.setFont(11, true)
    ctx.fillStyle = muted
    const end = WIDTH - PADDING
    let right = end
    if (modes.cas === 'ON') {
      right -= 37
      ctx.beginPath()
      ctx.roundRect(right, 8, 37, 18, 5)
      ctx.fillStyle = selected
      ctx.fill()
      ctx.fillStyle = accent
      ctx.fillText('CAS', right + 8, 21)
      right -= 9
    }
    if (insert) {
      right -= 18
      ctx.fillStyle = accent
      ctx.fillText('INS', right, 21)
      right -= 9
    }
    ctx.fillStyle = muted
    if (modes.clock.shown) {
      const clock = clockText(modes.clock)
      const width = ctx.measureText(clock).width
      ctx.fillText(clock, right - width, 21)
      right -= width + 10
    }
    ctx.fillText([modes.angle, modes.complex.toUpperCase(), modes.entry].join(' · '),
      PADDING, 21, right - PADDING)
  }

  private paintDrawing(graph:CalculatorStore['state']['graph'],modes:Modes,program:CalculatorStore['state']['program'],pen?:{x:string;y:string;down:boolean}):void {
    if(program.background===null&&!program.drawing.length&&!pen)return
    const w=activeWindow(graph,modes)
    if(program.background!==null)paintProgramDrawing(this.context,program.pictures[program.background]??[],w,modes,graph.format.background)
    paintProgramDrawing(this.context,program.drawing,w,modes,graph.format.background,pen)
    if(pen) {
      this.setFont(11);this.context.fillStyle=screenPalette(this.context).result
      this.context.fillText(pen.down?'Pen down':'Pen up',15,232)
    }
  }

  private syncReadout(home: HomeState, screen: Screen, modes: Modes): void {
    let status: string = screen.kind
    if (screen.kind==='engineering') status=engineeringTools[screen.tool]
    if (screen.kind === 'error') status = 'ERR:' + screen.code
    else if (screen.kind === 'mem' || screen.kind === 'reset') status = menuItems[screen.kind][screen.selected]
    else if (screen.kind === 'menu') {
      const tab = menus[screen.group][screen.tab]
      status = tab.title + ' ' + (itemsForMenu(screen.group,screen.tab,this.store.state.stats.lists)[screen.selected]?.label??'')
    } else if (screen.kind === 'mode') {
      status = 'MODE ' + (modeRows[screen.row]?.choices[screen.column] ?? (screen.row === modeRows.length ? 'SET CLOCK' : 'LANGUAGE ENGLISH'))
    } else if (screen.kind === 'clock') {
      status = 'SET CLOCK ' + clockLabels[screen.selected]
    }
    if (screen.kind === 'graph') status = graphStatus(this.store.state.graph,modes)
    if (screen.kind === 'stats') status = statsStatus(this.store.state.stats)
    if(screen.kind==='matrix')status=matrixStatus(this.store.state.matrix.view)
    if(screen.kind==='solver')status=solverStatus(this.store.state.solver)
    const program=this.store.state.program
    const run=screen.kind==='program'&&program.view.kind==='run'?program.run:null
    if(screen.kind==='program')status=run?'PROGRAM '+runtimeStatus(run):programStatus(program)
    if(screen.kind==='catalog') {
      const item=catalogFor(screen.cas)[screen.selected]
      status='CATALOG '+(screen.help?'Help '+catalogSyntax(item.token??'',item.label):item.label)
    }
    if(screen.kind==='programExport')status='EXPORT .8xp '+(programNames(this.store.state.program)[screen.selected]??'No saved programs')
    if(screen.kind==='programFileError')status=screen.message
    if(screen.kind==='drawPen')status='Pen '+(screen.down?'down':'up')+' X='+screen.x+' Y='+screen.y
    if(screen.kind==='about')status='About. Graphing Calc 84. Giac / Xcas by Bernard Parisse, Renée De Graeve and contributors. GNU GPL version 3.'
    if (screen.kind === 'pieces') status = 'PIECEWISE ' + screen.count + ' pieces'
    else if (screen.kind === 'wizard') status = screen.name + ' ' +
      (probabilityFields[screen.name][screen.selected] ?? 'Paste')
    const selected = screen.kind !== 'home' || home.selection === null ? undefined : home.transcript[Math.floor(home.selection / 2)]
    if (selected && home.selection !== null) {
      status = home.selection % 2 === 0 ? 'History entry ' + inputText(selected.tokens)
        : 'History answer ' + (selected.shown ?? formatAnswer(selected.result))
    }
    const previous = home.transcript.length > home.hiddenBefore ? home.transcript.at(-1) : undefined
    const input = inputText(home.input)
    const result = previous ? previous.shown ?? formatAnswer(previous.result) : ''
    const graph=this.store.state.graph
    const surface=screen.kind==='graph'&&modes.graph==='3D'&&graph.view.panel==='plot'?graph.surface:undefined
    const surfaceValues=surface?.trace?traceLabels(surface.trace,modes):undefined
    if(this.lastCasStatus)status=this.lastCasStatus
    const text = [status, input ? 'Input ' + input : '', result ? 'Answer ' + result : ''].filter(Boolean).join('. ')
    if (this.readout.textContent !== text) this.readout.textContent = text
    Object.assign(this.readout.dataset, {
      screen: screen.kind, input, answer: result, cursor: String(home.cursor), insert: String(home.insert),
      modifier: this.getModifier(), entry: modes.entry, angle: modes.angle, complex: modes.complex,
      cas:modes.cas,exactApprox:modes.exactApprox,casStatus:this.lastCasStatus,
      history: modes.keepHistory, historySelection: selected ? status : '',
      programOutput: run?.lines.filter(Boolean).join('\n')??'',
      programState: run?runtimeStatus(run):'',
      catalogItem:screen.kind==='catalog'?catalogFor(screen.cas)[screen.selected].label:'',
      graphPanel: screen.kind === 'graph' ? graph.view.panel : '',
      graphMode:modes.graph,
      graphX: modes.graph==='3D'?surfaceValues?.[0]??'':screen.kind === 'graph' && graph.plot?.visible ? formatAnswer(graph.plot.x,modes) : '',
      graphY: modes.graph==='3D'?surfaceValues?.[1]??'':screen.kind === 'graph' && graph.plot?.visible ? formatAnswer(graph.plot.y,modes) : '',
      graphZ:surfaceValues?.[2]??'',
      graphResult:modes.graph!=='3D' && screen.kind === 'graph' && graph.plot?.result ? formatAnswer(graph.plot.result.amount,modes) : '',
      surfaceYaw:surface?String(surface.yaw):'',surfacePitch:surface?String(surface.pitch):'',surfaceZoom:surface?String(surface.zoom):'',
      surfaceStyle:surface?(surface.wireframe?'wireframe':'shaded'):'',
      graphCell: screen.kind === 'graph' && this.store.state.graph.view.panel==='table' ? this.selectedGraphCell(modes) : '',
      statPanel: screen.kind==='stats'?this.store.state.stats.view.panel:'',
      statResult: this.store.state.stats.result?.values.map(([key,value])=>`${key}=${formatAnswer(value,modes)}`).join(' ')??'',
      matrixStage:screen.kind==='matrix'?this.store.state.matrix.view?.stage??'':'',
      solverStage:screen.kind==='solver'?this.store.state.solver.stage:'',
      solution:screen.kind==='solver'&&this.store.state.solver.result?
        formatAnswer(this.store.state.solver.result.value,modes):'',
      programView:screen.kind==='program'?this.store.state.program.view.kind:'',
      programLine:screen.kind==='program'&&this.store.state.program.editor?String(this.store.state.program.editor.line+1):'',
    })
  }

  private selectedGraphCell(modes: Modes): string {
    const { graph,memory,stats,matrix } = this.store.state
    const engine = new GraphMath(graph,modes,{...memory,matrices:matrix.values},stats)
    const { row,column } = graph.view
    const x = engine.tableInput(row)
    if (!x) return ''
    if (!column) return formatAnswer(x.toString(),modes)
    const selected = engine.columns()[column-1]
    if (!selected || (graph.table.dependent==='Ask' && !graph.table.revealed.includes(modes.graph+':'+row+':'+column))) return ''
    try { return formatAnswer(engine.cell(selected,x).toString(),modes) } catch { return 'ERR' }
  }

  private homeRows(home: HomeState, modes: Modes): Row[] {
    if (this.currentRows?.home === home && this.currentRows.entry === modes.entry &&
        this.currentRows.theme === modes.screenTheme) return this.currentRows.rows
    const lines: Row[] = []
    const mathPrint = modes.entry === 'MATHPRINT'
    for (const [index, item] of home.transcript.entries()) {
      if (home.selection === null && index < home.hiddenBefore) continue
      const input = expressionRows(item.tokens, undefined, this.measure, LINE_WIDTH, mathPrint, 18)
      lines.push(...input.map(box => ({ box, selected: home.selection === index * 2 })))
      const output = item.casResult
        ? expressionRows(item.casResult.box, undefined, this.measure, LINE_WIDTH, true, 24, 600)
        : answerRows(item.shown ?? formatAnswer(item.result), this.measure, LINE_WIDTH, mathPrint, 24, 600)
      lines.push(...output.map((box, i) => ({
        box, right: true, selected: home.selection === index * 2 + 1, separator: i === output.length - 1,
      })))
    }
    lines.push(...expressionRows(home.input, home.selection === null ? home.cursor : undefined, this.measure, LINE_WIDTH, mathPrint, 18)
      .map(box => ({ box })))
    this.currentRows = { home, entry: modes.entry, theme: modes.screenTheme, rows: lines }
    return lines
  }

  private paintHome(home: HomeState, modes: Modes, contentTop = HEAD, showCursor = true): void {
    const ctx = this.context
    const palette = screenPalette(ctx)
    const rows = this.homeRows(home, modes)
    const heights = rows.map(({ box, separator }) =>
      Math.ceil(box.above + box.below) + (separator ? CALCULATION_GAP : 1))
    const capacity = HEIGHT - contentTop - 2
    const target = rows.findIndex(row => row.selected || row.box.caret)
    let end = rows.length
    let used = 0
    if (target >= 0 && target < end - 1) {
      for (let index = target; index < end; index++) {
        if (used + heights[index] > capacity) {
          end = Math.max(target + 1, index)
          break
        }
        used += heights[index]
      }
    }
    let start = end - 1
    used = heights[start]
    while (start > 0 && used + heights[start - 1] <= capacity) used += heights[--start]
    // Keep a partial answer visible only when the user is browsing or the latest pair needs the space.
    const nextInput = rows.findIndex((row, index) => index > start && !row.right)
    if (rows[start].right && nextInput > start && nextInput < end - 1 && (target === -1 || nextInput <= target)) start = nextInput

    ctx.save()
    ctx.beginPath()
    ctx.rect(PADDING - 4, contentTop, LINE_WIDTH + 8, capacity)
    ctx.clip()
    let top = contentTop + 2
    for (let index = start; index < end; index++) {
      const { box, right, selected, separator } = rows[index]
      const base = top + box.above
      const scrollX = box.caret ? Math.max(0, box.caret.x + box.caret.size - LINE_WIDTH) : 0
      const x = right ? WIDTH - PADDING - box.width : PADDING - scrollX
      if (selected) drawSelection(ctx, PADDING - 4, top, LINE_WIDTH + 8, heights[index] - (separator ? CALCULATION_GAP : 0))
      ctx.fillStyle = right ? palette.result : palette.input
      box.draw(ctx, x, base)
      if (box.caret && showCursor) {
        this.paintCursor(box.caret, x, base, contentTop)
        this.entryLine = { top, height: Math.min(HEIGHT - top, Math.max(22, heights[index])) }
      }
      top += heights[index]
      if (separator) {
        ctx.fillStyle = palette.rule
        ctx.fillRect(PADDING, top - 4, LINE_WIDTH, 1)
      }
    }
    ctx.restore()
  }

  private paintCursor(caret: Caret, x: number, baseline: number, contentTop = HEAD): void {
    const ctx = this.context
    const palette = screenPalette(ctx)
    const y = baseline + caret.y
    x += caret.x
    const modifier = this.getModifier()
    if (this.blink) drawCaretBar(ctx, x, y, caret.size)
    if (modifier === 'normal') return
    const label = modifier === 'second' ? '2nd' : 'A'
    this.setFont(9, true)
    const width = Math.ceil(ctx.measureText(label).width) + 8
    const left = Math.min(WIDTH - PADDING - width, x + 4)
    const above = Math.round(y - caret.size * .8) - 14
    const top = Math.min(HEIGHT - 16, above >= contentTop ? above : Math.round(y + 2))
    ctx.fillStyle = palette.accent
    ctx.beginPath()
    ctx.roundRect(left, top, width, 13, 4)
    ctx.fill()
    ctx.fillStyle = palette.background
    ctx.fillText(label, left + 4, top + 10)
  }

  private paintTabs(screen: Extract<Screen, { kind: 'menu' }>): void {
    drawScreenTabs(this.context, menus[screen.group].map(group => group.title), screen.tab)
  }

  private paintMathMenu(screen: Extract<Screen, { kind: 'menu' }>): void {
    const items = itemsForMenu(screen.group,screen.tab,this.store.state.stats.lists)
    const start = Math.max(0, screen.selected - 8)
    items.slice(start, start + 9).forEach((item, index) => {
      this.menuLine(index, menuLabel(index + start) + ':' + item.label, index + start === screen.selected)
    })
    if (items.length > start + 9) {
      this.context.fillStyle = screenPalette(this.context).muted
      this.context.fillText('↓', WIDTH - PADDING - 8, HEIGHT - 6)
    }
  }

  private menuLine(row: number, label: string, selected = false): void {
    const y = FIRST_LINE + row * LINE_HEIGHT
    const ctx = this.context
    if (selected) drawSelection(ctx, PADDING - 4, y - 16, LINE_WIDTH + 8, 20)
    this.setFont(16)
    ctx.fillStyle = screenPalette(ctx).text
    ctx.fillText(label, PADDING + 3, y, LINE_WIDTH - 3)
  }

  private paintSystemMenu(screen: SystemScreen): void {
    const hasTitle = screen.kind !== 'mem'
    if (screen.kind === 'error') {
      this.setFont(19, true)
      this.context.fillStyle = screenPalette(this.context).error
      this.context.fillText('ERR:' + screen.code, PADDING + 3, 57, LINE_WIDTH - 3)
    }
    if (screen.kind === 'reset') this.menuLine(0, 'Clear RAM?')
    for (const [index, option] of menuItems[screen.kind].entries()) {
      this.menuLine(index + (hasTitle ? 2 : 0), String(index + 1) + ':' + option, screen.selected === index)
    }
    if (screen.kind === 'error') {
      this.setFont(12)
      this.context.fillStyle = screenPalette(this.context).muted
      const words = errorHelp[screen.code].split(' ')
      let line = ''
      let y = 157
      for (const word of words) {
        const next = line ? line + ' ' + word : word
        if (this.context.measureText(next).width > LINE_WIDTH) {
          this.context.fillText(line, PADDING, y)
          y += 17
          line = word
        } else line = next
      }
      this.context.fillText(line, PADDING, y)
    }
  }

  private paintMode(screen: Extract<Screen, { kind: 'mode' }>, modes: Modes): void {
    const start = Math.max(0, screen.row - 4)
    const ctx = this.context
    const palette = screenPalette(ctx)
    for (let row = start; row <= Math.min(start + 4, modeRows.length + 1); row++) {
      const top = 47 + (row - start) * 39
      const group = modeRows[row]
      if (row === screen.row) drawSelection(ctx, PADDING - 4, top - 11, LINE_WIDTH + 8, group ? 33 : 19)
      if (!group) {
        this.setFont(13, true)
        ctx.fillStyle = palette.text
        ctx.fillText(row === modeRows.length ? 'SET CLOCK' : 'LANGUAGE   ENGLISH', PADDING + 3, top + 2)
        continue
      }
      this.setFont(10, true)
      ctx.fillStyle = row === screen.row ? palette.input : palette.muted
      ctx.fillText(group.title, PADDING + 3, top)
      this.setFont(12, true)
      let x = PADDING + 3
      const active = selectedModeColumn(row, modes)
      group.choices.forEach((option, column) => {
        const width = ctx.measureText(option).width
        const focused = row === screen.row && column === screen.column
        ctx.fillStyle = active === column ? palette.result : focused ? palette.accent : palette.text
        ctx.fillText(option, x, top + 15)
        if (active === column || focused) {
          ctx.fillStyle = palette.accent
          ctx.fillRect(x, top + 18, width, focused && active !== column ? 1 : 2)
        }
        x += width + (group.choices.length > 6 ? 8 : 11)
      })
    }
  }

  private paintProbabilityWizard(screen: Extract<Screen, { kind: 'wizard' }>): void {
    this.menuLine(0, screen.name)
    for (const [index, label] of probabilityFields[screen.name].entries()) {
      const tokens = screen.fields[index]
      const text = label + '   ' + inputText(tokens)
      this.menuLine(index + 2, text, index === screen.selected)
      if (index === screen.selected) {
        const cursor = this.measure(label + '   ' + inputText(tokens.slice(0, screen.cursor)), 16)
        this.paintCursor({ size: 16, x: cursor, y: 0 }, PADDING + 3, FIRST_LINE + (index + 2) * LINE_HEIGHT)
      }
    }
    this.menuLine(6, 'Paste', screen.selected === 3)
  }

  private paintClock(screen: Extract<Screen, { kind: 'clock' }>): void {
    clockLabels.forEach((label, row) => {
      const value = screen.values[row]
      this.menuLine(row, value === undefined ? label + (screen.invalid ? '   ERR:VALIDATION' : '') : label + '   ' + value, row === screen.selected)
    })
  }
}
