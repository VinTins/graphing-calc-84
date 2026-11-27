interface Position {x:number;y:number}

export function bindSurfaceGestures(canvas:HTMLCanvasElement,move:(yaw:number,pitch:number,scale:number)=>void):void {
  const pointers=new Map<number,Position>()
  let frame:number|undefined,yaw=0,pitch=0,scale=1
  const position=(event:PointerEvent):Position=>({x:event.clientX,y:event.clientY})
  const distance=()=>{
    const [a,b]=pointers.values()
    return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0
  }
  const resetMotion=()=>{yaw=0;pitch=0;scale=1;frame=undefined}
  const reset=()=>{
    for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    pointers.clear()
    if (frame!==undefined) cancelAnimationFrame(frame)
    resetMotion()
  }
  canvas.addEventListener('pointerdown',event=>{
    if (!canvas.hasAttribute('data-surface')||event.button!==0||pointers.size>=2) return
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId,position(event))
  })
  canvas.addEventListener('pointermove',event=>{
    const previous=pointers.get(event.pointerId)
    if (!previous) return
    if (!canvas.hasAttribute('data-surface')) {reset();return}
    const before=distance(),next=position(event)
    pointers.set(event.pointerId,next)
    if (pointers.size===2) {
      const after=distance()
      if (before>0&&after>0) scale*=after/before
    } else {
      const width=canvas.getBoundingClientRect().width
      if (!width) return
      yaw+=(next.x-previous.x)*180/width
      pitch-=(next.y-previous.y)*180/width
    }
    if (frame===undefined) frame=requestAnimationFrame(()=>{move(yaw,pitch,scale);resetMotion()})
  })
  for (const name of ['pointerup','pointercancel','lostpointercapture'] as const)
    canvas.addEventListener(name,event=>pointers.delete(event.pointerId))
  window.addEventListener('resize',reset)
  window.addEventListener('blur',reset)
  window.addEventListener('pagehide',reset)
}
