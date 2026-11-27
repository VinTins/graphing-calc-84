import { describe,expect,it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { evaluate } from '../src/math'
import { visibleStatFields } from '../src/stat-commands'
import { statView } from '../src/stats-state'

function setup() {
  const store=createCalculatorStore()
  const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
  return {store,press:(...ids:string[])=>ids.forEach(id=>calc.press(id))}
}

const memory={ans:'17',variables:{},lists:{L1:['1','2','3'],L2:['4','5'],L3:[],L4:['1;1']},
  matrices:{'[A]':[['1','4'],['2','5'],['3','0']]}}

describe('MATRX and LIST conversions',()=>{
  it('uses lists as columns and zero-pads shorter lists',()=>{
    expect(evaluate(['List►Matr(','L1',',','L2',',','L3',',','[J]',')'],memory)).toEqual({
      value:'17',done:true,matrices:{'[J]':[['1','4','0'],['2','5','0'],['3','0','0']]},
    })
    expect(()=>evaluate(['List►Matr(','L4',',','[J]',')'],memory)).toThrow(/DATA TYPE/)
    expect(()=>evaluate(['List►Matr(','L3',',','[J]',')'],memory)).toThrow(/INVALID DIM/)
    expect(()=>evaluate(['List►Matr(','L1',',','[J]',')','+','1'],memory)).toThrow(/SYNTAX/)
  })

  it('extracts consecutive columns or a single one-based column',()=>{
    expect(evaluate(['Matr►list(','[A]',',','L5',',','L6',',','L4',')'],memory)).toEqual({
      value:'17',done:true,lists:{L5:['1','2','3'],L6:['4','5','0']},
    })
    expect(evaluate(['Matr►List(','[A]',',','2',',','∟DATA',')'],memory).lists).toEqual({'∟DATA':['4','5','0']})
    expect(()=>evaluate(['Matr►List(','[A]',',','3',',','L1',')'],memory)).toThrow(/INVALID DIM/)
  })

  it('fills a matrix without changing its dimensions',()=>{
    expect(evaluate(['Fill(','neg','2',',','[A]',')'],memory)).toEqual({value:'17',done:true,
      matrices:{'[A]':[['-2','-2'],['-2','-2'],['-2','-2']]}})
  })

  it('works from both menus, preserves Ans and applies changes only when the command is valid',()=>{
    const {store,press}=setup()
    press('7','enter')
    store.patch({stats:{...store.state.stats,lists:{...store.state.stats.lists,...memory.lists}}})
    press('second','stat','right','0','second','1','comma','second','2','comma','second','inverse','1','close','enter')
    expect(store.state.matrix.values['[A]']).toEqual([['1','4'],['2','5'],['3','0']])
    expect(store.state.memory.ans).toBe('7')
    expect(store.state.home.transcript.at(-1)?.shown).toBe('Done')
    press('second','inverse','right','8','second','inverse','1','comma','2','comma','second','3','close','enter')
    expect(store.state.stats.lists.L3).toEqual(['4','5','0'])
    press('second','inverse','right','8','second','inverse','1','comma','3','comma','second','3','close','enter')
    expect(store.state.screen).toMatchObject({kind:'error',code:'INVALID DIM'})
    expect(store.state.stats.lists.L3).toEqual(['4','5','0'])
  })
})

describe('STAT TESTS χ² with matrices',()=>{
  it('computes the documented rectangular example and stores expected counts in [B]',()=>{
    const {store,press}=setup()
    const observed=[['5','19'],['8','16'],['11','13']]
    store.patch({matrix:{...store.state.matrix,values:{'[A]':observed}}})
    press('stat','right','right','alpha','program')
    expect(store.state.stats.view.fields.slice(0,2)).toEqual([['[A]'],['[B]']])
    press('down','down','enter')
    const stats=Object.fromEntries(store.state.stats.result!.values)
    expect(stats).toMatchObject({'χ²':'3.375',df:'2'})
    expect(Number(stats.p)).toBeCloseTo(Math.exp(-3.375/2),12)
    expect(store.state.matrix.values['[B]']).toEqual([['8','16'],['8','16'],['8','16']])
    expect(store.state.matrix.values['[A]']).toEqual(observed)
  })

  it('changes the expected matrix through MATRX NAMES and draws the right tail',()=>{
    const {store,press}=setup()
    store.patch({matrix:{...store.state.matrix,values:{'[A]':[['15','5'],['5','15']]}}})
    press('stat','right','right','alpha','program','down','second','inverse','3','down','down','enter')
    expect(store.state.matrix.values['[C]']).toEqual([['10','10'],['10','10']])
    expect(store.state.matrix.values['[B]']).toBeUndefined()
    expect(store.state.stats.shade).toMatchObject({function:'Shadeχ²',arguments:['10','1e99','1']})
  })

  it('rejects a malformed table or the same observed and expected matrix without altering the destination',()=>{
    const {store,press}=setup()
    store.patch({matrix:{...store.state.matrix,values:{'[A]':[['1','2']],'[B]':[['7']]}}})
    press('stat','right','right','alpha','program','down','down','enter')
    expect(store.state.screen).toMatchObject({kind:'error',code:'INVALID DIM'})
    expect(store.state.matrix.values['[B]']).toEqual([['7']])
    press('2','up','left','down','enter')
    expect(store.state.screen).toMatchObject({kind:'error',code:'DUPLICATE'})
    expect(store.state.matrix.values['[A]']).toEqual([['1','2']])
  })

  it('restores a schema 6 list-based chi-square form without losing its inputs',()=>{
    const {store,press}=setup()
    const {matrix:_matrix,solver:_solver,...slices}=store.snapshot().slices
    const stats={...store.state.stats,lists:{...store.state.stats.lists,L1:['15','5','5','15']},
      view:statView('form',{command:'χ²-Test',tab:2,row:4,fields:[['L1'],['2'],['2'],['L2']]})}
    store.restore({schemaVersion:6,slices:{...slices,stats,screen:{kind:'stats'}}})
    expect(visibleStatFields('χ²-Test',store.state.stats.view.fields).map(item=>item.field.key)).toEqual(['observed','rows','columns','save'])
    press('enter')
    expect(store.state.stats.result?.values).toContainEqual(['χ²','10'])
    expect(store.state.stats.lists.L2).toEqual(['10','10','10','10'])
  })
})
