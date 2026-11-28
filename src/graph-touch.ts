import { D } from './numbers'
import type { WindowValues } from './graph-state'

export interface Position { x:number; y:number }
export interface PlotFrame { left:number; top:number; width:number; height:number }

export function gestureWindow(window:WindowValues,from:Position,to:Position,scale:number):WindowValues|undefined {
  if (![from.x,from.y,to.x,to.y,scale].every(Number.isFinite)||scale<=0) return
  const factor=Math.max(.01,Math.min(100,scale))
  const minX=new D(window.Xmin),maxY=new D(window.Ymax)
  const width=new D(window.Xmax).minus(minX),height=maxY.minus(window.Ymin)
  const dx=width.div(factor),dy=height.div(factor)
  const left=minX.plus(width.times(from.x)).minus(dx.times(to.x))
  const top=maxY.minus(height.times(from.y)).plus(dy.times(to.y))
  const right=left.plus(dx),bottom=top.minus(dy)
  if (![left,right,top,bottom].every(value=>value.isFinite())||left.gte(right)||bottom.gte(top)) return
  return {...window,Xmin:left.toString(),Xmax:right.toString(),Ymin:bottom.toString(),Ymax:top.toString()}
}

export function closestOnSegment(target:Position,start:Position,end:Position) {
  const dx=end.x-start.x,dy=end.y-start.y
  const square=dx*dx+dy*dy
  const t=square?Math.max(0,Math.min(1,((target.x-start.x)*dx+(target.y-start.y)*dy)/square)):0
  const point={x:start.x+t*dx,y:start.y+t*dy}
  return {t,point,distance:Math.hypot(point.x-target.x,point.y-target.y)}
}

interface GraphTouchActions {
  frame():PlotFrame
  window():WindowValues|undefined
  move(base:WindowValues,from:Position,to:Position,scale:number,remember:boolean):boolean
  trace(position:Position):void
  previous():void
}

const TAP_DISTANCE=9
const DOUBLE_TAP_DELAY=260
const distance=(a:Position,b:Position)=>Math.hypot(a.x-b.x,a.y-b.y)
const center=(a:Position,b:Position):Position=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})

export function bindGraphTouch(canvas:HTMLCanvasElement,actions:GraphTouchActions):void {
  const pointers=new Map<number,Position>()
  let first:{position:Position;time:number;tap:boolean}|undefined
  let gesture:{base:WindowValues;position:Position;spread:number;started:boolean}|undefined
  let pendingTap:{position:Position;timer:number}|undefined
  let redraw:number|undefined
  const active=()=>canvas.hasAttribute('data-plot-touch')
  const position=(event:PointerEvent):Position=>({x:event.clientX,y:event.clientY})
  const logical=(p:Position):Position=>{
    const box=canvas.getBoundingClientRect()
    const x=canvas.clientLeft,y=canvas.clientTop
    return {x:(p.x-box.left-x)*320/(box.width-x*2),y:(p.y-box.top-y)*240/(box.height-y*2)}
  }
  const relative=(p:Position):Position=>{
    const point=logical(p),frame=actions.frame()
    return {x:(point.x-frame.left)/frame.width,y:(point.y-frame.top)/frame.height}
  }
  const cancelTap=()=>{
    if (pendingTap) window.clearTimeout(pendingTap.timer)
    pendingTap=undefined
  }
  const reset=()=>{
    if (redraw!==undefined) window.cancelAnimationFrame(redraw)
    redraw=undefined
    gesture=undefined
    first=undefined
    pointers.clear()
    cancelTap()
  }
  const move=()=>{
    redraw=undefined
    if (!active()||!gesture||pointers.size!==2) return
    const [a,b]=pointers.values(),spread=distance(a,b)
    if (!spread||!gesture.spread) return
    if (actions.move(gesture.base,relative(gesture.position),relative(center(a,b)),
      spread/gesture.spread,!gesture.started)) gesture.started=true
  }
  const tap=(point:Position)=>{
    if (pendingTap&&distance(pendingTap.position,point)<TAP_DISTANCE*2) {
      cancelTap()
      actions.previous()
      return
    }
    if (pendingTap) actions.trace(logical(pendingTap.position))
    cancelTap()
    pendingTap={position:point,timer:window.setTimeout(()=>{
      pendingTap=undefined
      if (active()) actions.trace(logical(point))
    },DOUBLE_TAP_DELAY)}
  }
  canvas.addEventListener('pointerdown',event=>{
    if (!active()||event.button!==0||pointers.size>=2) return
    const point=position(event),p=relative(point)
    if (p.x<0||p.x>1||p.y<0||p.y>1) return
    canvas.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId,point)
    if (pointers.size===1) first={position:point,time:performance.now(),tap:true}
    else {
      first=undefined
      cancelTap()
      const base=actions.window(),[a,b]=pointers.values()
      if (base) gesture={base,position:center(a,b),spread:distance(a,b),started:false}
    }
  })
  canvas.addEventListener('pointermove',event=>{
    if (!pointers.has(event.pointerId)) return
    if (!active()) {reset();return}
    const point=position(event)
    pointers.set(event.pointerId,point)
    if (first&&distance(first.position,point)>TAP_DISTANCE) first.tap=false
    if (gesture&&redraw===undefined) redraw=window.requestAnimationFrame(move)
  })
  for (const type of ['pointerup','pointercancel','lostpointercapture'] as const) {
    canvas.addEventListener(type,event=>{
      if (!pointers.has(event.pointerId)) return
      if (redraw!==undefined) {
        window.cancelAnimationFrame(redraw)
        redraw=undefined
        if (type==='pointerup') move()
      }
      pointers.delete(event.pointerId)
      if (active()&&first?.tap&&type==='pointerup'&&performance.now()-first.time<500) tap(position(event))
      gesture=undefined
      first=undefined
    })
  }
  // Prevent the browser's touch double-click zoom from replacing the graph gesture.
  canvas.addEventListener('dblclick',event=>{if (active()) event.preventDefault()})
  for (const type of ['resize','blur','pagehide'] as const) window.addEventListener(type,reset)
}
