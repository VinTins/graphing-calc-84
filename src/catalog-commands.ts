import type { GraphFormat } from './graph-state'
import type { Modes } from './modes'

export const modeCommands:Readonly<Record<string,Partial<Modes>>>={
  Radian:{angle:'RADIAN'},Degree:{angle:'DEGREE'},Normal:{notation:'NORMAL'},Sci:{notation:'SCI'},
  Eng:{notation:'ENG'},Float:{digits:'FLOAT'},Func:{graph:'FUNC'},Param:{graph:'PAR'},
  Polar:{graph:'POL'},Seq:{graph:'SEQ'},Thick:{style:'THICK'},'Dot-Thick':{style:'DOT-THICK'},
  Thin:{style:'THIN'},'Dot-Thin':{style:'DOT-THIN'},Sequential:{plot:'SEQUENTIAL'},Simul:{plot:'SIMUL'},
  'a+bi':{complex:'a+bi'},'re^θi':{complex:'re^(θi)'},Real:{complex:'REAL'},
  Full:{split:'FULL'},Horiz:{split:'HORIZONTAL'},'G-T':{split:'GRAPH-TABLE'},
  MATHPRINT:{entry:'MATHPRINT',entryExplicit:true},CLASSIC:{entry:'CLASSIC',entryExplicit:true},
  'AUTO Answer':{answer:'AUTO'},'DEC Answers':{answer:'DEC'},'FRAC Answers':{answer:'FRAC-APPROX'},
  DiagnosticOn:{diagnostics:'ON'},DiagnosticOff:{diagnostics:'OFF'},
  'STATWIZARD ON':{wizards:'ON'},'STATWIZARD OFF':{wizards:'OFF'},
}
export const formatCommands:Readonly<Record<string,Partial<GraphFormat>>>={
  PolarGC:{coordinates:'PolarGC'},RectGC:{coordinates:'RectGC'},CoordOn:{coordVisible:'CoordOn'},CoordOff:{coordVisible:'CoordOff'},
  GridOff:{grid:'GridOff'},GridDot:{grid:'GridDot'},GridLine:{grid:'GridLine'},LabelOn:{labels:'LabelOn'},LabelOff:{labels:'LabelOff'},
  ExprOn:{expressions:'ExprOn'},ExprOff:{expressions:'ExprOff'},DetectAsymOn:{asymptotes:'On'},DetectAsymOff:{asymptotes:'Off'},
  Time:{sequence:'Time'},Web:{sequence:'Web'},uvAxes:{sequence:'uv'},vwAxes:{sequence:'vw'},uwAxes:{sequence:'uw'},
}
export const clockValues=['getDate','getTime','getDtFmt','getTmFmt','startTmr','isClockOn','checkTmr(','timeCnv(','dayOfWk('] as const
export const clockTextValues=['getDtStr(','getTmStr('] as const
export const clockSetters=['setDate(','setTime(','setDtFmt(','setTmFmt(','ClockOn','ClockOff'] as const
export const graphSetupCommands=['AxesOn','AxesOff','FnOn','FnOff','PlotsOn','PlotsOff','GraphStyle(','GraphColor(','BorderColor',
  'IndpntAuto','IndpntAsk','DependAuto','DependAsk','SEQ(n)','SEQ(n+1)','SEQ(n+2)','Plot1(','Plot2(','Plot3('] as const
export const plotTypesCommands=['Boxplot','ModBoxplot','NormProbPlot','Histogram','xyLine','Scatter'] as const
export const catalogZooms=['ZBox','Zoom In','Zoom Out','ZDecimal','ZSquare','ZStandard','ZTrig','ZInteger','ZoomStat','ZoomFit',
  'ZPrevious','ZoomSto','ZoomRcl','ZQuadrant1','ZFrac1/2','ZFrac1/3','ZFrac1/4','ZFrac1/5','ZFrac1/8','ZFrac1/10'] as const
export const remainingInstructions=[
  ...Object.keys(modeCommands),...Object.keys(formatCommands),...clockSetters,...graphSetupCommands,
  'Fix','Clear Entries','ClrAllLists','GarbageCollect','Archive','UnArchive','SetUpEditor',
]
export const extraCatalogTokens=[...remainingInstructions,...clockValues,...clockTextValues,...plotTypesCommands,...catalogZooms,'toString(']
