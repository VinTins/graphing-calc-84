import { CalcError, errorNames } from './errors'
import { evaluateDistribution, isDistribution, shadeKind } from './distributions'
import { canShowFraction, type Presentation } from './format'
import {
  argumentCount, callFunction, factorial, numericOperation, permutation, RandomState, realTemplate,
} from './math-functions'
import { initialModes, type Modes } from './modes'
import { applyListFunction } from './list-math'
import { isMatrixName, listToMatrix, matrixToList, matrixTranspose, type MatrixName } from './matrix-catalog'
import { mapCells, matrixFunction, matrixOperator, matrixPostfix, requireMatrix, resize, size } from './matrix-math'
import {
  add, angle, asReal, binary, checked, D, decode, div, e, encode, imaginaryUnit, mul, neg,
  pi, pow, radians, real, root, scalar, sub, unary, zero, magnitude, isMatrix, matrix, matrixStrings,
  MATRIX_LIMIT, type Matrix, type SavedMatrix, type Scalar, type Value,
} from './numbers'
import { END, FIELD, isTemplate, templates } from './templates'
import { isDigit, isListName, isReference, isVariable } from './tokens'

export { CalcError, errorNames }
export type { ErrorName } from './errors'
export { formatAnswer } from './format'
export { isSavedNumber } from './numbers'

export interface MathMemory {
  ans: string
  variables: Readonly<Record<string, string>>
  lists?: Readonly<Record<string, readonly string[]>>
  matrices?: Readonly<Partial<Record<MatrixName,SavedMatrix>>>
  seed?: string
  ansPresentation?: Presentation
}

export interface Evaluation {
  value: string
  target?: string
  list?: {name:string; values:string[]}
  lists?: Record<string,string[]>
  matrices?: Partial<Record<MatrixName,SavedMatrix>>
  done?:boolean
  shade?: {function:string;arguments:string[]}
  selectionLists?: [string,string]
  presentation?: Presentation
  seed?: string
}

interface PositionedToken { token: string; position: number }
interface Part { tokens: PositionedToken[]; end: number }
export type GraphReference = (name: string, input: typeof zero) => Value | undefined
interface Context {
  modes: Modes; random: RandomState; allowComplex: boolean; reference?: GraphReference
  lists?: Record<string,string[]>
  shade?: Evaluation['shade']
  selectionLists?: Evaluation['selectionLists']
  matrices?:Evaluation['matrices']
  instruction?:{at:number;end:number}
}
const comparators = new Set(['=', '≠', '>', '≥', '<', '≤'])
const numericCalls = new Set(['fMin', 'fMax', 'nDeriv', 'fnInt', 'Σ', 'sum'])
const productOps = new Set(['×', '÷', 'fractionBar', 'mixedBar'])
const postfixOps = new Set(['²', '³', '⁻¹', '!', '°', '′', 'rad', matrixTranspose])
const conversions = new Set(['►Frac', '►Dec', '►F◄D', 'n/d◄►Un/d', '►Rect', '►Polar', '►DMS'])
const sequenceVariables = new Set(['n', 'u', 'v', 'w'])

class Parser {
  private cursor = 0

  constructor(
    private readonly part: Part,
    private readonly memory: MathMemory,
    private readonly context: Context,
    private readonly locals: Readonly<Record<string, Scalar>> = {},
    private readonly interval = false,
  ) {}

  private get next(): string | undefined { return this.part.tokens[this.cursor]?.token }
  private get position(): number { return this.part.tokens[this.cursor]?.position ?? this.part.end }
  private get modes(): Modes { return this.context.modes }

  private take(): PositionedToken {
    const token = this.part.tokens[this.cursor]
    if (!token) throw new CalcError('SYNTAX', this.position)
    this.cursor++
    return token
  }

  private at(token: string): boolean { return this.next === token }

  private check(value: Value, at: number): Value {
    checked(value, at)
    if(isMatrix(value))return value
    const outputs = Array.isArray(value) ? value : [value]
    if (!this.context.allowComplex && outputs.some(item => !item.im.isZero())) {
      throw new CalcError('NONREAL ANS', at)
    }
    return value
  }

  graphExpression():Value {
    const value=this.logic()
    if(this.context.instruction)throw new CalcError('DATA TYPE',this.context.instruction.at)
    this.expectEnd()
    return value
  }

  evaluate(): Evaluation {
    const value = this.logic()
    if(this.context.instruction) {
      const {at,end}=this.context.instruction
      if(at!==this.part.tokens[0]?.position||end!==this.part.tokens.length)throw new CalcError('SYNTAX',at)
      return {value:this.memory.ans,done:true,...(this.context.matrices?{matrices:this.context.matrices}:{}),
        ...(this.context.lists?{lists:this.context.lists}:{}),...(this.context.random.changed?{seed:this.context.random.value}:{})}
    }
    const wholeEntry = this.part.tokens.map(item => item.token)
    const containsFraction = wholeEntry.some(token =>
      token === 'mp:frac' || token === 'mp:mixed' || token === 'fractionBar' || token === 'mixedBar')
    let presentation: Presentation | undefined = this.modes.answer === 'AUTO' && containsFraction
      ? this.modes.fraction === 'Un/d' ? 'mixed' : 'fraction'
      : undefined
    if(this.modes.answer==='FRAC-APPROX')presentation=this.modes.fraction==='Un/d'?'mixed':'fraction'

    if (this.next && conversions.has(this.next)) {
      const { token, position } = this.take()
      if (token === '►Rect') presentation = 'rect'
      else if (token === '►Polar') presentation = 'polar'
      else if (token === '►DMS') {
        asReal(value, position)
        presentation = 'dms'
      } else if (token === '►Dec') presentation = 'decimal'
      else if (token === '►Frac') presentation = this.modes.fraction === 'Un/d' ? 'mixed' : 'fraction'
      else if (token === '►F◄D') {
        const previous = wholeEntry[0] === 'Ans' ? this.memory.ansPresentation : presentation
        presentation = previous === 'fraction' || previous === 'mixed' ? 'decimal' : 'fraction'
      } else {
        const previous = wholeEntry[0] === 'Ans' ? this.memory.ansPresentation : presentation
        presentation = previous === 'mixed' ? 'fraction' : 'mixed'
      }
    }
    if (presentation === 'fraction' || presentation === 'mixed') {
      if(isMatrix(value)) {
        if(value.rows.some(row=>row.some(item=>!canShowFraction(item))))presentation='decimal'
      } else {
        const values = Array.isArray(value) ? value : [value]
        if (values.some(n => !n.im.isZero() || !canShowFraction(n.re))) presentation = 'decimal'
      }
    }

    const evaluated: Evaluation = { value: encode(value) }
    if (presentation) evaluated.presentation = presentation
    if (this.at('→')) {
      const arrow = this.take()
      const target = this.take()
      if (target.token === 'rand') this.context.random.set(asReal(value, arrow.position), target.position)
      else if (target.token==='dim(') {
        const name=this.take()
        if (this.at(')')) this.take()
        if(isMatrixName(name.token)) {
          if(!Array.isArray(value)||value.length!==2)throw new CalcError('INVALID DIM',arrow.position)
          const [rows,columns]=value.map(part=>size(asReal(part,arrow.position),arrow.position))
          evaluated.matrices={[name.token]:resize(this.memory.matrices?.[name.token]??[],rows,columns,'0')}
        } else {
          if (!isListName(name.token)) throw new CalcError('VARIABLE',name.position)
          const length=asReal(value,arrow.position)
          if (!length.isInteger()||length.lt(0)||length.gt(999)) throw new CalcError('INVALID DIM',arrow.position)
          const previous=this.memory.lists?.[name.token]??[]
          evaluated.list={name:name.token,values:Array.from({length:length.toNumber()},(_,i)=>previous[i]??'0')}
        }
      } else if(isMatrixName(target.token)) {
        if (this.at('(')) {
          const stored=this.matrixValue(target.token,target.position)
          const [row,column]=this.matrixIndex(stored,target.position)
          const values=matrixStrings(stored)
          values[row][column]=asReal(value,arrow.position).toString()
          evaluated.matrices={[target.token]:values}
        } else evaluated.matrices={[target.token]:matrixStrings(requireMatrix(value,arrow.position))}
      } else if (isListName(target.token)) {
        if (this.at('(')) {
          const position=this.listIndex(target.position)
          const values=[...(this.memory.lists?.[target.token]??[])]
          if (position>values.length) throw new CalcError('INVALID DIM',target.position)
          values[position]=encode(scalar(value,arrow.position))
          evaluated.list={name:target.token,values}
        } else {
          if (!Array.isArray(value)) throw new CalcError('DATA TYPE',arrow.position)
          evaluated.list={name:target.token,values:value.map(encode)}
        }
      }
      else {
        if (!isVariable(target.token)) throw new CalcError('SYNTAX', target.position)
        scalar(value,arrow.position)
        evaluated.target = target.token
      }
    }
    this.expectEnd()
    if (this.context.random.changed) evaluated.seed = this.context.random.value
    if (this.context.lists) evaluated.lists=this.context.lists
    if (this.context.shade) evaluated.shade=this.context.shade
    if (this.context.selectionLists) evaluated.selectionLists=this.context.selectionLists
    return evaluated
  }

  private expectEnd(): void {
    if (this.next !== undefined) throw new CalcError('SYNTAX', this.position)
  }

  private logic(): Value {
    let left = this.logicAnd()
    while (this.at('or') || this.at('xor')) {
      const op = this.take()
      left = binary(left, this.logicAnd(), op.position, (x, y) => {
        const a = !asReal(x, op.position).isZero()
        const b = !asReal(y, op.position).isZero()
        return real((op.token === 'xor' ? a !== b : a || b) ? 1 : 0)
      })
    }
    return left
  }

  private logicAnd(): Value {
    let left = this.compare()
    while (this.at('and')) {
      const { position } = this.take()
      left = binary(left, this.compare(), position, (x, y) => {
        const a = asReal(x, position)
        const b = asReal(y, position)
        return real(!a.isZero() && !b.isZero() ? 1 : 0)
      })
    }
    return left
  }

  private compare(): Value {
    let left = this.sum()
    let chain: Value | undefined
    while (this.next && comparators.has(this.next)) {
      const { token, position } = this.take()
      const right = this.sum()
      const comparison = this.operate(token,left,right,position,(x,y)=>{
        const equal = x.re.eq(y.re) && x.im.eq(y.im)
        if (token === '=') return real(equal ? 1 : 0)
        if (token === '≠') return real(equal ? 0 : 1)
        const order = asReal(x, position).cmp(asReal(y, position))
        const result = token === '>' ? order > 0 : token === '≥' ? order >= 0 : token === '<' ? order < 0 : order <= 0
        return real(result ? 1 : 0)
      })
      if (this.interval) {
        chain = chain === undefined ? comparison : binary(chain, comparison, position, (a, b) => real(a.re.gt(0) && b.re.gt(0) ? 1 : 0))
        left = right
      } else {
        left = comparison
      }
    }
    return chain ?? left
  }

  private sum(): Value {
    let left = this.product()
    while (this.at('+') || this.at('-')) {
      const { token, position } = this.take()
      left = this.check(this.operate(token,left,this.product(),position,token==='+'?add:sub),position)
    }
    return left
  }

  private product(): Value {
    let left = this.combinatoric()
    while (true) {
      if (this.next && productOps.has(this.next)) {
        const { token, position } = this.take()
        const right = this.combinatoric()
        if (token === 'mixedBar') {
          if (!this.at('fractionBar')) throw new CalcError('SYNTAX', this.position)
          this.take()
          left = this.mixed(left, right, this.combinatoric(), position)
        } else if (token === '×') left = this.check(this.operate(token,left,right,position,mul),position)
        else left = this.check(this.operate('÷',left,right,position,(a,b)=>div(a,b,position)),position)
      } else if (this.startsImplicitFactor(this.next)) {
        const position = this.position
        left = this.check(this.operate('×',left,this.combinatoric(),position,mul),position)
      } else {
        return left
      }
    }
  }

  private startsImplicitFactor(token: string | undefined): boolean {
    if (token === 'neg') {
      const previous = this.part.tokens[this.cursor - 1]?.token
      return !isDigit(previous) && previous !== '.'
    }
    return !!token && (
      isVariable(token) || isDigit(token) || isReference(token) || sequenceVariables.has(token) ||
      token === '.' || token.endsWith('(') || token === 'π' || token === 'i' || token === 'e' ||
      token === 'Ans' || token === 'rand' || token === '{' || token==='[' || (isTemplate(token) && token !== 'mp:pow')
    )
  }

  private combinatoric(): Value {
    let left = this.signedPower()
    while (this.at('nCr') || this.at('nPr')) {
      const { token, position } = this.take()
      left = this.check(binary(left, this.signedPower(), position,
        (a, b) => permutation(a, b, token === 'nCr', position)), position)
    }
    return left
  }

  private signedPower(): Value {
    let negative = false
    while (this.at('neg')) {
      this.take()
      negative = !negative
    }
    const value = this.power()
    return negative?this.negate(value):value
  }

  private power(): Value {
    let left = this.postfix()
    while (this.at('^') || this.at('mp:pow') || this.at('nthRoot')) {
      const { token, position } = this.take()
      const right = token === 'mp:pow'
        ? this.readPart(this.fields(END, FIELD)[0])
        : this.signedPostfix()
      left = this.check(this.operate(token==='mp:pow'?'^':token,left,right,position,
        (x, y) => token === 'nthRoot' ? root(x, y, position) : pow(x, y, position)), position)
    }
    return left
  }

  private signedPostfix(): Value {
    let negative = false
    while (this.at('neg')) {
      this.take()
      negative = !negative
    }
    const value = this.postfix()
    return negative?this.negate(value):value
  }

  private negate(value:Value):Value {return isMatrix(value)?mapCells(value,n=>n.neg()):unary(value,neg)}

  private operate(op:string,left:Value,right:Value,at:number,ordinary:(a:Scalar,b:Scalar)=>Scalar):Value {
    return isMatrix(left)||isMatrix(right)?matrixOperator(op,left,right,at):binary(left,right,at,ordinary)
  }

  private postfix(): Value {
    let value = this.atom()
    while (this.next && postfixOps.has(this.next)) {
      const { token, position } = this.take()
      if(isMatrix(value)) value=matrixPostfix(token,value,position)
      else if(token===matrixTranspose)throw new CalcError('DATA TYPE',position)
      else if (token === '°' || token === '′' || token === 'rad') {
        value = this.convertAngle(value, token, position)
      } else {
        value = unary(value, n => {
          if (token === '⁻¹') return div(real(1), n, position)
          if (token === '!') return factorial(n, position)
          return pow(n, real(token === '²' ? 2 : 3), position)
        })
      }
      this.check(value, position)
    }
    return value
  }

  private convertAngle(value: Value, token: string, at: number): Value {
    if (token === 'rad') return unary(value, n => real(angle(asReal(n, at), this.modes)))
    if (token === '′') return unary(value, n => this.fromDegrees(asReal(n, at).div(60)))
    let minutes = zero
    let seconds = zero
    if (this.hasNumericSuffix('′')) {
      minutes = this.anglePart()
      if (this.hasNumericSuffix('"')) seconds = this.anglePart()
    } else if (this.hasNumericSuffix('"')) seconds = this.anglePart()
    return unary(value, n => {
      const deg = asReal(n, at)
      const extra = minutes.div(60).plus(seconds.div(3600))
      return this.fromDegrees(deg.isNeg() ? deg.minus(extra) : deg.plus(extra))
    })
  }

  private fromDegrees(value: typeof zero): Scalar {
    return real(this.modes.angle === 'DEGREE' ? value : radians(value, { ...this.modes, angle: 'DEGREE' }))
  }

  private hasNumericSuffix(suffix: string): boolean {
    let end = this.cursor
    while (isDigit(this.part.tokens[end]?.token) || this.part.tokens[end]?.token === '.') end++
    return end > this.cursor && this.part.tokens[end]?.token === suffix
  }

  private anglePart(): typeof zero {
    const first = this.take()
    const value = asReal(this.number(first.token, first.position), first.position)
    this.take()
    return value
  }

  private atom(): Value {
    const { token, position } = this.take()
    if (isDigit(token) || token === '.') return this.number(token, position)
    if (token === 'Ans') return decode(this.memory.ans)
    if(isMatrixName(token)) {
      const value=this.matrixValue(token,position)
      if(!this.at('('))return value
      const [row,column]=this.matrixIndex(value,position)
      return real(value.rows[row][column])
    }
    if (token==='LEFT'||token==='CENTER'||token==='RIGHT') return real(token==='LEFT'?-1:token==='RIGHT'?1:0)
    if (isListName(token)) {
      const list=this.memory.lists?.[token]
      if (!list?.length) throw new CalcError(list?'INVALID DIM':'UNDEFINED',position)
      if (this.at('(')) {
        const index=this.listIndex(position)
        if (index>=list.length) throw new CalcError('INVALID DIM',position)
        return this.check(decode(list[index]),position)
      }
      return this.check(list.map(value=>scalar(decode(value),position)),position)
    }
    if (isReference(token) || (token !== 'n' && sequenceVariables.has(token) && this.context.reference)) {
      return this.graphValue(token, position)
    }
    if (isVariable(token) || sequenceVariables.has(token)) {
      const stored = this.memory.variables[token]
      return this.locals[token] ?? (stored === undefined ? real(0) : decode(stored))
    }
    if (token === 'π') return real(pi.toSignificantDigits(14))
    if (token === 'e') return real(e.toSignificantDigits(14))
    if (token === 'i') return imaginaryUnit
    if (token === '(') {
      const value = this.logic()
      if (this.at(')')) this.take()
      else this.expectEnd()
      return value
    }
    if (token === '{') {
      const parts = this.fields('}', ',')
      if (!parts.some(field => field.tokens.length) || parts.length > 999) throw new CalcError('INVALID DIM', position)
      return parts.map(field => scalar(this.readPart(field), field.end))
    }
    if(token==='[') {
      const rows:Matrix['rows']=[]
      while(this.at('[')) {
        this.take()
        const parts=this.fields(']',',')
        if(parts.length>MATRIX_LIMIT||rows.length>=MATRIX_LIMIT||(rows.length&&parts.length!==rows[0].length))
          throw new CalcError('INVALID DIM',position)
        rows.push(parts.map(part=>asReal(this.readPart(part),part.end)))
      }
      if(!rows.length||!this.at(']'))throw new CalcError('SYNTAX',this.position)
      this.take()
      return matrix(rows)
    }
    if (token === 'rand') {
      if (!this.at('(')) return callFunction('rand', [], this.modes, this.context.random, position)
      this.take()
      return this.call('rand', this.fields(')', ',', true), position)
    }
    if (isTemplate(token)) {
      if (token === 'mp:pow') throw new CalcError('SYNTAX', position)
      const fields = this.fields(END, FIELD)
      argumentCount(fields, position, templates[token].slots)
      if (token === 'mp:frac' || token === 'mp:mixed') {
        const values = fields.map(field => realTemplate(this.readPart(field), field.end))
        const answer = token === 'mp:frac'
          ? div(values[0], values[1], position)
          : this.mixed(values[0], values[1], values[2], position)
        return this.check(answer, position)
      }
      return this.call(templates[token].name, fields, position, token.startsWith('mp:piece'))
    }
    if (token.endsWith('(')) return this.call(token.slice(0, -1), this.fields(')', ',', true), position)
    throw new CalcError('SYNTAX', position)
  }

  private matrixValue(name:MatrixName,at:number):Matrix {
    const stored=this.memory.matrices?.[name]
    if(!stored)throw new CalcError('UNDEFINED',at)
    return matrix(stored.map(row=>row.map(value=>new D(value))))
  }

  private matrixIndex(value:Matrix,at:number):[number,number] {
    this.take()
    const args=this.fields(')',',',true)
    argumentCount(args,at,2)
    return [size(asReal(this.readPart(args[0]),at),at,value.rows.length)-1,
      size(asReal(this.readPart(args[1]),at),at,value.rows[0].length)-1]
  }

  private listIndex(at:number):number {
    this.take()
    const args=this.fields(')',',',true)
    argumentCount(args,at,1)
    const value=asReal(this.readPart(args[0]),at)
    if (!value.isInteger()||value.lt(1)||value.gt(999)) throw new CalcError('INVALID DIM',at)
    return value.toNumber()-1
  }

  private graphValue(name: string, at: number): Value {
    if (!this.context.reference) throw new CalcError('UNDEFINED', at)
    const independent = name.endsWith('T') ? 'T' : name.startsWith('r') ? 'θ' : sequenceVariables.has(name) ? 'n' : 'X'
    const stored = this.memory.variables[independent]
    let input = asReal(this.locals[independent] ?? (stored === undefined ? real(0) : decode(stored)), at)
    if (this.at('(')) {
      this.take()
      const args = this.fields(')', ',', true)
      argumentCount(args, at, 1)
      input = asReal(this.readPart(args[0]), at)
    }
    const value = this.context.reference(name, input)
    if (value === undefined) throw new CalcError('UNDEFINED', at)
    return this.check(value, at)
  }

  private mixed(whole: Value, top: Value, bottom: Value, at: number): Scalar {
    const w = asReal(whole, at)
    const n = asReal(top, at)
    const d = asReal(bottom, at)
    if (d.isZero()) throw new CalcError('DIVIDE BY 0', at)
    if (!w.isInteger() || n.lt(0) || d.lt(0)) throw new CalcError('DOMAIN', at)
    const fraction = n.div(d)
    return real(w.isNeg() ? w.minus(fraction) : w.plus(fraction))
  }

  private readPart(part: Part, locals = this.locals, interval = false): Value {
    const parser = new Parser(part, this.memory, this.context, locals, interval)
    const value = parser.logic()
    parser.expectEnd()
    return value
  }

  private fields(close: string, separator: string, autoClose = false): Part[] {
    const parts: Part[] = []
    let tokens: PositionedToken[] = []
    const stack: string[] = []
    while (this.next !== undefined) {
      const item = this.take()
      if (!stack.length && item.token === close) return [...parts, { tokens, end: item.position }]
      if (!stack.length && item.token === separator) {
        parts.push({ tokens, end: item.position })
        tokens = []
        continue
      }
      if (item.token === stack.at(-1)) stack.pop()
      else if (isTemplate(item.token)) stack.push(END)
      else if (item.token.endsWith('(')) stack.push(')')
      else if (item.token === '{') stack.push('}')
      else if(item.token==='[')stack.push(']')
      else if (item.token === ')' || item.token === END || item.token === '}' || item.token===']') throw new CalcError('SYNTAX', item.position)
      tokens.push(item)
    }
    if (!autoClose) throw new CalcError('SYNTAX', this.position)
    return [...parts, { tokens, end: this.position }]
  }

  private call(name: string, fields: Part[], at: number, interval = false): Value {
    const parts = fields.length === 1 && !fields[0].tokens.length ? [] : fields
    if (name==='seq') {
      argumentCount(parts,at,4,5)
      const variable=parts[1].tokens[0]?.token
      if(parts[1].tokens.length!==1||(!isVariable(variable)&&variable!=='n'))throw new CalcError('VARIABLE',parts[1].end)
      const [start,end,step=new D(1)]=parts.slice(2).map(part=>asReal(this.readPart(part),part.end))
      if(step.isZero()||end.minus(start).div(step).lt(0))throw new CalcError('INCREMENT',at)
      const count=end.minus(start).div(step).floor().plus(1)
      if(count.gt(999))throw new CalcError('INVALID DIM',at)
      return Array.from({length:count.toNumber()},(_,i)=>scalar(this.readPart(parts[0],{...this.locals,[variable]:real(start.plus(step.times(i)))}),at))
    }
    if (numericCalls.has(name)&&(name!=='sum'||parts.length===4)) {
      const base = name === 'nDeriv' ? 3 : 4
      argumentCount(parts, at, base, name === 'Σ' || name === 'sum' ? base : base + 1)
      const variable = parts[1].tokens[0]?.token
      if (parts[1].tokens.length !== 1 || (!isVariable(variable) && variable !== 'n')) {
        throw new CalcError('VARIABLE', parts[1].tokens[0]?.position ?? parts[1].end)
      }
      const sample = (x: typeof zero) => this.readPart(parts[0], { ...this.locals, [variable]: real(x) })
      return this.check(numericOperation(name, sample, parts.slice(2).map(field => this.readPart(field)), at), at)
    }
    if (name === 'piecewise') {
      if (parts.length < 2 || parts.length % 2) throw new CalcError('ARGUMENT', at)
      for (let index = 1; index < parts.length; index += 2) {
        const condition = asReal(this.readPart(parts[index], this.locals, interval), parts[index].end)
        if (!condition.isZero()) return this.readPart(parts[index - 1])
      }
      throw new CalcError('UNDEFINED', at)
    }
    if(name==='List►matr'||name===listToMatrix.slice(0,-1)||name==='Matr►list'||name===matrixToList.slice(0,-1)||
      (name==='Fill'&&isMatrixName(parts[1]?.tokens[0]?.token)))return this.matrixInstruction(name,parts,at)
    if (['SortA','SortD','Fill','ClrList','Select'].includes(name)) return this.listCommand(name,parts,at)
    if(name==='dim'&&parts.length===1&&parts[0].tokens.length===1&&isListName(parts[0].tokens[0].token)) {
      const stored=this.memory.lists?.[parts[0].tokens[0].token]
      if(!stored)throw new CalcError('UNDEFINED',at)
      return real(stored.length)
    }
    const values = parts.map(field => this.readPart(field))
    if(isDistribution(name)) {
      const result=evaluateDistribution(name,values,at)
      if(shadeKind(name)) this.context.shade={function:name,arguments:values.map(value=>asReal(value,at).toString())}
      return this.check(result,at)
    }
    const mat=matrixFunction(name,values,this.context.random,at)
    if(mat!==undefined)return this.check(mat,at)
    const list=applyListFunction(name,values,at)
    if(list!==undefined)return this.check(list,at)
    return this.check(callFunction(name, values, this.modes, this.context.random, at), at)
  }

  private matrixInstruction(name:string,parts:Part[],at:number):Value {
    const partName=(part:Part):string|undefined=>part.tokens.length===1?part.tokens[0].token:undefined
    if(name==='Fill') {
      argumentCount(parts,at,2)
      const name=partName(parts[1])
      if(!isMatrixName(name))throw new CalcError('VARIABLE',parts[1].end)
      const value=asReal(this.readPart(parts[0]),at).toString(),stored=this.matrixValue(name,at)
      this.context.matrices={[name]:stored.rows.map(row=>row.map(()=>value))}
    } else if(name.startsWith('List')) {
      argumentCount(parts,at,2,MATRIX_LIMIT+1)
      const destination=partName(parts.at(-1)!)
      if(!isMatrixName(destination))throw new CalcError('VARIABLE',parts.at(-1)!.end)
      const columns=parts.slice(0,-1).map(part=>{
        const token=partName(part)
        if(token&&isListName(token)&&this.memory.lists?.[token]?.length===0)return []
        const value=this.readPart(part)
        if(!Array.isArray(value))throw new CalcError('DATA TYPE',part.end)
        return value.map(item=>asReal(item,part.end).toString())
      })
      const height=Math.max(...columns.map(column=>column.length))
      if(height<1||height>MATRIX_LIMIT)throw new CalcError('INVALID DIM',at)
      this.context.matrices={[destination]:Array.from({length:height},(_,row)=>columns.map(column=>column[row]??'0'))}
    } else {
      argumentCount(parts,at,2,999)
      const {rows}=requireMatrix(this.readPart(parts[0]),at)
      const direct=isListName(partName(parts[1]))
      if(!direct)argumentCount(parts,at,3)
      const start=direct?0:size(asReal(this.readPart(parts[1]),at),at,rows[0].length)-1
      const destinations=parts.slice(direct?1:2).map(part=>{
        const label=partName(part)
        if(!label||!isListName(label))throw new CalcError('VARIABLE',part.end)
        return label
      })
      this.context.lists=Object.fromEntries(destinations.slice(0,rows[0].length-start).map((label,column)=>
        [label,rows.map(row=>row[start+column].toString())]))
    }
    this.context.instruction={at,end:this.cursor}
    return real(0)
  }

  private listCommand(name:string,parts:Part[],at:number):Value {
    argumentCount(parts,at,name==='Fill'||name==='Select'?2:1,name==='Fill'||name==='Select'?2:999)
    const labels=parts.slice(name==='Fill'?1:0).map(part=>{
      const token=part.tokens[0]?.token
      if(part.tokens.length!==1||!isListName(token))throw new CalcError('VARIABLE',part.end)
      return token!
    })
    const updates={...this.context.lists}
    const values=labels.map(label=>updates[label]??this.memory.lists?.[label])
    if(name==='Select') {
      if(labels[0]===labels[1])throw new CalcError('DUPLICATE',at)
      this.context.selectionLists=[labels[0],labels[1]]
    } else {
      if(values.some(value=>!value))throw new CalcError('UNDEFINED',at)
      if(name==='ClrList') labels.forEach(label=>updates[label]=[])
      else if(name==='Fill') {
        const value=encode(scalar(this.readPart(parts[0]),at))
        updates[labels[0]]=values[0]!.map(()=>value)
      } else {
        const key=values[0]!
        if(values.some(list=>list!.length!==key.length))throw new CalcError('DIM MISMATCH',at)
        const numbers=key.map(value=>scalar(decode(value),at))
        const complex=numbers.some(value=>!value.im.isZero())
        const order=key.map((_,i)=>i).sort((a,b)=>{
          const comparison=complex?magnitude(numbers[a]).cmp(magnitude(numbers[b])):numbers[a].re.cmp(numbers[b].re)
          return comparison*(name==='SortA'?1:-1)
        })
        labels.forEach((label,i)=>updates[label]=order.map(index=>values[i]![index]))
      }
      this.context.lists=updates
    }
    return real(0)
  }

  private number(first: string, position: number): Value {
    let literal = first
    let decimal = first === '.'
    while (isDigit(this.next) || this.at('.')) {
      const part = this.take()
      if (part.token === '.') {
        if (decimal) throw new CalcError('SYNTAX', part.position)
        decimal = true
      }
      literal += part.token
    }
    if (literal === '.') throw new CalcError('SYNTAX', position)
    if (this.at('EE')) {
      this.take()
      literal += 'e'
      if (this.at('neg')) {
        this.take()
        literal += '-'
      }
      if (!isDigit(this.next)) throw new CalcError('SYNTAX', this.position)
      for (let digits = 0; isDigit(this.next); digits++) {
        if (digits === 2) throw new CalcError('SYNTAX', this.position)
        literal += this.take().token
      }
    }
    return this.check(real(new D(literal).toSignificantDigits(14)), position)
  }
}

function preparePart(tokens:readonly string[]):Part {
  const positioned:PositionedToken[]=[]
  for(let i=0;i<tokens.length;i++) {
    const token=tokens[i]
    if(token===' ')continue
    if(token==='∟') {
      const start=i
      let name='∟'
      while(isVariable(tokens[i+1])||isDigit(tokens[i+1])) name+=tokens[++i]
      if(!isListName(name))throw new CalcError('VARIABLE',start)
      positioned.push({token:name,position:start})
    } else positioned.push({token,position:i})
  }
  return {tokens:positioned,end:tokens.length}
}

function allowsComplex(part:Part,memory:MathMemory,modes:Modes,realVariables:readonly string[]=[]):boolean {
  return modes.complex!=='REAL'||part.tokens.some(({token})=>!realVariables.includes(token)&&
    (token==='i'||(token==='Ans'?memory.ans:memory.variables[token])?.includes(';')||
      memory.lists?.[token]?.some(value=>value.includes(';'))))
}

export function prepareGraphExpression(tokens:readonly string[],memory:MathMemory,modes:Modes,reference:GraphReference,parameter:string):
  (value:typeof zero)=>Value {
  if(tokens.some(token=>token==='→'||conversions.has(token)))return value=>{
    const result=evaluate(tokens,{...memory,variables:{...memory.variables,[parameter]:value.toString()}},modes,reference)
    if(result.done)throw new CalcError('DATA TYPE',0)
    return decode(result.value)
  }
  const part=preparePart(tokens),allowComplex=allowsComplex(part,memory,modes,[parameter])
  return value=>new Parser(part,memory,{modes,random:new RandomState(memory.seed),reference,allowComplex},{[parameter]:real(value)}).graphExpression()
}

export function prepareSurfaceExpression(tokens:readonly string[],memory:MathMemory,modes:Modes,reference:GraphReference):
  (x:typeof zero,y:typeof zero)=>Value {
  if (tokens.some(token=>token==='→'||conversions.has(token))) throw new CalcError('SYNTAX',0)
  const part=preparePart(tokens),allowComplex=allowsComplex(part,memory,modes,['X','Y'])
  return (x,y)=>new Parser(part,memory,{modes,random:new RandomState(memory.seed),reference,allowComplex},
    {X:real(x),Y:real(y)}).graphExpression()
}

export function evaluate(
  tokens: readonly string[],
  memory: MathMemory = { ans: '0', variables: {} },
  modes = initialModes('CLASSIC'),
  reference?: GraphReference,
): Evaluation {
  const part=preparePart(tokens)
  const random = new RandomState(memory.seed)
  const context = { modes, random, reference, allowComplex:allowsComplex(part,memory,modes) }
  return new Parser(part, memory, context).evaluate()
}
