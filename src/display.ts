import { menuItems, type Modifier } from './calculator'
import type { CalculatorStore, HomeState, Screen } from './calculator-state'
import { formatAnswer } from './math'
import { glyph, inputText } from './tokens'

const WIDTH = 320
const HEIGHT = 240
const PADDING = 15
const LINE_WIDTH = WIDTH - PADDING * 2
const FIRST_LINE = 52
const LINE_HEIGHT = 23
const VISIBLE_LINES = 9

const palette = {
  background: '#102729',
  off: '#101719',
  rule: '#305052',
  text: '#e7f5eb',
  muted: '#a4c4b7',
  result: '#9ce6c7',
  selected: '#255250',
  second: '#4aa3df',
  alpha: '#6cc04a',
}

interface Line {
  text: string
  right?: boolean
  selected?: boolean
  cursorX?: number
}

const titles = { mem: 'MEM', reset: 'RAM reset', error: 'ERROR' }

export class Display {
  private readonly context: CanvasRenderingContext2D
  private blink = true

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly readout: HTMLOutputElement,
    private readonly store: CalculatorStore,
    private readonly getModifier: () => Modifier,
  ) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('A 2D canvas is required.')
    this.context = context
    window.addEventListener('resize', () => this.paint())
    window.setInterval(() => {
      this.blink = !this.blink
      this.paint()
    }, 500)
  }

  refresh(): void {
    this.blink = true
    this.paint()
  }

  private paint(): void {
    const scale = window.devicePixelRatio || 1
    const width = Math.round(WIDTH * scale)
    const height = Math.round(HEIGHT * scale)
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
    const ctx = this.context
    ctx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0)
    const { home, screen } = this.store.state
    ctx.fillStyle = screen.kind === 'off' ? palette.off : palette.background
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    this.syncReadout(home, screen)
    if (screen.kind === 'off') return

    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    ctx.font = 'bold 11px system-ui, sans-serif'
    ctx.fillStyle = palette.muted
    ctx.fillText(screen.kind === 'home' ? 'HOME' : titles[screen.kind], PADDING, 21)
    if (screen.kind === 'home') {
      ctx.textAlign = 'right'
      ctx.fillText('CLASSIC', WIDTH - PADDING, 21)
      ctx.textAlign = 'left'
    }
    ctx.fillStyle = palette.rule
    ctx.fillRect(PADDING, 31, LINE_WIDTH, 1)
    ctx.font = '17px monospace'
    if (screen.kind === 'home') this.paintHome(home)
    else this.paintMenu(screen)
  }

  private syncReadout(home: HomeState, screen: Screen): void {
    const status = screen.kind === 'error'
      ? 'ERR:' + screen.code
      : screen.kind === 'mem' || screen.kind === 'reset'
        ? menuItems[screen.kind][screen.selected]
        : screen.kind
    const previous = home.transcript.at(-1)
    const input = inputText(home.input)
    const result = previous ? formatAnswer(previous.result) : ''
    const text = [
      status, input ? 'Input ' + input : '', result ? 'Answer ' + result : '',
    ].filter(Boolean).join('. ')
    if (this.readout.textContent !== text) this.readout.textContent = text
    this.readout.dataset.screen = screen.kind
    this.readout.dataset.input = input
    this.readout.dataset.answer = result
    this.readout.dataset.cursor = String(home.cursor)
    this.readout.dataset.insert = String(home.insert)
    this.readout.dataset.modifier = this.getModifier()
  }

  private paintHome(home: HomeState): void {
    const lines: Line[] = []
    for (const [index, item] of home.transcript.entries()) {
      lines.push(...this.wrap(item.tokens).map(line => ({ ...line, selected: home.selection === index * 2 })))
      lines.push({ text: formatAnswer(item.result), right: true, selected: home.selection === index * 2 + 1 })
    }
    lines.push(...this.wrap(home.input, home.selection === null ? home.cursor : undefined))

    const selected = lines.findIndex(line => line.selected || line.cursorX !== undefined)
    const tail = Math.max(0, lines.length - VISIBLE_LINES)
    const start = Math.min(tail, Math.max(0, selected))
    for (const [row, line] of lines.slice(start, start + VISIBLE_LINES).entries()) {
      this.paintLine(row, line)
      if (line.cursorX !== undefined && this.blink) this.paintCursor(row, line.cursorX, home.insert)
    }
  }

  private wrap(tokens: readonly string[], cursor?: number): Line[] {
    const ctx = this.context
    const lines: Line[] = []
    let line: Line = { text: '' }
    for (let index = 0; index <= tokens.length; index++) {
      const part = index === tokens.length ? ' ' : glyph(tokens[index])
      const position = ctx.measureText(line.text).width
      if (line.text && position + ctx.measureText(part).width > LINE_WIDTH &&
          (index < tokens.length || cursor === index)) {
        lines.push(line)
        line = { text: '' }
      }
      if (index === cursor) line.cursorX = ctx.measureText(line.text).width
      if (index < tokens.length) line.text += part
    }
    lines.push(line)
    return lines
  }

  private paintLine(row: number, line: Line): void {
    const ctx = this.context
    const y = FIRST_LINE + row * LINE_HEIGHT
    if (line.selected) {
      ctx.fillStyle = palette.selected
      ctx.fillRect(PADDING - 4, y - 17, LINE_WIDTH + 8, 21)
    }
    ctx.fillStyle = line.right ? palette.result : palette.text
    ctx.textAlign = line.right ? 'right' : 'left'
    ctx.fillText(line.text, line.right ? WIDTH - PADDING : PADDING, y)
    ctx.textAlign = 'left'
  }

  private paintCursor(row: number, offset: number, insert: boolean): void {
    const ctx = this.context
    const y = FIRST_LINE + row * LINE_HEIGHT
    const x = PADDING + offset
    const modifier = this.getModifier()
    ctx.fillStyle = modifier === 'second' ? palette.second
      : modifier === 'normal' ? palette.result : palette.alpha
    if (insert && modifier === 'normal') {
      ctx.fillRect(x, y + 2, 11, 2)
    } else {
      ctx.globalAlpha = modifier === 'normal' ? 0.65 : 1
      ctx.fillRect(x, y - 15, 11, 18)
      ctx.globalAlpha = 1
      if (modifier !== 'normal') {
        ctx.fillStyle = palette.background
        ctx.fillText(modifier === 'second' ? '↑' : 'A', x, y)
      }
    }
  }

  private paintMenu(screen: Exclude<Screen, { kind: 'off' | 'home' }>): void {
    const title = screen.kind === 'error' ? 'ERR:' + screen.code : screen.kind === 'reset' ? 'Clear RAM?' : ''
    if (title) this.paintLine(0, { text: title })
    for (const [index, option] of menuItems[screen.kind].entries()) {
      this.paintLine(index + (title ? 2 : 0), {
        text: String(index + 1) + ':' + option,
        selected: screen.selected === index,
      })
    }
  }
}
