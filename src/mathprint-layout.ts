import { END, FIELD, isTemplate, type Template } from './templates'
import { glyph } from './tokens'
import { setScreenFont } from './screen-theme'

export interface Caret { x: number; y: number; size: number }
export interface Box {
  width: number
  above: number
  below: number
  caret?: Caret
  draw(ctx: CanvasRenderingContext2D, x: number, baseline: number): void
}
type Measure = (text: string, size: number, weight?: number) => number
interface Placed { box: Box; x: number; y: number }

export function textBox(text: string, size: number, measure: Measure, active = false, weight = 400): Box {
  return {
    width: measure(text, size, weight), above: size * .8, below: size * .24,
    ...(active ? { caret: { x: 0, y: 0, size } } : {}),
    draw(ctx, x, y) {
      setScreenFont(ctx, size, weight)
      ctx.fillText(text, x, y)
    },
  }
}

function place(items: Placed[], width: number, size: number): Box {
  const caret = items.find(item => item.box.caret)
  const point = caret?.box.caret
  return {
    width,
    above: items.reduce((max, item) => Math.max(max, item.box.above - item.y), size * .8),
    below: items.reduce((max, item) => Math.max(max, item.box.below + item.y), size * .24),
    ...(point && caret ? { caret: { x: caret.x + point.x, y: caret.y + point.y, size: point.size } } : {}),
    draw(ctx, x, y) { for (const item of items) item.box.draw(ctx, x + item.x, y + item.y) },
  }
}

function horizontal(items: Box[], size: number): Box {
  let position = 0
  const placed = items.map(box => {
    const start = position
    position += box.width
    return { box, x: start, y: 0 }
  })
  return place(placed, position, size)
}

function decorate(box: Box, rule: (ctx: CanvasRenderingContext2D, x: number, y: number) => void): Box {
  return {
    ...box,
    draw(ctx, x, y) {
      box.draw(ctx, x, y)
      rule(ctx, x, y)
    },
  }
}

function fraction(top: Box, bottom: Box, size: number): Box {
  const width = Math.max(top.width, bottom.width) + 5
  const combined = place([
    { box: top, x: (width - top.width) / 2, y: -top.below - 4 },
    { box: bottom, x: (width - bottom.width) / 2, y: bottom.above + 1 },
  ], width, size)
  return decorate(combined, (ctx, x, y) => ctx.fillRect(x + .5, y - 2, width - 1, 1))
}

function limits(symbol: Box, top: Box, bottom: Box, size: number): Box {
  const width = Math.max(symbol.width, top.width, bottom.width)
  return place([
    { box: symbol, x: (width - symbol.width) / 2, y: 0 },
    { box: top, x: (width - top.width) / 2, y: -symbol.above - top.below + 2 },
    { box: bottom, x: (width - bottom.width) / 2, y: symbol.below + bottom.above + 2 },
  ], width, size)
}

function wrap(items: Box[], size: number, maximum: number): Box[] {
  const rows: Box[] = []
  let group: Box[] = []
  let width = 0
  for (const item of items) {
    if (group.length && width + item.width > maximum) {
      rows.push(horizontal(group, size))
      group = []
      width = 0
    }
    group.push(item)
    width += item.width
  }
  rows.push(horizontal(group, size))
  return rows
}

class Typesetter {
  private index = 0

  constructor(
    private readonly tokens: readonly string[],
    private readonly cursor: number | undefined,
    private readonly measure: Measure,
    private readonly weight: number,
  ) {}

  rows(size: number, maximum: number): Box[] {
    return wrap(this.sequence(size, true), size, maximum)
  }

  private sequence(size: number, root = false): Box[] {
    const items: Box[] = []
    let token = this.tokens[this.index]
    while (token !== undefined && (root || (token !== FIELD && token !== END))) {
      const active = this.index === this.cursor
      this.index++
      if (isTemplate(token)) {
        const box = this.structured(token, size)
        items.push(active ? { ...box, caret: { x: 0, y: 0, size } } : box)
      } else items.push(textBox(glyph(token), size, this.measure, active, this.weight))
      token = this.tokens[this.index]
    }
    if (!items.length && !root) {
      const marker = textBox(' ', size, this.measure, this.index === this.cursor, this.weight)
      items.push(decorate(marker, (ctx, x, y) => {
        ctx.save()
        ctx.globalAlpha = .45
        ctx.strokeStyle = ctx.fillStyle
        ctx.strokeRect(x + 1.5, y - size * .65, marker.width - 3, size * .75)
        ctx.restore()
      }))
    } else if (this.index === this.cursor) {
      const caret = textBox('', size, this.measure, true, this.weight)
      items.push({ ...caret, width: size * .65 })
    }
    return items
  }

  private structured(kind: Template, size: number): Box {
    const tiny = Math.max(8, size * .69)
    const compact = Math.max(9, size * .84)
    const fields: Box[] = []
    do {
      if (fields.length) this.index++
      const script = kind === 'mp:pow' || (kind === 'mp:root' && !fields.length) ||
        (kind === 'mp:log' && fields.length === 1) || kind.startsWith('mp:piece') || ((kind === 'mp:sum' || kind === 'mp:int' || kind === 'mp:deriv') && fields.length > 0)
      const fieldSize = script ? tiny : kind === 'mp:frac' || kind === 'mp:mixed' ? compact : size
      fields.push(horizontal(this.sequence(fieldSize), fieldSize))
    } while (this.tokens[this.index] === FIELD)
    if (this.tokens[this.index] === END) this.index++

    const [first, second, third, fourth] = fields
    const text = (value: string, font = size) => textBox(value, font, this.measure, false, this.weight)
    if (kind === 'mp:pow') {
      return place([{ box: first, x: 0, y: -size * .53 }], first.width + 1, size)
    }
    if (kind === 'mp:frac' && second) return fraction(first, second, size)
    if (kind === 'mp:mixed' && second && third) return horizontal([first, text(' '), fraction(second, third, size)], size)
    if (kind === 'mp:abs') return horizontal([text('|'), first, text('|')], size)
    if (kind === 'mp:sqrt' || (kind === 'mp:root' && second)) {
      const radical = text('√')
      const arg = second ?? first
      const argument = decorate(arg, (ctx, x, y) => ctx.fillRect(x, y - arg.above - 1, arg.width + 1, 1))
      const index = second ? [place([{ box: first, x: 0, y: -size * .55 }], first.width, size)] : []
      return horizontal([...index, radical, argument], size)
    }
    if (kind === 'mp:log' && second) {
      const base = place([{ box: second, x: 0, y: size * .25 }], second.width, size)
      return horizontal([text('log'), base, text('('), first, text(')')], size)
    }
    if (kind === 'mp:sum' && second && third && fourth) {
      const index = horizontal([second, text('=', tiny), third], tiny)
      return horizontal([limits(text('Σ', size * 1.25), fourth, index, size), text(' '), first], size)
    }
    if (kind === 'mp:int' && second && third && fourth) {
      return horizontal([limits(text('∫', size * 1.25), fourth, third, size), first, text(' d'), second], size)
    }
    if (kind.startsWith('mp:piece')) {
      const values = fields.filter((_, index) => index % 2 === 0)
      const maximum = Math.max(...values.map(value => value.width))
      const gap = tiny * .65
      const pieces = values.map((value, index) => horizontal([
        place([{ box: value, x: 0, y: 0 }], maximum, tiny), text('  ', tiny), fields[index * 2 + 1],
      ], tiny))
      const stack: Placed[] = []
      let y = 0
      for (const piece of pieces) {
        y += piece.above
        stack.push({ box: piece, x: gap, y })
        y += piece.below + 3
      }
      const center = (y - 3) / 2 - size * .3
      for (const item of stack) item.y -= center
      const box = place(stack, gap + Math.max(...pieces.map(piece => piece.width)), size)
      return decorate(box, (ctx, x, baseline) => {
        ctx.strokeStyle = ctx.fillStyle
        ctx.beginPath()
        ctx.moveTo(x + gap - 1, baseline - center)
        ctx.quadraticCurveTo(x + 1, baseline - center, x + 2, baseline - center + 5)
        ctx.lineTo(x + 2, baseline + y / 2 - center - 3)
        ctx.lineTo(x, baseline + y / 2 - center)
        ctx.lineTo(x + 2, baseline + y / 2 - center + 3)
        ctx.lineTo(x + 2, baseline + y - center - 8)
        ctx.quadraticCurveTo(x + 1, baseline + y - center - 3, x + gap - 1, baseline + y - center - 3)
        ctx.stroke()
      })
    }
    if (kind === 'mp:deriv' && second && third) {
      const operator = fraction(text('d', tiny), horizontal([text('d', tiny), second], tiny), size)
      return horizontal([operator, text('('), first, text(')|'), third], size)
    }
    return horizontal(fields, size)
  }
}

export function expressionRows(
  tokens: readonly string[], cursor: number | undefined,
  measure: Measure, maximum: number, mathPrint: boolean, size = 17, weight = 400,
): Box[] {
  if (mathPrint) return new Typesetter(tokens, cursor, measure, weight).rows(size, maximum)
  const items = tokens.map((token, index) => textBox(glyph(token), size, measure, cursor === index, weight))
  if (cursor === tokens.length) {
    const end = textBox('', size, measure, true, weight)
    items.push({ ...end, width: size * .65 })
  }
  return wrap(items, size, maximum)
}

export function answerRows(answer: string, measure: Measure, width: number, mathPrint: boolean,
  size = 17, weight = 400): Box[] {
  if(answer.startsWith('[[')&&answer.endsWith(']]')) {
    const rows=answer.slice(2,-2).split('][').map(row=>row.split(' '))
    const gap=8
    size = Math.min(16, size - 3)
    const widths=rows[0].map((_,column)=>Math.max(...rows.map(row=>measure(row[column],size,weight))))
    const available=width-2*measure('[',size,weight)
    let displayed=0,used=0
    while(displayed<widths.length&&used+widths[displayed]+gap<available)used+=widths[displayed++]+gap
    if(displayed<widths.length&&used+measure('…',size,weight)>available&&displayed>1)used-=widths[--displayed]+gap
    const bracket=measure('[',size,weight)
    return rows.map(row=>{
      const items:Placed[]=[{box:textBox('[',size,measure,false,weight),x:0,y:0}]
      let x=bracket
      for(let c=0;c<displayed;c++) {
        const box=textBox(row[c],size,measure,false,weight)
        items.push({box,x:x+widths[c]-box.width,y:0})
        x+=widths[c]+gap
      }
      const end=textBox(displayed<widths.length?'…]':']',size,measure,false,weight)
      items.push({box:end,x,y:0})
      return place(items,x+end.width,size)
    })
  }
  const matched = /^([−-]?)(?:(\d+) )?(\d+)\/(\d+)$/u.exec(answer)
  if (mathPrint && matched) {
    const [, sign, whole, numerator, denominator] = matched
    const tokens = [...(sign ? ['neg'] : []), ...(whole?.split('') ?? []), 'mp:frac',
      ...numerator, FIELD, ...denominator, END]
    return expressionRows(tokens, undefined, measure, width, true, size, weight)
  }
  const polar = /^(.*e)\^\(([^)]+)\)$/u.exec(answer)
  if (mathPrint && polar) {
    return expressionRows([...polar[1], 'mp:pow', ...polar[2], END], undefined, measure, width, true, size, weight)
  }
  return wrap(Array.from(answer, char => textBox(char, size, measure, false, weight)), size, width)
}
