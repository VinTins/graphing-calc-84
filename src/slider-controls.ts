import type { Calculator } from './calculator'
import { defaultCoefficient, defaultSliderRange, graphCoefficients } from './graph-coefficients'

export function bindGraphSliders(panel:HTMLElement,dialog:HTMLDialogElement,calculator:Calculator):void {
  const select=panel.querySelector('select')!,slider=panel.querySelector('input')!,output=panel.querySelector('output')!
  const form=dialog.querySelector('form')!,title=dialog.querySelector('h2')!,error=dialog.querySelector('[role="alert"]') as HTMLElement
  const field=(name:string)=>form.elements.namedItem(name) as HTMLInputElement
  let available:string[]=[]
  let frame:number|undefined
  let requested:{name:string;value:string}|undefined
  let editing=''
  const viewport=window.visualViewport

  function fitDialog():void {
    const keyboard=dialog.open&&viewport?.scale===1&&viewport.height<document.documentElement.clientHeight-1
    dialog.toggleAttribute('data-keyboard',keyboard)
    if (keyboard) {
      dialog.style.setProperty('--slider-dialog-top',Math.floor(viewport.offsetTop+6)+'px')
      dialog.style.setProperty('--slider-dialog-height',Math.floor(viewport.height-12)+'px')
    }
  }

  function paint():void {
    const {graph,screen,modes,memory}=calculator.store.state
    const names=screen.kind==='graph'&&modes.graph==='FUNC'&&calculator.touchGraphWindow()
      ? graphCoefficients(graph,memory.variables) : []
    panel.hidden=!names.length
    if (!names.length) {
      if (dialog.open) dialog.close()
      return
    }
    if (names.length!==available.length||names.some((name,index)=>name!==available[index])) {
      select.replaceChildren(...names.map(name=>new Option(name,name)))
      available=names
    }
    const name=graph.selectedSlider&&names.includes(graph.selectedSlider)?graph.selectedSlider:names[0]
    select.value=name
    const limits=graph.sliders[name]??defaultSliderRange
    const value=memory.variables[name]??defaultCoefficient
    if (slider.min!==limits.min) slider.min=limits.min
    if (slider.max!==limits.max) slider.max=limits.max
    if (slider.step!==limits.step) slider.step=limits.step
    if (slider.value!==value) slider.value=value
    slider.setAttribute('aria-label',name+' coefficient')
    if (output.value!==value) output.value=value
  }

  select.addEventListener('change',()=>calculator.selectGraphSlider(select.value))
  slider.addEventListener('input',()=>{
    requested={name:select.value,value:slider.value}
    if (frame!==undefined) return
    frame=window.requestAnimationFrame(()=>{
      frame=undefined
      const next=requested
      requested=undefined
      if (next) calculator.setGraphSlider(next.name,next.value)
    })
  })
  panel.querySelector('.slider-limits')!.addEventListener('click',()=>{
    const {graph,memory}=calculator.store.state
    editing=select.value
    const limits=graph.sliders[editing]??defaultSliderRange
    title.textContent=editing+' slider range'
    for (const [key,value] of Object.entries(limits)) field(key).value=value
    field('value').value=memory.variables[editing]??defaultCoefficient
    error.hidden=true
    dialog.showModal()
    fitDialog()
  })
  dialog.querySelector('.slider-cancel')!.addEventListener('click',()=>dialog.close())
  form.addEventListener('submit',event=>{
    event.preventDefault()
    const min=field('min').value.trim(),max=field('max').value.trim(),step=field('step').value.trim()
    if (calculator.setGraphSlider(editing,field('value').value.trim(),{min,max,step})) dialog.close()
    else error.hidden=false
  })
  calculator.store.subscribe(paint)
  viewport?.addEventListener('resize',fitDialog)
  viewport?.addEventListener('scroll',fitDialog)
  paint()
}
