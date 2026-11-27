import { CasClient } from './cas-client'
import { formatWord } from './cas-base'
import { formatUnitAmount, hasQuantity, quantityText } from './cas-units'
import { compileCas } from './cas-input'
import { casPresentation, casReal } from './cas-output'
import { calculatorName, casName, isCasExpression, type CasBinding } from './cas-state'
import { CALCULATION_LIMIT, HISTORY_LIMIT, type CalculatorStore } from './calculator-state'
import { CalcError } from './errors'
import { formatPhasor } from './format'
import { D, decode, encode, isMatrix, isSavedNumber, type Scalar } from './numbers'

const sharedName = (name: string): string => ['e','i'].includes(name) ? 'gc_'+name : name
function toGiac(value: string): string {
  const decoded=decode(value)
  const write=(n:Scalar)=>n.im.isZero()?n.re.toString():'('+n.re+')+('+n.im+')*i'
  if(isMatrix(decoded))return '['+decoded.rows.map(row=>'['+row.join(',')+']').join(',')+']'
  if(Array.isArray(decoded))return '['+decoded.map(write).join(',')+']'
  return write(decoded)
}

export class CasController {
  private phase: 'loading'|'working'|null = null
  private warmed = false
  private generation = 0

  constructor(private readonly store: CalculatorStore, private readonly redraw: () => void,
    private readonly notice: (message:string)=>void, private readonly client = new CasClient()) {}

  get status(): string {
    return this.phase === 'loading' ? 'Loading CAS…' : this.phase === 'working' ? 'Calculating…' : ''
  }

  get busy(): boolean { return this.phase === 'working' }

  warm(): void {
    if (this.warmed || this.phase || this.store.state.modes.cas !== 'ON') return
    const generation = ++this.generation
    this.phase = 'loading'
    this.redraw()
    void this.client.request().then(() => {
      if (generation === this.generation) this.warmed = true
    }).catch(error => {
      if (generation === this.generation && error instanceof CalcError && error.code !== 'BREAK')
        this.notice('CAS could not load. Reopen the app after the offline files are installed.')
    }).finally(() => {
      if (generation !== this.generation) return
      this.phase = null
      this.redraw()
    })
  }

  cancel(): void {
    if (!this.phase) return
    this.warmed = false
    this.client.cancel()
  }

  off(): void {
    if (!this.phase) return
    this.generation++
    this.cancel()
    this.phase = null
    this.redraw()
  }

  restored(): void {
    this.off()
    this.warm()
  }

  submit(tokens: readonly string[]): void {
    if (this.phase === 'loading') {
      this.notice('Loading CAS…')
      return
    }
    void this.evaluate(tokens)
  }

  private async evaluate(tokens: readonly string[]): Promise<void> {
    const { cas, memory, modes, home } = this.store.state
    const bindings = new Map<string,CasBinding>()
    for (const [key,value] of Object.entries(memory.variables)) {
      const name = sharedName(casName(key))
      const expression = toGiac(value)
      if (isCasExpression(expression)) bindings.set(name,{name,expression})
    }
    for (const item of Object.values(cas.bindings)) {
      if (item.parameters || item.numericSnapshot === memory.variables[calculatorName(item.name)])
        bindings.set(item.name,item)
    }
    const entries = [...home.entries,[...tokens]].slice(-HISTORY_LIMIT)
    const generation = ++this.generation
    try {
      const functions = new Set([...bindings.values()].filter(binding=>binding.parameters).map(binding=>calculatorName(binding.name).toLowerCase()))
      const bits=Number.parseInt(modes.wordSize,10)
      const input = compileCas(tokens,cas.ans??toGiac(memory.ans),functions,modes.exactApprox,modes.showIntegrationConstant==='ON',bits)
      const next = { ...cas.bindings }
      const variables = { ...memory.variables }
      let result = 'Done', raw: string | undefined, numeric: string | undefined, specialDisplay: string | undefined
      if (input.remove) {
        for (const name of input.remove) { delete next[name];delete variables[calculatorName(name)] }
      } else {
        this.phase = 'working'
        this.redraw()
        // Bindings for explicitly named function parameters are local to the definition.
        for (const name of input.parameters??[]) bindings.delete(name)
        if (input.parameters && input.assignment) bindings.delete(input.assignment)
        const polar=input.phasor==='polar'||(input.phasor!=='rect'&&modes.complex==='re^(θi)'&&!input.radix&&!input.solutions&&!input.unitTarget)
        const reply = await this.client.request({ expression:input.expression, degrees:modes.angle==='DEGREE',components:polar,
          numeric:!input.parameters&&!input.unitTarget,numericSolve:input.numericSolve,preserveForm:input.preserveForm,bindings:[...bindings.values()] })
        if (generation!==this.generation) return
        this.warmed = true
        raw = reply.result
        if(input.numericSolve&&(!raw||!casReal(raw)))throw new CalcError('NO SIGN CHNG',0)
        const limit = tokens.includes('cas:limit')
        if (!raw || (!limit && raw === 'undef') || raw.length>8192) throw new CalcError(raw && raw.length>8192?'MEMORY':'SYNTAX',0)
        if (raw === 'infinity' && !limit) throw new CalcError('DIVIDE BY 0',0)
        if (limit && (raw === 'infinity' || raw.startsWith('bounded_function('))) raw = 'undef'
        if (tokens.includes('cas:deSolve') && !/\bc_1\b/u.test(raw)) raw = raw.replace(/\bc_0\b/gu,'gc_ode_c')
        if (input.radix) specialDisplay=formatWord(raw,input.radix,bits)
        if (input.unitTarget) {
          if (hasQuantity(raw)) throw new CalcError('UNIT',0)
          specialDisplay=formatUnitAmount(raw,modes)+'_'+input.unitTarget.label
          if (input.unitTarget.temperatureScale) raw='(('+raw+')+('+input.unitTarget.temperatureOffset+'))*('+input.unitTarget.temperatureScale+')'
          raw='('+raw+')*('+input.unitTarget.expression+')'
        } else specialDisplay??=quantityText(raw,modes)
        const asNumber = input.unitTarget||hasQuantity(raw)?undefined:casReal(input.radix?raw:reply.approximate)
        if (asNumber) {
          const candidate = new D(asNumber).toString()
          if (isSavedNumber(candidate)) numeric = candidate
        }
        if (polar && (!hasQuantity(raw)||input.phasor==='polar')) {
          const re=casReal(reply.components?.[0]),im=casReal(reply.components?.[1])
          if (re!==undefined&&im!==undefined) {
            const scalar={re:new D(re),im:new D(im)}
            if (input.phasor==='polar'||!scalar.im.isZero()) {
              numeric=encode(scalar)
              if (!isSavedNumber(numeric)) throw new CalcError('OVERFLOW',0)
              specialDisplay=formatPhasor(scalar,modes)
            }
          } else if (input.phasor==='polar') throw new CalcError('DATA TYPE',0)
        }
        if (input.assignment) {
          if (!isCasExpression(raw)) throw new CalcError('DATA TYPE',0)
          const name=input.assignment, key=calculatorName(name)
          if (input.parameters || numeric===undefined) delete variables[key]
          else variables[key]=numeric
          next[name] = { name, expression:raw, ...(input.parameters?{parameters:input.parameters}:{}),
            ...(numeric===undefined?{}:{numericSnapshot:numeric}) }
        }
        if (!input.parameters) result = raw
      }
      const display = specialDisplay&&result!=='Done'
        ? {shown:specialDisplay,box:[...specialDisplay],...(isCasExpression(result)?{paste:result}:{})}
        : casPresentation(result,modes,input.solutions)
      const transcript = [...home.transcript,{tokens:[...tokens],result:numeric??memory.ans,shown:display.shown,
        ...(raw&&result!=='Done'?{casResult:{box:display.box,...(display.paste?{paste:display.paste}:{})}}:{})}]
      const dropped = Math.max(0,transcript.length-CALCULATION_LIMIT)
      this.store.patch({home:{...home,entries,input:[],cursor:0,insert:false,recallIndex:null,selection:null,
        transcript:transcript.slice(dropped),hiddenBefore:Math.max(0,home.hiddenBefore-dropped)},
        memory:{...memory,variables,...(numeric===undefined?{}:{ans:numeric,ansPresentation:undefined})},
        cas:{bindings:next,...(raw&&result!=='Done'&&isCasExpression(raw)?{ans:raw}:cas.ans?{ans:cas.ans}:{})}})
    } catch (error) {
      if (generation!==this.generation) return
      const cause = error instanceof CalcError ? error : new CalcError('SYNTAX',0)
      if (['BREAK','ITERATIONS','VERSION'].includes(cause.code)) this.warmed = false
      this.store.patch({home:{...home,entries,input:[...tokens],recallIndex:null},
        screen:{kind:'error',code:cause.code,at:cause.position,selected:0}})
    } finally {
      if (generation===this.generation) { this.phase=null;this.redraw() }
    }
  }
}
