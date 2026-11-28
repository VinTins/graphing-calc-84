import { formatAnswer } from './format'
import type { WindowValues } from './graph-state'
import { menuLabel } from './menus'
import type { Modes } from './modes'
import { D } from './numbers'
import { drawCaretBar, drawScreenTabs, drawSelection, screenPalette, setScreenFont } from './screen-theme'
import { hasStatDraw, visibleStatFields } from './stat-commands'
import { scatterData } from './stat-plots'
import { plotItems, plotRows, pointTokens, statMenuItems, statTabs, storedNames } from './stats-controller'
import type { StatsState } from './stats-state'
import { inputText } from './tokens'

export function statsStatus(stats:StatsState):string {
  const {view}=stats
  if(view.panel==='menu') return 'STAT '+(statMenuItems[view.tab][view.row]??'')
  if(view.panel==='plotMenu') return 'STAT PLOT '+(plotItems[view.row]??'')
  if(view.panel==='plot') return 'Plot'+(view.column+1)+' '+(stats.plots[view.column]?plotRows(stats.plots[view.column])[view.row]?.join(' ')??'':'')
  if(view.panel==='edit') {
    const name=stats.columns[view.column]
    return (name??'Name')+(view.row<0?'':'('+String(view.row+1)+')')+' '+(view.draft?inputText(view.draft):stats.lists[name]?.[view.row]??'')
  }
  if(view.panel==='result') return stats.result?.title+' '+stats.result?.values.map(value=>value.join('=')).join(' ')
  if(view.panel==='names') return 'LIST '+(storedNames(stats)[view.row]??'')
  if(view.panel==='fit'&&view.command==='Select') return view.fields[2]?'Right Bound?':'Left Bound?'
  if(view.panel==='fit') return 'Drop points '+view.command+' '+inputText(view.fields[2]??[])+' '+inputText(view.fields[3]??[])
  if(view.panel==='form') {
    const visible=visibleStatFields(view.command,view.fields)
    const current=visible[view.row]
    return view.command+' '+(current?current.field.label+' '+inputText(view.fields[current.index]??[]):view.row===visible.length?'Calculate':'Draw')
  }
  return view.command
}

export class StatsDisplay {
  private get palette() { return screenPalette(this.ctx) }

  constructor(private readonly ctx:CanvasRenderingContext2D) {}

  private label(content:string,x:number,y:number,size=14,color=this.palette.text,max=290):void {
    setScreenFont(this.ctx, size)
    this.ctx.fillStyle=color
    this.ctx.fillText(content,x,y,max)
  }

  private highlight(x:number,y:number,width:number,height=18):void {
    drawSelection(this.ctx,x,y,width,height)
  }

  private header(title:string):void {
    this.label(title,15,21,12,this.palette.accent)
    this.ctx.fillStyle=this.palette.rule
    this.ctx.fillRect(15,31,290,1)
  }

  private rows(rows:readonly [string,string][],selected:number):void {
    const start=Math.max(0,selected-8)
    rows.slice(start,start+9).forEach(([label,value],i)=>{
      const y=52+i*21
      if(i+start===selected) this.highlight(11,y-14,298)
      if(value) {
        this.label(label,15,y,14,this.palette.text,112)
        this.label(value,135,y,14,i+start===selected?this.palette.result:this.palette.accent,169)
      } else this.label(label,15,y)
    })
  }

  private editor(stats:StatsState,modes:Modes):void {
    const {view,columns,lists}=stats
    const left=Math.max(0,view.column-2)
    const start=Math.max(0,view.row-6)
    const size=Math.min(3,columns.length-left+1)
    this.header('STAT EDIT')
    for(let i=0;i<size;i++) {
      const index=left+i,name=columns[index], x=15+i*98
      const isColumn=index===view.column
      if(isColumn&&view.row===-1) this.highlight(x-4,37,96)
      this.label(name??'NAME',x,51,13,this.palette.accent,90)
      for(let j=0;j<7;j++) {
        const row=start+j,y=72+18*j
        if(isColumn&&view.row===row) this.highlight(x-4,y-13,96)
        const value=lists[name]?.[row]
        if(value!==undefined) this.label(formatAnswer(value,modes),x,y,13,this.palette.text,90)
        else if(row===(lists[name]?.length??0)&&name) this.label('—',x,y,13,
          isColumn&&view.row===row?this.palette.input:this.palette.muted,90)
      }
    }
    this.ctx.fillStyle=this.palette.rule
    this.ctx.fillRect(15,189,290,1)
    const name=columns[view.column]
    const prefix=view.row===-1?'Name':(name??'')+'('+(view.row+1)+')'
    const tokens=view.draft
    const value=tokens?inputText(tokens):lists[name]?.[view.row]??''
    this.label(prefix+'='+value,15,214,14,this.palette.accent)
    if(tokens) drawCaretBar(this.ctx,Math.min(297,15+this.ctx.measureText(prefix+'='+inputText(tokens.slice(0,view.cursor))).width),214,14)
  }

  private selectPlot(stats:StatsState):void {
    const {view}=stats
    this.header('SELECT POINTS')
    let points:[string,string][]
    try {points=scatterData(stats,view.column).sort((a,b)=>new D(a[0]).cmp(b[0]))} catch {return}
    const lowX=D.min(...points.map(([x])=>x)),highX=D.max(...points.map(([x])=>x))
    const lowY=D.min(...points.map(([,y])=>y)),highY=D.max(...points.map(([,y])=>y))
    const sx=D.max('1e-99',highX.minus(lowX)),sy=D.max('1e-99',highY.minus(lowY))
    points.forEach(([xd,yd],i)=>{
      const x=25+new D(xd).minus(lowX).div(sx).toNumber()*267
      const y=189-new D(yd).minus(lowY).div(sy).toNumber()*139
      this.ctx.strokeStyle=i===view.row?this.palette.marker:this.palette.accent
      this.ctx.strokeRect(x-3,y-3,6,6)
    })
    this.label(statsStatus(stats),15,223,14,this.palette.accent)
  }

  private interactivePlot(stats:StatsState,window:WindowValues):void {
    const {view}=stats
    this.header(view.command)
    const read=(tokens:readonly string[])=>new D(tokens.map(token=>token==='neg'?'-':token==='EE'?'e':token).join(''))
    const left=new D(window.Xmin),right=new D(window.Xmax),bottom=new D(window.Ymin),top=new D(window.Ymax)
    const x=(value:InstanceType<typeof D>)=>17+value.minus(left).div(right.minus(left)).toNumber()*287
    const py=(value:InstanceType<typeof D>)=>192-value.minus(bottom).div(top.minus(bottom)).toNumber()*148
    const ctx=this.ctx
    ctx.save()
    ctx.beginPath();ctx.rect(17,44,287,148);ctx.clip()
    ctx.strokeStyle=this.palette.axis
    ctx.beginPath();ctx.moveTo(17,py(new D(0)));ctx.lineTo(304,py(new D(0)));ctx.moveTo(x(new D(0)),44);ctx.lineTo(x(new D(0)),192);ctx.stroke()
    const [,,cursorX,cursorY,valuesX,valuesY]=view.fields
    const dataX=pointTokens(valuesX??[]).map(read),dataY=pointTokens(valuesY??[]).map(read)
    ctx.strokeStyle=this.palette.accent
    dataX.forEach((value,index)=>ctx.strokeRect(x(value)-2,py(dataY[index])-2,4,4))
    const px=x(read(cursorX)), cy=py(read(cursorY))
    ctx.strokeStyle=this.palette.marker
    ctx.beginPath();ctx.moveTo(px-5,cy);ctx.lineTo(px+5,cy);ctx.moveTo(px,cy-5);ctx.lineTo(px,cy+5);ctx.stroke()
    ctx.restore()
    this.label('X='+inputText(cursorX)+'  Y='+inputText(cursorY),15,211,12,this.palette.accent)
    this.label('ENTER to drop a point'+(view.command==='Manual-Fit'?'':'  ·  CLEAR to fit'),15,230,11,this.palette.muted)
  }

  paint(stats:StatsState,modes:Modes,window:WindowValues):void {
    const {view}=stats
    if(view.panel==='edit') {this.editor(stats,modes);return}
    if(view.panel==='fit'&&view.command==='Select') {this.selectPlot(stats);return}
    if(view.panel==='fit') {this.interactivePlot(stats,window);return}
    if(view.panel==='menu') {
      drawScreenTabs(this.ctx,statTabs,view.tab)
      this.ctx.fillStyle=this.palette.rule
      this.ctx.fillRect(15,31,290,1)
      this.rows(statMenuItems[view.tab].map((name,i)=>[menuLabel(i)+':'+name,'']),view.row)
    } else if(view.panel==='plotMenu') {
      this.header('STAT PLOT')
      this.rows(plotItems.map((name,i)=>[menuLabel(i)+':'+name,i<3?stats.plots[i].enabled?'On':'Off':'']),view.row)
    } else if(view.panel==='plot') {
      const plot=stats.plots[view.column]
      if(!plot)return
      this.header('Plot'+(view.column+1))
      this.rows(plotRows(plot),view.row)
      this.ctx.fillStyle=this.palette.curves[plot.color]
      this.ctx.fillRect(216,147,62,4)
    } else if(view.panel==='names') {
      this.header('LIST NAMES')
      this.rows(storedNames(stats).map((name,i)=>[menuLabel(i)+':'+name,'']),view.row)
    } else if(view.panel==='result') {
      this.header(stats.result?.title??view.command)
      this.rows(stats.result?.values.map(([key,value])=>[key,formatAnswer(value,modes)])??[],view.row)
    } else {
      this.header(view.command)
      const fields=visibleStatFields(view.command,view.fields)
      const rows=fields.map(({field,index}):[string,string]=>[field.label,inputText(view.fields[index]??[])||'—'])
      rows.push([view.tab===1&&['Manual-Fit','QuickPlot & Fit-EQ'].includes(view.command)?'Plot':'Calculate',''])
      if(hasStatDraw(view.command))rows.push(['Draw',''])
      this.rows(rows,view.row)
    }
  }
}
