import type { Calculation, CalculatorStore } from './calculator-state'
import { formatAnswer } from './format'
import { GraphDisplay } from './graph-display'
import { activeWindow, enabledCurves, graphView } from './graph-state'
import { answerRows, expressionRows } from './mathprint-layout'
import type { Modes } from './modes'
import { paintProgramDrawing } from './program-display'
import { screenPalette, setScreenFont, useScreenTheme } from './screen-theme'

const width = 320
const height = 240
const scale = 2
const margin = 15
const usableWidth = width - 2 * margin
type State = CalculatorStore['state']

function newContext(logicalHeight: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = logicalHeight * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('The browser could not create a PNG canvas.')
  ctx.scale(scale, scale)
  return ctx
}

export function copyScreen(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = newContext(height)
  ctx.drawImage(canvas, 0, 0, width, height)
  return ctx.canvas
}

export function shareableCalculation({ home }: State): Calculation | undefined {
  const index = home.selection === null ? home.transcript.length - 1 : Math.floor(home.selection / 2)
  return home.transcript.at(index)
}

export function calculationImage(calculation: Calculation, modes: Modes): HTMLCanvasElement {
  const ctx = newContext(height)
  useScreenTheme(ctx, modes.screenTheme)
  const palette = screenPalette(ctx)
  const measure = (text: string, size: number, weight = 400) => {
    setScreenFont(ctx, size, weight)
    return ctx.measureText(text).width
  }
  const mathPrint = modes.entry === 'MATHPRINT'
  const input = expressionRows(calculation.tokens, undefined, measure, usableWidth, mathPrint, 18)
  const answer = calculation.casResult ? expressionRows(calculation.casResult.box, undefined, measure, usableWidth, true, 24, 600) :
    answerRows(calculation.shown ?? formatAnswer(calculation.result), measure, usableWidth, mathPrint, 24, 600)
  const combined = [...input, ...answer].reduce((sum, box) => sum + Math.ceil(box.above + box.below) + 2, 0)
  const logicalHeight = Math.max(98, combined + 46)
  ctx.canvas.height = logicalHeight * scale
  ctx.scale(scale, scale)
  ctx.fillStyle = palette.background
  ctx.fillRect(0, 0, width, logicalHeight)
  ctx.fillStyle = palette.input
  let y = margin
  for (const box of input) {
    box.draw(ctx, margin, y + box.above)
    y += Math.ceil(box.above + box.below) + 2
  }
  ctx.fillStyle = palette.rule
  ctx.fillRect(margin, y + 4, usableWidth, 1)
  y += 15
  ctx.fillStyle = palette.result
  for (const box of answer) {
    box.draw(ctx, width - margin - box.width, y + box.above)
    y += Math.ceil(box.above + box.below) + 2
  }
  return ctx.canvas
}

export function hasGraphImage({ graph, modes, stats, program }: State): boolean {
  return enabledCurves(graph, modes.graph).length > 0 ||
    (modes.graph !== '3D' && (stats.plots.some(plot => plot.enabled) ||
      !!stats.shade || program.drawing.length > 0 || program.background !== null))
}

export function graphImage(state: State, signal: AbortSignal): Promise<HTMLCanvasElement> {
  const { graph, memory, stats, matrix, program } = state
  const modes: Modes = { ...state.modes, split: 'FULL' }
  const plot = { ...graph, view: graphView('plot') }
  const ctx = newContext(height)
  useScreenTheme(ctx, modes.screenTheme)
  const palette = screenPalette(ctx)

  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    if (signal.aborted) { abort(); return }
    const renderer = new GraphDisplay(ctx, (text, size) => {
      setScreenFont(ctx, size)
      return ctx.measureText(text).width
    }, draw, true)
    signal.addEventListener('abort', abort, { once: true })
    function draw(): void {
      if (signal.aborted) return
      try {
        ctx.fillStyle = palette.background
        ctx.fillRect(0, 0, width, height)
        renderer.paint(plot, modes, memory, stats, matrix.values)
        if (renderer.pending) return
        if (modes.graph !== '3D' && (program.background !== null || program.drawing.length)) {
          const window = activeWindow(graph, modes)
          if (program.background !== null)
            paintProgramDrawing(ctx, program.pictures[program.background] ?? [], window, modes, graph.format.background)
          paintProgramDrawing(ctx, program.drawing, window, modes, graph.format.background)
        }
        signal.removeEventListener('abort', abort)
        resolve(ctx.canvas)
      } catch (error) {
        signal.removeEventListener('abort', abort)
        reject(error)
      }
    }
    draw()
  })
}

export function pngFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(new File([blob], name, { type: 'image/png' }))
      else reject(new Error('The browser could not save the PNG.'))
    }, 'image/png')
  })
}
