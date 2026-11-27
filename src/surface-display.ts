import { CalcError } from './errors'
import { formatAnswer } from './format'
import { curveName, graphColors, type GraphState, type SurfaceTrace } from './graph-state'
import type { MathMemory } from './math'
import type { Modes } from './modes'
import type { StatsState } from './stats-state'
import { projection, SurfaceMath, type SurfaceMesh, type Vertex } from './surface-math'

export function traceLabels(trace:SurfaceTrace,modes:Modes):[string,string,string] {
  return [formatAnswer(trace.x,modes),formatAnswer(trace.y,modes),trace.z===null?'undefined':formatAnswer(trace.z,modes)]
}

export class SurfaceDisplay {
  private cache?:{keys:unknown[];math:SurfaceMath;meshes:SurfaceMesh[]}

  constructor(private readonly ctx:CanvasRenderingContext2D) {}

  private scene(graph:GraphState,modes:Modes,memory:MathMemory,matrices:MathMemory['matrices'],stats:StatsState) {
    const keys=[graph.equations,graph.windows,graph.table,graph.zoomMemory,graph.factors,graph.sequenceOffset,
      modes.angle,modes.complex,modes.entry,memory,matrices,stats]
    if (this.cache&&keys.every((key,i)=>key===this.cache?.keys[i])) return this.cache
    const math=new SurfaceMath(graph,modes,{...memory,lists:stats.lists,matrices},stats)
    const meshes=math.curves().map(curve=>math.mesh(curve,graphColors[graph.equations['3D'][curve].color]))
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
    ctx.font='bold 12px monospace'
    ctx.fillStyle='#9ce6c7'
    ctx.fillText(surface.trace?'3D TRACE  '+curveName('3D',surface.trace.curve):'3D GRAPH',15,21)
    ctx.textAlign='right'
    ctx.fillText(surface.wireframe?'Wireframe':'Shaded',305,21)
    ctx.textAlign='left'
    ctx.fillStyle='#305052'
    ctx.fillRect(15,31,290,1)
    try {
      const {math,meshes}=this.scene(graph,modes,memory,matrices,stats)
      if (!meshes.length) {
        ctx.font='13px monospace'
        ctx.fillStyle='#a4c4b7'
        ctx.fillText('Enter z1(x,y) in Y=',15,58)
        return
      }
      const project=projection(surface)
      ctx.save()
      ctx.beginPath();ctx.rect(12,34,296,180);ctx.clip()
      ctx.strokeStyle='#456365';ctx.lineWidth=.8
      ctx.beginPath()
      this.path(([[ -1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1]] as Vertex[]).map(project),true)
      this.path([project([-1,-1,-1]),project([-1,-1,1])])
      ctx.stroke()
      if (surface.wireframe) {
        for (const mesh of meshes) {
          ctx.beginPath()
          for (const edge of mesh.edges) this.path(edge.map(project))
          ctx.strokeStyle=graphColors[graph.equations['3D'][mesh.curve].color]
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
          ctx.strokeStyle='#fff7bd';ctx.lineWidth=1.5
          ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);ctx.stroke()
        }
      }
      ctx.restore()
      ctx.font='11px monospace'
      ctx.fillStyle='#e7f5eb'
      const footer=surface.trace?traceLabels(surface.trace,modes).map((value,i)=>'xyz'[i]+'='+value).join('  '):
        'Drag or arrows to rotate · +/− zoom'
      ctx.fillText(footer,15,232,290)
    } catch (error) {
      if (!(error instanceof CalcError)) throw error
      ctx.font='13px monospace';ctx.fillStyle='#e7f5eb';ctx.fillText('ERR:'+error.code,15,58)
    }
  }
}
