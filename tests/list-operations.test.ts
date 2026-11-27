import { describe, expect, it } from 'vitest'
import { Calculator } from '../src/calculator'
import { createCalculatorStore } from '../src/calculator-state'
import { evaluate } from '../src/math'

const lists={L1:['3','1','2'],L2:['30','10','20'],L3:[]}
const memory={ans:'0',variables:{},lists}
const run=(...tokens:string[])=>evaluate(tokens,memory)

describe('LIST OPS and MATH',()=>{
  it('evaluates list arithmetic, sequences, lengths, differences and cumulative sums',()=>{
    expect(run('seq(','X','²',',','X',',','1',',','3',')').value).toBe('["1","4","9"]')
    expect(run('dim(','L3',')').value).toBe('0')
    expect(run('3','→','dim(','L3',')').list?.values).toEqual(['0','0','0'])
    expect(run('cumSum(','L1',')').value).toBe('["3","4","6"]')
    expect(run('ΔList(','L1',')').value).toBe('["-2","1"]')
    expect(run('augment(','L1',',','L2',')').value).toBe('["3","1","2","30","10","20"]')
    expect(run('L1','×','2').value).toBe('["6","2","4"]')
  })

  it('sorts paired lists, fills, clears and accepts named list tokens',()=>{
    expect(run('SortA(','L1',',','L2',')').lists).toEqual({L1:['1','2','3'],L2:['10','20','30']})
    expect(run('SortD(','L1',')').lists?.L1).toEqual(['3','2','1'])
    expect(run('Fill(','2',',','L1',')').lists?.L1).toEqual(['2','2','2'])
    expect(run('ClrList(','L2',')').lists?.L2).toEqual([])
    expect(run('{','3','}','→','∟','A','B','2').list?.name).toBe('∟AB2')
  })

  it('stores complex list elements and sorts their magnitudes',()=>{
    const stored=evaluate(['{','3','i',',','2','}','→','L1']).list?.values
    expect(stored).toEqual(['0;3','2'])
    expect(evaluate(['SortA(','L1',')'],{...memory,lists:{L1:stored!}}).lists?.L1).toEqual(['2','0;3'])
  })

  it('computes list minimum, maximum, weighted mean, median, sum, product and variance',()=>{
    expect(run('min(','L1',')').value).toBe('1')
    expect(run('max(','L1',')').value).toBe('3')
    expect(Number(run('mean(','L1',',','L2',')').value)).toBeCloseTo(7/3,12)
    expect(run('median(','L1',')').value).toBe('2')
    expect(run('sum(','L1',',','2',',','3',')').value).toBe('3')
    expect(run('prod(','L1',')').value).toBe('6')
    expect(run('stdDev(','L1',')').value).toBe('1')
    expect(run('variance(','L1',')').value).toBe('1')
  })

  it('uses the SELECT prompts to store a range of plotted points to new lists',()=>{
    const store=createCalculatorStore()
    const calc=new Calculator(store,{backup(){},restore(){},reset(){}},()=>undefined)
    const press=(...keys:string[])=>keys.forEach(key=>calc.press(key))
    const stats=store.state.stats
    stats.plots[0].enabled=true
    stats.lists={...stats.lists,...lists}
    store.patch({stats})
    press('second','stat','right','8','second','3','comma','second','4','close','enter')
    expect(store.state.stats.view).toMatchObject({panel:'fit',command:'Select'})
    press('right','enter','right','enter')
    expect(store.state.stats.lists).toMatchObject({L3:['2','3'],L4:['20','30']})
  })
})
