import type { Modes } from './modes'
import { graphColors, type GraphFormat } from './graph-state'

export const modernScreen = {
  background: '#111318', off: '#111318', rule: '#23262D', border: '#262A31',
  text: '#E8EBF0', input: '#C9CED6', muted: '#8B93A1', result: '#FFFFFF',
  accent: '#4AA3DF', error: '#FF6B6B', selected: 'rgba(74, 163, 223, 0.2)',
  axis: '#3A3F48', grid: '#1E2127', marker: '#FFBD77',
  family: '"Calc Inter", "Segoe UI Symbol", sans-serif',
  curves: graphColors as readonly string[],
}

export const classicScreen: typeof modernScreen = {
  background: '#CAD3B6', off: '#B9C3A7', rule: '#9CA78F', border: '#6D7863',
  text: '#20291F', input: '#2B3426', muted: '#3D4939', result: '#182217',
  accent: '#244A32', error: '#762525', selected: 'rgba(36, 74, 50, 0.2)',
  axis: '#68755F', grid: '#B5BFA5', marker: '#674414', family: 'monospace',
  curves: ['#173D68','#7A252E','#285226','#695214','#5C326D','#713D15','#273224'],
}

export const modernLightScreen: typeof modernScreen = {
  background: '#F8FAFD', off: '#EDF2F8', rule: '#D6DFEB', border: '#A5B4C8',
  text: '#17263C', input: '#30445E', muted: '#4A5E77', result: '#10243D',
  accent: '#075483', error: '#A32438', selected: '#DCECF8',
  axis: '#60758E', grid: '#DFE7F0', marker: '#83500C', family: modernScreen.family,
  curves: ['#14548E', '#992E45', '#216343', '#725313', '#653B83', '#873E20', '#293E5B'],
}

const palettes: Record<Modes['screenTheme'], typeof modernScreen> = {
  MODERN: modernScreen, 'CLASSIC LCD': classicScreen, 'MODERN LIGHT': modernLightScreen,
}

export const lightGraphBackground = '#CAD3CD'
export const lightGraphCurves = ['#173D68','#7A252E','#285226','#695214','#5C326D','#713D15','#273224']

export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => [1, 3, 5].reduce((total, start, index) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    const light = channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
    return total + light * [.2126, .7152, .0722][index]
  }, 0)
  const first = luminance(a), second = luminance(b)
  return (Math.max(first, second) + .05) / (Math.min(first, second) + .05)
}

const themes = new WeakMap<CanvasRenderingContext2D, typeof modernScreen>()
export const screenPalette = (ctx: CanvasRenderingContext2D) => themes.get(ctx) ?? modernScreen

export function graphPaper(ctx: CanvasRenderingContext2D, background: GraphFormat['background']): string {
  const palette = screenPalette(ctx)
  if (background === 'Light') return palette === modernScreen ? lightGraphBackground :
    palette === modernLightScreen ? '#FFFFFF' : '#DBE3C9'
  if (background === 'Dark') return palette === classicScreen ? '#B9C3A7' : '#0C0E12'
  return palette.background
}

export function useScreenTheme(ctx: CanvasRenderingContext2D, theme: Modes['screenTheme']): void {
  themes.set(ctx, palettes[theme])
}

export function setScreenFont(ctx: CanvasRenderingContext2D, size: number, weight = 400): void {
  ctx.font = `${weight} ${size}px ${screenPalette(ctx).family}`
}

export function drawSelection(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
  const { selected, accent } = screenPalette(ctx)
  ctx.fillStyle = selected
  ctx.fillRect(x, y, width, height)
  ctx.fillStyle = accent
  ctx.fillRect(x, y, 3, height)
}

export function drawScreenTabs(ctx: CanvasRenderingContext2D, labels: readonly string[], selected: number): void {
  const { result, muted, accent } = screenPalette(ctx)
  setScreenFont(ctx, 12, 600)
  const widths = labels.map(label => ctx.measureText(label).width)
  const gap = Math.min(17, (290 - widths.reduce((sum, width) => sum + width, 0)) / Math.max(1, labels.length - 1))
  let x = 15
  for (const [index, label] of labels.entries()) {
    ctx.fillStyle = index === selected ? result : muted
    ctx.fillText(label, x, 21)
    if (index === selected) {
      ctx.fillStyle = accent
      ctx.fillRect(x, 26, widths[index], 2)
    }
    x += widths[index] + gap
  }
}

export function drawCaretBar(ctx: CanvasRenderingContext2D, x: number, baseline: number, size: number): void {
  ctx.fillStyle = screenPalette(ctx).accent
  ctx.fillRect(Math.round(x), Math.round(baseline - size * .8), 2, Math.ceil(size))
}
