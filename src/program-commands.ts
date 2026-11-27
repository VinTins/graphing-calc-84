export const controlCommands=['If','Then','Else','For(','While','Repeat','End','Pause','Lbl','Goto','IS>(','DS<(',
  'Menu(','prgm','Return','Stop','DelVar','GraphStyle(','GraphColor(','OpenLib(','ExecLib('] as const
export const ioCommands=['Input','Prompt','Disp','DispGraph','DispTable','Output(','getKey','ClrHome','ClrTable',
  'GetCalc(','Get(','Send(','eval('] as const
export const colorCommands=['BLUE','RED','BLACK','MAGENTA','GREEN','ORANGE','BROWN','NAVY','LTBLUE','YELLOW',
  'WHITE','LTGRAY','MEDGRAY','GRAY','DARKGRAY'] as const
export const drawCommands=['ClrDraw','Line(','Horizontal','Vertical','Tangent(','DrawF','DrawInv','Shade(','Circle(','Text(','Pen'] as const
export const pointCommands=['Pt-On(','Pt-Off(','Pt-Change(','Pxl-On(','Pxl-Off(','Pxl-Change(','pxl-Test('] as const
export const drawStoreCommands=['StoPic','RclPic','StoGDB','RclGDB','BackgroundOn','BackgroundOff'] as const
export const stringCommands=['length(','sub(','inString(','expr(','Equ►String(','String►Equ('] as const
export const stringNames=Array.from('1234567890',n=>'Str'+n)
export const unavailableProgramTokens=new Set<string>(['Get(','GetCalc(','Send(','OpenLib(','ExecLib(','Pen',
  'StoGDB','RclGDB','BackgroundOn','BackgroundOff'])
export const programCommandTokens=[...controlCommands,...ioCommands,...colorCommands,...drawCommands,...pointCommands,...drawStoreCommands,
  ...stringCommands,...stringNames,'Wait','Trace','AxesOn','AxesOff','PlotsOn','PlotsOff','FnOn','FnOff'] as const
export const isProgramName=(value:unknown):value is string=>typeof value==='string'&&/^[A-Zθ][A-Zθ0-9]{0,7}$/u.test(value)
export const isProgramCall=(value:string|undefined):boolean=>!!value&&value.startsWith('prgm:')&&isProgramName(value.slice(5))
export const isStringName=(value:string|undefined):value is string=>!!value&&/^Str[0-9]$/u.test(value)
export const stringLimit=999
export const stringLiteralToken=(value:string):string=>'string:'+value
export const isStringLiteral=(token:string|undefined):token is `string:${string}`=>typeof token==='string'&&token.startsWith('string:')&&token.length<=stringLimit+7

const spaced=new Set(['If','While','Repeat','Pause','Wait','Lbl','Goto','Input','Prompt','Disp','DelVar',
  'Horizontal','Vertical','DrawF','DrawInv','StoPic','RclPic','StoGDB','RclGDB','BackgroundOn'])
export function programGlyph(token:string):string|undefined {
  if(isStringLiteral(token))return '"'+token.slice(7)+'"'
  if(isProgramCall(token))return 'prgm'+token.slice(5)
  if(token==='prgm')return 'prgm'
  if(spaced.has(token))return token+' '
}
