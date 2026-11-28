import type { Calculator, Modifier } from './calculator'
import { engineeringFieldLimit, engineeringFields, engineeringTools, type EngineeringAttempt, type EngineeringTool } from './engineering-state'
import { paintEngineeringResult } from './engineering-results'
import { keys } from './keys'
import type { Modes } from './modes'

const normal:Readonly<Record<string,string>>={
  decimal:'.',negate:'-',add:'+',subtract:'-',multiply:'*',divide:'/',power:'^',square:'²',
  open:'(',close:')',comma:',',sin:'sin(',cos:'cos(',tan:'tan(',log:'log(',ln:'ln(',variable:'x',
}
const second:Readonly<Record<string,string>>={comma:'E',square:'sqrt(',power:'π',divide:'e',decimal:'i',
  sin:'asin(',cos:'acos(',tan:'atan(',ln:'exp(',log:'10^('}

export function bindEngineeringPanel(panel:HTMLElement,launch:HTMLButtonElement,calculator:Calculator) {
  const controller=calculator.engineering
  const title=panel.querySelector('h2')!,back=panel.querySelector<HTMLButtonElement>('.engineering-back')!
  const form=panel.querySelector('form')!,fields=panel.querySelector('fieldset')!
  const run=panel.querySelector<HTMLButtonElement>('.engineering-run')!,cancel=panel.querySelector<HTMLButtonElement>('.engineering-cancel')!
  const status=panel.querySelector('.engineering-status')!,result=panel.querySelector<HTMLElement>('.engineering-result')!
  const help=panel.querySelector('details')!,notes=panel.querySelector<HTMLElement>('.engineering-notes')!
  const controls=new Map<string,HTMLInputElement|HTMLSelectElement>()
  let active:HTMLInputElement|HTMLSelectElement|undefined
  let visible:EngineeringTool|undefined,shape=''
  let lastAttempt:EngineeringAttempt|undefined,lastModes:Modes|undefined

  function paint():void {
    const {screen,engineering,modes}=calculator.store.state
    launch.hidden=screen.kind!=='menu'||screen.fromProgram===true||screen.tab!==0||
      (screen.group!=='finance'&&screen.group!=='cas')
    panel.hidden=screen.kind!=='engineering'
    if (screen.kind!=='engineering') {visible=undefined;return}
    panel.dataset.theme=modes.screenTheme
    const {tool}=screen,draft=engineering.drafts[tool],layout=engineeringFields(tool,draft)
    const nextShape=layout.map(([name])=>name).join(',')
    if (tool!==visible||shape!==nextShape) {
      const changedTool=tool!==visible
      const focused=document.activeElement
      const restore=!changedTool&&focused instanceof HTMLSelectElement&&fields.contains(focused)?focused.name:''
      controls.clear()
      fields.replaceChildren(...layout.map(([name,spec])=>{
        const field=document.createElement('div')
        field.className='engineering-field'
        field.classList.toggle('wide',!!spec.wide)
        const label=document.createElement('label')
        label.textContent=spec.label
        let control:HTMLInputElement|HTMLSelectElement
        if (spec.options) {
          control=document.createElement('select')
          control.append(...spec.options.map(option=>new Option(option.label,option.value)))
        } else {
          control=document.createElement('input')
          control.type='text'
          control.maxLength=engineeringFieldLimit
          control.autocomplete='off'
          control.spellcheck=false
          control.setAttribute('autocapitalize','off')
          control.setAttribute('enterkeyhint','go')
        }
        control.id='engineering-field-'+name
        label.htmlFor=control.id
        control.name=name
        control.value=draft[name]
        control.addEventListener('focus',()=>{active=control})
        control.addEventListener('input',()=>controller.edit(name,control.value))
        controls.set(name,control)
        field.append(label,control)
        return field
      }))
      active=undefined
      if (restore) controls.get(restore)?.focus({preventScroll:true})
      if (changedTool) {
        panel.querySelector('.engineering-body')?.scrollTo(0,0)
        title.textContent=engineeringTools[tool]
        notes.textContent=tool==='ohm'?'Enter two values and leave two blank.':''
        notes.hidden=tool!=='ohm'
        help.hidden=tool!=='transform'
        help.open=false
        lastAttempt=undefined
        result.replaceChildren()
      }
      visible=tool
      shape=nextShape
    }
    for (const [name,control] of controls) if (control.value!==draft[name]) control.value=draft[name]
    const busy=controller.busy
    run.disabled=busy
    back.disabled=busy
    fields.disabled=busy
    cancel.hidden=!busy
    status.textContent=busy?'Calculating…':''
    const attempt=engineering.attempts[tool]
    if (attempt&&(attempt!==lastAttempt||lastModes!==modes)) paintEngineeringResult(result,tool,modes,attempt)
    else if (!attempt&&lastAttempt) result.replaceChildren()
    lastAttempt=attempt
    lastModes=modes
  }

  function key(id:string,modifier:Modifier):boolean {
    if (!visible||controller.busy) return false
    const textField=active instanceof HTMLInputElement&&fields.contains(active)?active:
      [...controls.values()].find((item):item is HTMLInputElement=>item instanceof HTMLInputElement)
    if (!textField) return false
    const focused=textField===document.activeElement||textField===active
    const from=focused?textField.selectionStart??textField.value.length:textField.value.length
    const to=focused?textField.selectionEnd??from:from
    if (modifier==='normal'&&(id==='left'||id==='right')) {
      const next=Math.max(0,Math.min(textField.value.length,from+(id==='left'?-1:1)))
      textField.setSelectionRange(next,next)
      active=textField
      return true
    }
    const alpha=keys.get(id)?.alpha
    const token=modifier==='second'?second[id]:modifier==='alpha'||modifier==='lock'?
      alpha==='space'?' ':alpha?.length===1?alpha:undefined:/^\d$/u.test(id)?id:normal[id]
    if (modifier==='normal'&&id==='delete') textField.setRangeText('',from,Math.min(textField.value.length,Math.max(to,from+1)),'end')
    else if (token&&textField.value.length+token.length-(to-from)<=engineeringFieldLimit) textField.setRangeText(token,from,to,'end')
    else return false
    active=textField
    controller.edit(textField.name,textField.value)
    return true
  }

  launch.addEventListener('click',()=>calculator.openEngineeringMenu())
  back.addEventListener('click',()=>controller.back())
  cancel.addEventListener('click',()=>controller.cancel())
  form.addEventListener('submit',event=>{event.preventDefault();controller.submit()})
  calculator.store.subscribe(paint)
  paint()
  return {paint,key}
}
