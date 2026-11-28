import { CalcError } from './errors'
import { formatAnswer } from './format'
import { curveName, type GraphState, type SurfaceTrace } from './graph-state'
import type { MathMemory } from './math'
import type { Modes } from './modes'
import type { StatsState } from './stats-state'
import { screenPalette, setScreenFont } from './screen-theme'
import { projection, SurfaceMath, type SurfaceMesh, type Vertex } from './surface-math'

export function traceLabels(trace:SurfaceTrace,modes:Modes):[string,string,string] {
  return [formatAnswer(trace.x,modes),formatAnswer(trace.y,modes),trace.z===null?'undefined':formatAnswer(trace.z,modes)]
}

export class SurfaceDisplay {
  private cache?:{keys:unknown[];math:SurfaceMath;meshes:SurfaceMesh[]}

  constructor(private readonly ctx:CanvasRenderingContext2D) {}

  private scene(graph:GraphState,modes:Modes,memory:MathMemory,matrices:MathMemory['matrices'],stats:StatsState) {
    const keys=[graph.equations,graph.windows,graph.table,graph.zoomMemory,graph.factors,graph.sequenceOffset,
      modes.angle,modes.complex,modes.entry,modes.screenTheme,memory,matrices,stats]
    if (this.cache&&keys.every((key,i)=>key===this.cache?.keys[i])) return this.cache
    const math=new SurfaceMath(graph,modes,{...memory,lists:stats.lists,matrices},stats)
    const meshes=math.curves().map(curve=>math.mesh(curve,screenPalette(this.ctx).curves[graph.equations['3D'][curve].color]))
    return this.cache={keys,math,meshes}
  }

  private path(points:readonly Vertex[],closed=false):void {
    const ctx=this.ctx
    ctx.moveTo(points[0][0],points[0][1])
    for (let i=1;i<points.length;i++) ctx.lineTo(points[i][0],points[i][1])
    if (closed) ctx.closePath()
  }

  paint(graph:GraphState,modes:Modes,memory:MathMemory,matrices:MathMemory['matrices'],stats:StatsState):void {
    const {surface}=graph,ctx=this.ctx
    const palette=screenPalette(ctx)
    setScreenFont(ctx,12,600)
    ctx.fillStyle=palette.result
    ctx.fillText(surface.trace?'3D TRACE  '+curveName('3D',surface.trace.curve):'3D GRAPH',15,21)
    ctx.textAlign='right'
    ctx.fillText(surface.wireframe?'Wireframe':'Shaded',305,21)
    ctx.textAlign='left'
    ctx.fillStyle=palette.rule
    ctx.fillRect(15,31,290,1)
    try {
      const {math,meshes}=this.scene(graph,modes,memory,matrices,stats)
      if (!meshes.length) {
        setScreenFont(ctx,13)
        ctx.fillStyle=palette.muted
        ctx.fillText('Enter z1(x,y) in Y=',15,58)
        return
      }
      const project=projection(surface)
      ctx.save()
      ctx.beginPath();ctx.rect(12,34,296,180);ctx.clip()
      ctx.strokeStyle=palette.axis;ctx.lineWidth=.8
      ctx.beginPath()
      this.path(([[ -1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1]] as Vertex[]).map(project),true)
      this.path([project([-1,-1,-1]),project([-1,-1,1])])
      ctx.stroke()
      if (surface.wireframe) {
        for (const mesh of meshes) {
          ctx.beginPath()
          for (const edge of mesh.edges) this.path(edge.map(project))
          ctx.strokeStyle=palette.curves[graph.equations['3D'][mesh.curve].color]
          ctx.stroke()
        }
      } else {
        const faces=meshes.flatMap(mesh=>mesh.faces.map(face=>{
          const points=face.vertices.map(project)
          return {points,color:face.color,depth:points.reduce((sum,point)=>sum+point[2],0)/points.length}
        })).sort((a,b)=>a.depth-b.depth)
        ctx.lineWidth=.45
        for (const face of faces) {
          ctx.fillStyle=face.color;ctx.strokeStyle=face.color
          ctx.beginPath();this.path(face.points,true);ctx.fill();ctx.stroke()
        }
      }
      if (surface.trace) {
        const point=math.traceVertex(surface.trace)
        if (point) {
          const [x,y]=project(point)
          ctx.strokeStyle=palette.marker;ctx.lineWidth=1.5
          ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);ctx.stroke()
        }
      }
      ctx.restore()
      setScreenFont(ctx,11)
      ctx.fillStyle=palette.text
      const footer=surface.trace?traceLabels(surface.trace,modes).map((value,i)=>'xyz'[i]+'='+value).join('  '):
        'Drag or arrows to rotate · +/− zoom'
      ctx.fillText(footer,15,232,290)
    } catch (error) {
      if (!(error instanceof CalcError)) throw error
      setScreenFont(ctx,13);ctx.fillStyle=palette.error;ctx.fillText('ERR:'+error.code,15,58)
    }
  }
}
