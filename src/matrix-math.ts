import type Decimal from 'decimal.js'
import { CalcError } from './errors'
import { argumentCount, type RandomState } from './math-functions'
import { matrixTranspose } from './matrix-catalog'
import { asReal, checked, D, isMatrix, matrix, MATRIX_LIMIT, one, real, zero, type Matrix, type Value } from './numbers'

const WideExponent=D.clone({maxE:999999,minE:-999999})

export function requireMatrix(value:Value,at:number):Matrix {
  if(!isMatrix(value))throw new CalcError('DATA TYPE',at)
  return value
}

export function size(value:Decimal,at:number,limit=MATRIX_LIMIT):number {
  if(!value.isInteger()||value.lt(1)||value.gt(limit))throw new CalcError('INVALID DIM',at)
  return value.toNumber()
}

export function resize<T>(rows:readonly (readonly T[])[],height:number,width:number,initial:T):T[][] {
  return Array.from({length:height},(_,r)=>Array.from({length:width},(_,c)=>rows[r]?.[c]??initial))
}

export function mapCells(value:Matrix,fn:(value:Decimal)=>Decimal):Matrix {
  return matrix(value.rows.map(row=>row.map(fn)))
}

function sameShape(a:Matrix,b:Matrix,at:number):void {
  if(a.rows.length!==b.rows.length||a.rows[0].length!==b.rows[0].length)throw new CalcError('DIM MISMATCH',at)
}

export function matrixOperator(op:string,left:Value,right:Value,at:number):Value {
  if(op==='^')return matrixPower(requireMatrix(left,at),asReal(right,at),at)
  if(op==='×'&&(!isMatrix(left)||!isMatrix(right))) {
    const mat=isMatrix(left)?left:requireMatrix(right,at)
    const factor=asReal(isMatrix(left)?right:left,at)
    return mapCells(mat,value=>value.times(factor))
  }
  if(op==='÷'&&isMatrix(left)&&!isMatrix(right)) {
    const factor=asReal(right,at)
    if(factor.isZero())throw new CalcError('DIVIDE BY 0',at)
    return mapCells(left,value=>value.div(factor))
  }
  const a=requireMatrix(left,at),b=requireMatrix(right,at)
  if(op==='×')return multiply(a,b,at)
  if(op!=='+'&&op!=='-'&&op!=='='&&op!=='≠')throw new CalcError('DATA TYPE',at)
  sameShape(a,b,at)
  if(op==='='||op==='≠') {
    const equal=a.rows.every((row,r)=>row.every((value,c)=>value.eq(b.rows[r][c])))
    return real(Number(op==='='?equal:!equal))
  }
  return matrix(a.rows.map((row,r)=>row.map((value,c)=>op==='+'?value.plus(b.rows[r][c]):value.minus(b.rows[r][c]))))
}

const transpose=(value:Matrix):Matrix=>matrix(value.rows[0].map((_,c)=>value.rows.map(row=>row[c])))
function multiply(a:Matrix,b:Matrix,at:number):Matrix {
  if(a.rows[0].length!==b.rows.length)throw new CalcError('DIM MISMATCH',at)
  const columns=transpose(b).rows
  return matrix(a.rows.map(row=>columns.map(column=>row.reduce((sum,value,i)=>sum.plus(value.times(column[i])),zero))))
}

function square(value:Matrix,at:number):number {
  const n=value.rows.length
  if(value.rows[0].length!==n)throw new CalcError('INVALID DIM',at)
  return n
}

function identity(n:number):Matrix {
  return matrix(Array.from({length:n},(_,r)=>Array.from({length:n},(_,c)=>r===c?one:zero)))
}

function pivotRow(values:Decimal[][],start:number,column:number):number {
  let index=start
  for(let r=start+1;r<values.length;r++) if(values[r][column].abs().gt(values[index][column].abs()))index=r
  return index
}

function determinant(value:Matrix,at:number):Decimal {
  const n=square(value,at),rows=value.rows.map(row=>row.map(cell=>new WideExponent(cell)))
  let sign=1,previous=new WideExponent(1)
  // Fraction-free elimination avoids extra rounding of small integer determinants.
  for(let i=0;i<n-1;i++) {
    const pick=pivotRow(rows,i,i)
    if(rows[pick][i].isZero())return zero
    if(pick!==i) { [rows[pick],rows[i]]=[rows[i],rows[pick]];sign=-sign }
    const pivot=rows[i][i]
    for(let r=i+1;r<n;r++) for(let c=i+1;c<n;c++) {
      rows[r][c]=rows[r][c].times(pivot).minus(rows[r][i].times(rows[i][c])).div(previous)
    }
    previous=pivot
  }
  return new D(rows[n-1][n-1].times(sign).toString())
}

function echelon(rows:Decimal[][],coefficientColumns:number,reduced:boolean):number {
  const width=rows[0].length
  let r=0
  for(let c=0;c<coefficientColumns&&r<rows.length;c++) {
    const pick=pivotRow(rows,r,c)
    if(rows[pick][c].isZero())continue
    if(pick!==r) [rows[pick],rows[r]]=[rows[r],rows[pick]]
    const pivot=rows[r][c]
    for(let j=c+1;j<width;j++) rows[r][j]=rows[r][j].div(pivot)
    rows[r][c]=one
    for(let i=reduced?0:r+1;i<rows.length;i++) {
      if(i===r)continue
      const factor=rows[i][c]
      if(factor.isZero())continue
      for(let j=c+1;j<width;j++) {
        const old=rows[i][j], change=factor.times(rows[r][j])
        const difference=old.minus(change)
        rows[i][j]=difference.abs().lte(D.max(old.abs(),change.abs()).times('2e-14'))?zero:difference
      }
      rows[i][c]=zero
    }
    r++
  }
  return r
}

function inverse(value:Matrix,at:number):Matrix {
  const n=square(value,at)
  const rows=value.rows.map((row,r)=>[...row,...Array.from({length:n},(_,c)=>c===r?one:zero)])
  if(echelon(rows,n,true)<n)throw new CalcError('SINGULAR MAT',at)
  return matrix(rows.map(row=>row.slice(n)))
}

function matrixPower(value:Matrix,power:Decimal,at:number):Matrix {
  const n=square(value,at)
  if(power.eq(-1))return inverse(value,at)
  if(!power.isInteger()||power.lt(0)||power.gt(255))throw new CalcError('DOMAIN',at)
  let result=identity(n),base=value
  for(let n=power.toNumber();n>0;n=Math.floor(n/2)) {
    if(n%2)result=multiply(result,base,at)
    if(n>1)base=multiply(base,base,at)
  }
  return result
}

export function matrixPostfix(op:string,value:Matrix,at:number):Matrix {
  if(op===matrixTranspose)return transpose(value)
  if(op==='⁻¹')return inverse(value,at)
  if(op==='²'||op==='³')return matrixPower(value,new D(op==='²'?2:3),at)
  throw new CalcError('DATA TYPE',at)
}

export function matrixFunction(name:string,args:Value[],random:RandomState,at:number):Value|undefined {
  if(name==='identity'||name==='randM') {
    argumentCount(args,at,name==='identity'?1:2)
    const n=size(asReal(args[0],at),at)
    if(name==='identity')return identity(n)
    const width=size(asReal(args[1],at),at)
    return matrix(Array.from({length:n},()=>Array.from({length:width},()=>random.next().times(19).floor().minus(9))))
  }
  const rowOps=['rowSwap','row+','*row','*row+']
  if(!args.some(isMatrix)&&!['det','ref','rref',...rowOps].includes(name))return undefined
  if(rowOps.includes(name)) {
    const scaled=name.startsWith('*'), length=name==='*row+'?4:3
    argumentCount(args,at,length)
    const src=requireMatrix(args[scaled?1:0],at)
    const from=size(asReal(args[scaled?2:1],at),at,src.rows.length)-1
    const target=name==='*row'?from:size(asReal(args[length-1],at),at,src.rows.length)-1
    const rows=[...src.rows]
    if(name==='rowSwap') [rows[from],rows[target]]=[rows[target],rows[from]]
    else if(name==='*row') rows[from]=rows[from].map(value=>value.times(asReal(args[0],at)))
    else {
      const factor=scaled?asReal(args[0],at):one
      rows[target]=rows[target].map((value,i)=>value.plus(rows[from][i].times(factor)))
    }
    return matrix(rows)
  }
  if(!['det','dim','augment','cumSum','ref','rref','abs','round','int','iPart','fPart'].includes(name))return undefined
  argumentCount(args,at,name==='augment'?2:1,name==='augment'||name==='round'?2:1)
  const value=requireMatrix(args[0],at)
  if(name==='det')return real(determinant(value,at))
  if(name==='dim')return [real(value.rows.length),real(value.rows[0].length)]
  if(name==='augment') {
    const right=requireMatrix(args[1],at)
    if(value.rows.length!==right.rows.length)throw new CalcError('DIM MISMATCH',at)
    if(value.rows[0].length+right.rows[0].length>MATRIX_LIMIT)throw new CalcError('INVALID DIM',at)
    return matrix(value.rows.map((row,r)=>[...row,...right.rows[r]]))
  }
  if(name==='ref'||name==='rref') {
    const rows=value.rows.map(row=>[...row])
    if(rows.length>rows[0].length)throw new CalcError('INVALID DIM',at)
    echelon(rows,rows[0].length,name==='rref')
    return checked(matrix(rows),at)
  }
  if(name==='cumSum') {
    const totals=value.rows[0].map(()=>zero)
    return matrix(value.rows.map(row=>row.map((item,c)=>totals[c]=totals[c].plus(item))))
  }
  if(name==='round') {
    const digits=args[1]===undefined?undefined:asReal(args[1],at)
    if(digits&&(!digits.isInteger()||digits.lt(0)||digits.gt(9)))throw new CalcError('DOMAIN',at)
    return mapCells(value,x=>digits?x.toDecimalPlaces(digits.toNumber()):x.toSignificantDigits(10))
  }
  return mapCells(value,x=>name==='abs'?x.abs():name==='int'?x.floor():name==='iPart'?x.trunc():x.minus(x.trunc()))
}
