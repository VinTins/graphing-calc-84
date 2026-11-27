import { distributionFields } from './distributions'
import { statFields } from './stat-commands'
import { calcItems,testItems } from './stat-catalog'

const signatures:Readonly<Record<string,string>>={
  'Line(':'x1,y1,x2,y2[,on,color]', 'Circle(':'x,y,r[,color,style]', 'Text(':'row,column,value[,value…]',
  'TextColor(':'[color]', 'Tangent(':'expression,x[,color,style]', 'Shade(':'lower,upper[,left,right,pattern,resolution,color]',
  'sqrt(':'value', 'fnInt(':'expression,variable,lower,upper[,tolerance]', 'nDeriv(':'expression,variable,value[,step]',
  'fMin(':'expression,variable,lower,upper[,tolerance]', 'fMax(':'expression,variable,lower,upper[,tolerance]',
  'randInt(':'lower,upper[,count]', 'randNorm(':'mean,sd[,count]', 'randBin(':'trials,p[,count]',
  'seq(':'expression,variable,start,end[,step]', 'piecewise(':'value,condition[,value,condition…]',
  'logBASE(':'value,base', 'remainder(':'dividend,divisor', 'round(':'value[,digits]', 'Output(':'row,column,value',
  'For(':'variable,start,end[,step]', 'Menu(':'title,item,label[,item,label…]', 'Pause':'[value[,seconds]]',
  'Disp':'[value[,value…]]','Wait':'seconds','Input':'[prompt,]variable','Prompt':'variable[,variable…]',
  'npv(':'interest,initial,cash flows[,frequencies]','irr(':'initial,cash flows[,frequencies]',
  'dbd(':'start date,end date','bal(':'payment[,digits]', 'ΣPrn(':'first,last[,digits]','ΣInt(':'first,last[,digits]',
  '►Eff(':'nominal rate,periods','►Nom(':'effective rate,periods',
  'sub(':'string,start,length','inString(':'string,search[,start]','length(':'string','expr(':'string',
  'toString(':'value[,format]','getDtStr(':'format 1–3','getTmStr(':'12 or 24','checkTmr(':'start time',
  'timeCnv(':'seconds','setDate(':'year,month,day','setTime(':'hour,minute,second','dayOfWk(':'year,month,day',
  'setDtFmt(':'format 1–3','setTmFmt(':'12 or 24','GraphColor(':'function,color','GraphStyle(':'function,style',
}
const tvmArgs:Readonly<Record<string,string>>={
  tvm_N:'I%,PV,PMT,FV', 'tvm_I%':'N,PV,PMT,FV', tvm_PV:'N,I%,PMT,FV',
  tvm_Pmt:'N,I%,PV,FV',tvm_FV:'N,I%,PV,PMT',
}

export function catalogSyntax(token:string,label:string):string {
  if(label!==token&&token==='Numeric Solver')return 'Enter an equation in Numeric Solver.'
  if([...(calcItems as readonly string[]),...testItems].includes(token))
    return statFields(token).map(field=>field.label).join(', ')||'No arguments required.'
  if(Object.hasOwn(tvmArgs,token))return token+'[('+tvmArgs[token]+',P/Y,C/Y)]'
  const dist=token.endsWith('(')?distributionFields[token.slice(0,-1) as keyof typeof distributionFields]:undefined
  const signature=signatures[token]??dist?.join(', ')
  if(label.endsWith('('))return label+(signature??'value')+')'
  return signature?label+' '+signature:'No arguments required.'
}
