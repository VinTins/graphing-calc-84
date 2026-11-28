import type Decimal from 'decimal.js'
import type { WindowValues } from './graph-state'
import type { Position } from './graph-touch'
import { D } from './numbers'
import { END, isTemplate } from './templates'

const comparison=['=','>','≥','<','≤'] as const
export type RelationOperator=typeof comparison[number]
export interface Relation { operator:RelationOperator; left:readonly string[]; right:readonly string[] }
export type RelationValue=(x:Decimal,y:Decimal)=>Decimal|undefined
export interface RelationMesh { boundary:Position[][]; shading:Position[][] }
type Segment=[Position,Position]
type Sample=Position&{value:number}

export function graphRelation(tokens:readonly string[]):Relation|undefined {
  if (!tokens.includes('Y')) return
  let depth=0
  for (const [index,token] of tokens.entries()) {
    if (!depth&&(comparison as readonly string[]).includes(token)) {
      return {operator:token as RelationOperator,left:tokens.slice(0,index),right:tokens.slice(index+1)}
    }
    if (isTemplate(token)||token.endsWith('(')||token==='{'||token==='[') depth++
    else if (token===END||token===')'||token==='}'||token===']') depth--
  }
}

export const strictBoundary=(operator:RelationOperator):boolean=>operator==='>'||operator==='<'
export function relationContains(operator:RelationOperator,difference:Decimal):boolean {
  if (operator==='=') return difference.isZero()
  const side=operator==='>'||operator==='≥'?difference:difference.neg()
  return strictBoundary(operator)?side.gt(0):side.gte(0)
}

function cross(a:Sample,b:Sample):Position {
  const t=a.value/(a.value-b.value)
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}
}

function triangle(vertices:readonly Sample[],operator:RelationOperator,segments:Segment[],shading:Position[][]):void {
  const sign=operator==='<'||operator==='≤'?-1:1
  const boundary:Position[]=[],fill:Position[]=[]
  for (const [i,a] of vertices.entries()) {
    const b=vertices[(i+1)%3]
    if (a.value===0) boundary.push(a)
    if (a.value*sign>=0) fill.push(a)
    if ((a.value<0&&b.value>0)||(a.value>0&&b.value<0)) {
      const point=cross(a,b)
      boundary.push(point)
      fill.push(point)
    }
  }
  if (boundary.length===2) segments.push([boundary[0],boundary[1]])
  if (operator!=='='&&fill.length>=3&&
      (!strictBoundary(operator)||vertices.some(point=>point.value*sign>0))) shading.push(fill)
}

function connect(segments:readonly Segment[]):Position[][] {
  const key=(point:Position)=>Math.round(point.x*1e8)+':'+Math.round(point.y*1e8)
  const links=new Map<string,number[]>(),visited=new Set<number>(),unique=new Set<string>()
  for (const [index,[a,b]] of segments.entries()) {
    const keys=[key(a),key(b)].sort()
    const edge=keys.join('/')
    if (keys[0]===keys[1]||unique.has(edge)) {visited.add(index);continue}
    unique.add(edge)
    for (const id of keys) {
      const group=links.get(id)
      if (group) group.push(index)
      else links.set(id,[index])
    }
  }
  const extend=(start:Position):Position[]=>{
    const points=[start]
    let id=key(start)
    for (;;) {
      const next=links.get(id)?.find(index=>!visited.has(index))
      if (next===undefined) return points
      visited.add(next)
      const [a,b]=segments[next],point=key(a)===id?b:a
      points.push(point)
      id=key(point)
    }
  }
  const paths:Position[][]=[]
  for (const [index,[a,b]] of segments.entries()) {
    if (visited.has(index)) continue
    visited.add(index)
    paths.push([...extend(a).reverse(),...extend(b)])
  }
  return paths
}

export class RelationGrid {
  private readonly values:(Sample|undefined)[][]=[]
  private readonly xs:Decimal[]
  private readonly top:Decimal
  private readonly height:Decimal

  constructor(window:WindowValues,private readonly relation:RelationValue,readonly operator:RelationOperator,
    readonly columns=40,readonly rows=30) {
    const start=new D(window.Xmin),span=new D(window.Xmax).minus(start)
    this.xs=Array.from({length:columns+1},(_,i)=>start.plus(span.times(i).div(columns)))
    this.top=new D(window.Ymax)
    this.height=this.top.minus(window.Ymin)
  }

  sampleRow(row:number):void {
    const y=this.top.minus(this.height.times(row).div(this.rows))
    this.values[row]=this.xs.map((x,column)=>{
      const value=this.relation(x,y)?.toNumber()
      if (value!==undefined&&Number.isFinite(value)) return {x:column/this.columns,y:row/this.rows,value}
    })
  }

  sample():RelationMesh {
    for (let row=0;row<=this.rows;row++) this.sampleRow(row)
    return this.mesh()
  }

  mesh():RelationMesh {
    const shading:Position[][]=[],segments:Segment[]=[]
    for (let row=0;row<this.rows;row++) {
      const top=this.values[row],bottom=this.values[row+1]
      if (!top||!bottom) continue
      for (let column=0;column<this.columns;column++) {
        const a=top[column],b=top[column+1],c=bottom[column],d=bottom[column+1]
        if (a&&b&&d) triangle([a,b,d],this.operator,segments,shading)
        if (a&&d&&c) triangle([a,d,c],this.operator,segments,shading)
      }
    }
    return {boundary:connect(segments),shading}
  }
}
