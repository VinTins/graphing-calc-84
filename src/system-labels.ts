export const windowVariables=[
  ['Xmin','Xmax','Xscl','Ymin','Ymax','Yscl','Xres','ΔX','ΔY','TraceStep'],
  ['Tmin','Tmax','Tstep','θmin','θmax','θstep'],
  ['nMin','nMax','PlotStart','PlotStep','u(nMin)','v(nMin)','w(nMin)'],
] as const
export const zoomVariables=[
  ['ZXmin','ZXmax','ZXscl','ZYmin','ZYmax','ZYscl','ZXres','XFact','YFact'],
  ['ZTmin','ZTmax','ZTstep','Zθmin','Zθmax','Zθstep'],
  ['ZnMin','ZnMax','ZPlotStart','ZPlotStep','Zu(nMin)','Zv(nMin)','Zw(nMin)'],
] as const
export const tableVariables=['TblStart','ΔTbl','TblInput'] as const
export const statsVariables=[
  ['n','x̄','Sx','σx','minX','maxX','Q1','Med','Q3','ȳ','Sy','σy','minY','maxY'],
  ['Σx','Σx²','Σy','Σy²','Σxy'],
  ['RegEQ','a','b','c','d','e','r','r²','R²'],
  ['p','z','t','χ²','F','df','s','lower','upper','p̂','p̂₁','p̂₂','x̄₁','Sx₁','n₁','x̄₂','Sx₂','n₂','Sxp','SS','MS'],
  ['x₁','x₂','x₃','y₁','y₂','y₃'],
] as const

const values=new Set<string>([
  ...windowVariables.flat(),...zoomVariables.flat(),...tableVariables,
  ...statsVariables.flat().map(name=>'stat:'+name),
])
export const isSystemValue=(name:string|undefined):boolean=>name!==undefined&&values.has(name)
export const isGraphObject=(name:string|undefined):boolean=>!!name&&/^(?:Pic|GDB|Image)\d$/u.test(name)
