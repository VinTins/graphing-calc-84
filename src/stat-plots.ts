import type Decimal from 'decimal.js'
import { quantile } from './distributions'
import { CalcError } from './errors'
import type { Point } from './graph-math'
import type { WindowValues } from './graph-state'
import { asReal, D, decode, zero } from './numbers'
import type { StatPlot, StatsState } from './stats-state'

export interface WeightedValue { value:Decimal; count:Decimal }
export interface Bar { min:Decimal; max:Decimal; count:Decimal }
export interface Box { minimum:Decimal; q1:Decimal; median:Decimal; q3:Decimal; maximum:Decimal; outliers:Decimal[] }
export interface PlotSeries {
  index:number
  plot:StatPlot
  points:Point[]
  bars?:Bar[]
  box?:Box
}

const dataNumber=(value:string|number):Decimal=>typeof value==='string'?asReal(decode(value),0):new D(value)

export function weightedValues(data:readonly string[],frequencies?:readonly string[]): WeightedValue[] {
  if (!data.length) throw new CalcError('INVALID DIM',0)
  if (frequencies && frequencies.length!==data.length) throw new CalcError('DIM MISMATCH',0)
  const values=data.map((value,index)=>({value:dataNumber(value),count:dataNumber(frequencies?.[index]??1)}))
  if (values.some(({count})=>count.lt(0))) throw new CalcError('DOMAIN',0)
  const positive=values.filter(({count})=>count.gt(0)).sort((a,b)=>a.value.cmp(b.value))
  if (!positive.length) throw new CalcError('INVALID DIM',0)
  return positive
}

export function ranked(values:readonly WeightedValue[],oneBased:Decimal):Decimal {
  let total=new D(0)
  for (const {value,count} of values) {
    total=total.plus(count)
    if (oneBased.lte(total)) return value
  }
  return values.at(-1)!.value
}

export function quartiles(values:readonly WeightedValue[]):[Decimal,Decimal,Decimal] {
  const total=values.reduce((sum,value)=>sum.plus(value.count),zero)
  const half=total.div(2).floor()
  const odd=total.mod(2).eq(1)
  const middle=(start:Decimal,length:Decimal)=>{
    const left=length.plus(1).div(2).floor().plus(start)
    const right=length.div(2).floor().plus(1).plus(start)
    return ranked(values,left).plus(ranked(values,right)).div(2)
  }
  const median=middle(zero,total)
  if (half.lt(1)) return [median,median,median]
  return [middle(zero,half),median,middle(half.plus(odd?1:0),half)]
}

export const plotIndices=(stats:StatsState):number[]=>stats.plots.flatMap((plot,i)=>plot.enabled?[i]:[])
export function scatterData(stats:StatsState,index:number):[string,string][] {
  const plot=stats.plots[index]
  if(!plot?.enabled||!['Scatter','xyLine'].includes(plot.type))throw new CalcError('INVALID',0)
  const x=stats.lists[plot.x],y=stats.lists[plot.y]
  if(!x?.length||!y?.length)throw new CalcError('INVALID DIM',0)
  if(x.length!==y.length)throw new CalcError('DIM MISMATCH',0)
  return x.map((value,i)=>[dataNumber(value).toString(),dataNumber(y[i]).toString()])
}
const point=(x:Decimal,y:Decimal,index:number):Point=>({x,y,p:new D(index)})

function histogram(values:readonly WeightedValue[],min:Decimal,step:Decimal,max:Decimal): Bar[] {
  if (step.lte(0)) throw new CalcError('STAT PLOT',0)
  const size=max.minus(min).div(step).ceil()
  if(size.gt(47)) throw new CalcError('STAT',0)
  const bars=Array.from({length:D.max(1,size).toNumber()},(_,index)=>({min:min.plus(step.times(index)),max:min.plus(step.times(index+1)),count:zero}))
  for (const {value,count} of values) {
    if (value.lt(min)||value.gt(max)) continue
    const index=Math.min(bars.length-1,value.minus(min).div(step).floor().toNumber())
    bars[index].count=bars[index].count.plus(count)
  }
  return bars
}

function plotData(stats:StatsState,plot:StatPlot):WeightedValue[] {
  const x=stats.lists[plot.x]
  const frequency=plot.frequency==='1'?undefined:stats.lists[plot.frequency]
  if (!x || (plot.frequency!=='1'&&!frequency)) throw new CalcError('UNDEFINED',0)
  const values=weightedValues(x,frequency)
  if (values.some(entry=>!entry.count.isInteger())) throw new CalcError('STAT',0)
  return values
}

export function buildStatPlot(stats:StatsState,index:number,window:WindowValues):PlotSeries {
  const plot=stats.plots[index]
  const x=stats.lists[plot.x], y=stats.lists[plot.y]
  if(!x?.length) throw new CalcError('INVALID DIM',0)
  let points:Point[]
  if (plot.type==='Scatter'||plot.type==='xyLine') {
    if(!y||x.length!==y.length) throw new CalcError('DIM MISMATCH',0)
    points=x.map((value,i)=>point(dataNumber(value),dataNumber(y[i]),i))
  } else if (plot.type==='Normal probability') {
    const values=x.map(dataNumber).sort((a,b)=>a.cmp(b))
    points=values.map((value,i)=>{
      const score=quantile('normal',new D(i+1).minus('.375').div(new D(values.length).plus('.25')))
      return plot.axis==='X'?point(value,score,i):point(score,value,i)
    })
  } else {
    const values=plotData(stats,plot)
    if (plot.type==='Histogram') {
      const bars=histogram(values,new D(window.Xmin),new D(window.Xscl),new D(window.Xmax))
      points=bars.map((bar,i)=>point(bar.min.plus(bar.max).div(2),bar.count,i))
      return {index,plot,points,bars}
    }
    const [q1,median,q3]=quartiles(values)
    const iqr=q3.minus(q1).times('1.5')
    const inliers=plot.type==='Box'?values:values.filter(({value})=>value.gte(q1.minus(iqr))&&value.lte(q3.plus(iqr)))
    const minimum=(inliers[0]??values[0]).value, maximum=(inliers.at(-1)??values.at(-1))!.value
    const outliers=values.filter(({value})=>value.lt(minimum)||value.gt(maximum)).map(item=>item.value)
    const box={minimum,q1,median,q3,maximum,outliers}
    const row=new D(window.Ymax).minus(new D(window.Ymax).minus(window.Ymin).times(index+1).div(4))
    points=[...outliers.filter(x=>x.lt(minimum)),minimum,q1,median,q3,maximum,...outliers.filter(x=>x.gt(maximum))]
      .map((value,i)=>point(value,row,i))
    return {index,plot,points,box}
  }
  return {index,plot,points}
}

function padding(min:Decimal,max:Decimal): [Decimal,Decimal] {
  const margin=min.eq(max)?D.max(1,min.abs().times('.05')):max.minus(min).times('.05')
  return [min.minus(margin),max.plus(margin)]
}

export function zoomStatistics(stats:StatsState,window:WindowValues): WindowValues {
  const active=plotIndices(stats)
  if(!active.length) throw new CalcError('INVALID DIM',0)
  const points:Point[]=[]
  const histograms:WeightedValue[][]=[]
  const xs:Decimal[]=[]
  for (const index of active) {
    const plot=stats.plots[index]
    if (plot.type==='Histogram') {
      const values=plotData(stats,plot)
      histograms.push(values)
      xs.push(values[0].value,values.at(-1)!.value)
      continue
    }
    const series=buildStatPlot(stats,index,window)
    xs.push(...series.points.map(item=>item.x))
    if (!series.box) points.push(...series.points)
  }
  const min=D.min(...xs),max=D.max(...xs)
  let [left,right]=padding(min,max)
  let scale=new D(window.Xscl)
  const ys=points.map(item=>item.y)
  if (histograms.length) {
    const count=new D(1).plus(new D(Math.max(...histograms.map(data=>data.length))).ln().div(new D(2).ln())).floor()
    if (!min.eq(max)) {
      scale=max.minus(min).div(count)
      left=points.length?left:min
      right=points.length?right:max
    } else scale=new D(1)
    ys.push(zero,...histograms.flatMap(data=>histogram(data,left,scale,right).map(bar=>bar.count)))
  }
  const zoom={...window,Xmin:left.toString(),Xmax:right.toString(),Xscl:scale.toString()}
  if(ys.length) {
    const [bottom,top]=padding(D.min(...ys),D.max(...ys))
    Object.assign(zoom,{Ymin:bottom.toString(),Ymax:top.toString()})
  }
  return zoom
}
