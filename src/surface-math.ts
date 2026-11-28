import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { EquationError, GraphMath } from './graph-math'
import { activeWindow, enabledCurves, maxSurfaceGrid, type GraphState, type SurfaceTrace, type SurfaceView, type WindowValues } from './graph-state'
import { prepareSurfaceExpression, type MathMemory } from './math'
import type { Modes } from './modes'
import { asReal, D } from './numbers'
import type { StatsState } from './stats-state'

export type Vertex = readonly [x:number,y:number,z:number]
export type Edge = readonly [Vertex,Vertex]
export interface SurfaceFace {vertices:readonly Vertex[]; color:string}
export interface SurfaceMesh {curve:number; points:readonly (Vertex|undefined)[]; edges:Edge[]; faces:SurfaceFace[]}

export function validateSurfaceWindow(window:WindowValues):void {
  for (const axis of ['X','Y','Z']) {
    const span=new D(window[axis+'max']).minus(window[axis+'min'])
    if (!span.isFinite()||span.lte(0)) throw new CalcError('WINDOW RANGE',0)
  }
  const grid=new D(window.Grid)
  if (!grid.isInteger()||grid.lt(1)||grid.gt(maxSurfaceGrid)) throw new CalcError('WINDOW RANGE',0)
}

export function moveCamera(view:SurfaceView,yaw:number,pitch:number,scale=1):SurfaceView {
  return {...view,yaw:((view.yaw+yaw)%360+360)%360,pitch:Math.max(-89,Math.min(89,view.pitch+pitch)),
    zoom:Math.max(.25,Math.min(8,view.zoom*scale))}
}

export function projection(view:SurfaceView): (vertex:Vertex)=>Vertex {
  const yaw=view.yaw*Math.PI/180,pitch=view.pitch*Math.PI/180
  const cos=Math.cos(yaw),sin=Math.sin(yaw),tilt=Math.sin(pitch),lift=Math.cos(pitch)
  const scale=65*view.zoom
  return ([x,y,z])=>{
    const horizontal=x*cos-y*sin,depth=x*sin+y*cos
    return [160+horizontal*scale,121-(z*lift-depth*tilt)*scale,depth*lift+z*tilt]
  }
}

const inside=(z:number)=>z>=-1&&z<=1

function crossPlane(from:Vertex,to:Vertex,z:number):Vertex {
  const between=(z-from[2])/(to[2]-from[2])
  return [from[0]+(to[0]-from[0])*between,from[1]+(to[1]-from[1])*between,z]
}

function crop(vertices:readonly Vertex[],z:number,sign:number):Vertex[] {
  const clipped:Vertex[]=[]
  let last=vertices[vertices.length-1]
  for (const vertex of vertices) {
    const before=(last[2]-z)*sign,after=(vertex[2]-z)*sign
    // A sample on the plane is already the intersection. Keep it only once.
    if ((before<0&&after>0)||(before>0&&after<0)) clipped.push(crossPlane(last,vertex,z))
    if (after>=0) clipped.push(vertex)
    last=vertex
  }
  return clipped
}

function face(vertices:readonly [Vertex,Vertex,Vertex], rgb:readonly number[]):SurfaceFace|undefined {
  const [a,b,c]=vertices
  const clipped=vertices.every(vertex=>inside(vertex[2]))?vertices:crop(crop(vertices,-1,1),1,-1)
  if (clipped.length<3) return
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
  const ex=c[0]-a[0],ey=c[1]-a[1],ez=c[2]-a[2]
  const nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex
  const light=(.32*nx-.42*ny+.85*nz)/Math.hypot(nx,ny,nz)
  const intensity=.5+.5*Math.max(0,light)
  return {vertices:clipped,color:`rgb(${rgb.map(channel=>Math.round(channel*intensity)).join(',')})`}
}

function addEdge(edges:Edge[],a:Vertex|undefined,b:Vertex|undefined):void {
  if (!a||!b||(a[2]<-1&&b[2]<-1)||(a[2]>1&&b[2]>1)) return
  const endpoint=(from:Vertex,to:Vertex)=>inside(from[2])?from:crossPlane(from,to,from[2]<0?-1:1)
  const start=endpoint(a,b),end=endpoint(b,a)
  if (start[0]!==end[0]||start[1]!==end[1]) edges.push([start,end])
}

export class SurfaceMath {
  readonly window:WindowValues
  readonly grid:number
  private readonly evaluate: Map<number,(x:Decimal,y:Decimal)=>Decimal> = new Map()
  private readonly engine:GraphMath
  private readonly minimum:Decimal[]
  private readonly span:Decimal[]

  constructor(private readonly graph:GraphState,private readonly modes:Modes,private readonly memory:MathMemory,stats?:StatsState) {
    this.window=activeWindow(graph,modes)
    validateSurfaceWindow(this.window)
    this.grid=Number(this.window.Grid)
    this.minimum=['X','Y','Z'].map(axis=>new D(this.window[axis+'min']))
    this.span=['X','Y','Z'].map((axis,i)=>new D(this.window[axis+'max']).minus(this.minimum[i]))
    this.engine=new GraphMath(graph,modes,memory,stats)
  }

  curves():number[] {return enabledCurves(this.graph,'3D')}

  point(curve:number,x:Decimal,y:Decimal):Decimal|null {
    try {
      let evaluator=this.evaluate.get(curve)
      if (!evaluator) {
        const fn=prepareSurfaceExpression(this.graph.equations['3D'][curve].tokens,this.memory,this.modes,this.engine.reference)
        evaluator=(x,y)=>asReal(fn(x,y),0)
        this.evaluate.set(curve,evaluator)
      }
      return evaluator(x,y)
    } catch (error) {
      if (error instanceof CalcError && ['SYNTAX','ARGUMENT','MEMORY'].includes(error.code)) throw new EquationError(error,'3D',curve)
      if (error instanceof CalcError||error instanceof RangeError) return null
      throw error
    }
  }

  private coordinate(axis:number,index:number):Decimal {
    return index===0?this.minimum[axis]:this.minimum[axis].plus(this.span[axis].times(index).div(this.grid))
  }

  trace(curve:number,ix:number,iy:number):SurfaceTrace {
    const x=this.coordinate(0,ix),y=this.coordinate(1,iy)
    return {curve,ix,iy,x:x.toString(),y:y.toString(),z:this.point(curve,x,y)?.toString()??null}
  }

  traceVertex(trace:SurfaceTrace):Vertex|undefined {
    if (trace.z===null) return
    const z=this.normalizeHeight(new D(trace.z))
    if (inside(z)) return [2*trace.ix/this.grid-1,2*trace.iy/this.grid-1,z]
  }

  private normalizeHeight(value:Decimal):number {
    if (value.eq(this.minimum[2])) return -1
    if (value.eq(this.window.Zmax)) return 1
    return 2*value.minus(this.minimum[2]).div(this.span[2]).toNumber()-1
  }

  private sampleGrid<T>(curve:number,sample:(z:Decimal|null,x:number,y:number)=>T):T[] {
    const size=this.grid+1
    const xs=Array.from({length:size},(_,i)=>this.coordinate(0,i)),ys=Array.from({length:size},(_,i)=>this.coordinate(1,i))
    return ys.flatMap((y,iy)=>xs.map((x,ix)=>sample(this.point(curve,x,y),ix,iy)))
  }

  fitWindow():WindowValues {
    let minimum:Decimal|undefined,maximum:Decimal|undefined
    for (const curve of this.curves()) {
      this.sampleGrid(curve,z=>{
        if (z!==null) {
          if (minimum===undefined||z.lt(minimum)) minimum=z
          if (maximum===undefined||z.gt(maximum)) maximum=z
        }
      })
    }
    if (minimum===undefined||maximum===undefined) throw new CalcError('UNDEFINED',0)
    const pad=minimum.eq(maximum)?D.max(1,minimum.abs().times('.1')):new D(0)
    return {...this.window,Zmin:minimum.minus(pad).toString(),Zmax:maximum.plus(pad).toString()}
  }

  mesh(curve:number,color:string):SurfaceMesh {
    const size=this.grid+1
    const points=this.sampleGrid<Vertex|undefined>(curve,(z,x,y)=>
      z===null?undefined:[2*x/this.grid-1,2*y/this.grid-1,this.normalizeHeight(z)])
    const rgb=[1,3,5].map(i=>Number.parseInt(color.slice(i,i+2),16)),edges:Edge[]=[],faces:SurfaceFace[]=[]
    const append=(a:Vertex|undefined,b:Vertex|undefined,c:Vertex|undefined)=>{
      if (a&&b&&c) {
        const polygon=face([a,b,c],rgb)
        if (polygon) faces.push(polygon)
      }
    }
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const i=y*size+x,a=points[i]
      const b=x<this.grid?points[i+1]:undefined,c=y<this.grid?points[i+size]:undefined
      addEdge(edges,a,b)
      addEdge(edges,a,c)
      if (x<this.grid&&y<this.grid) {
        const d=points[i+size+1]
        append(a,b,d)
        append(a,d,c)
      }
    }
    return {curve,points,edges,faces}
  }
}
