import { matrixNames } from './matrix-catalog'
import { isProgramName,isStringLiteral,stringNames,unavailableProgramTokens } from './program-commands'
import { programFileTokens } from './program-file-tokens'
import { MAX_PROGRAM_LINES,MAX_PROGRAM_TOKENS } from './program-state'
import { baseLists } from './stats-state'
import { isDmsSecond,isListName,isToken } from './tokens'

const signature=[0x2a,0x2a,0x54,0x49,0x38,0x33,0x46,0x2a,0x1a,0x0a]
const dataOffset=55, newline=0x3f, maxSection=0xffff
export const MAX_PROGRAM_FILE_BYTES=dataOffset+maxSection+2
const prefixes=new Set([0x5c,0x5d,0x5e,0x60,0x61,0x62,0x63,0x7e,0xaa,0xbb,0xef])
const byCode=new Map<number,string>()
const byToken=new Map<string,{code:number;version:number}>()
const add=(code:number,token:string,version=0)=>{
  byCode.set(code,token)
  const before=byToken.get(token)
  if(!before||before.version>version)byToken.set(token,{code,version})
}
for(const [version,codes,tokens] of programFileTokens) {
  const labels=tokens.split('|')
  codes.split(' ').forEach((code,i)=>add(Number.parseInt(code,16),labels[i],version))
}
for(const token of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ')add(token.charCodeAt(0),token)
add(0x5b,'θ')
add(0x6221,'n')
matrixNames.forEach((token,i)=>add(0x5c00+i,token))
baseLists.forEach((token,i)=>add(0x5d00+i,token))
stringNames.forEach((token,i)=>add(0xaa00+i,token))
Array.from('1234567890').forEach((n,i)=>add(0x5e10+i,'Y'+n))
Array.from('123456').forEach((n,i)=>{
  add(0x5e20+i*2,'X'+n+'T');add(0x5e21+i*2,'Y'+n+'T');add(0x5e40+i,'r'+n)
})
for(const [i,token] of Array.from('uvw').entries())add(0x5e80+i,token)
Array.from('1234567890').forEach((n,i)=>{
  add(0x6000+i,'Pic'+n);add(0x6100+i,'GDB'+n);add(0xef50+i,'Image'+n,10)
})
const systemCodes=[
  'ZXscl','ZYscl','Xscl','Yscl','u(nMin)','v(nMin)',null,null,'Zu(nMin)','Zv(nMin)','Xmin','Xmax',
  'Ymin','Ymax','Tmin','Tmax','θmin','θmax','ZXmin','ZXmax','ZYmin','ZYmax','Zθmin','Zθmax','ZTmin','ZTmax',
  'TblStart','PlotStart','ZPlotStart','nMax','ZnMax','nMin','ZnMin','ΔTbl','Tstep','θstep','ZTstep','Zθstep',
  'ΔX','ΔY','XFact','YFact','TblInput',null,null,null,null,null,null,null,'w(nMin)','Zw(nMin)','PlotStep','ZPlotStep','Xres','ZXres','TraceStep',
]
systemCodes.forEach((name,i)=>{if(name)add(0x6300+i,name)})
const statCodes=['RegEQ','n','x̄','Σx','Σx²','Sx','σx','minX','maxX','minY','maxY','ȳ','Σy','Σy²','Sy','σy',
  'Σxy','r','Med','Q1','Q3','a','b','c','d','e','x₁','x₂','x₃','y₁','y₂','y₃',null,
  'p','z','t','χ²','F','df','p̂','p̂₁','p̂₂','x̄₁','Sx₁','n₁','x̄₂','Sx₂','n₂','Sxp','lower','upper','s','r²','R²',null,'SS','MS']
statCodes.forEach((name,i)=>{if(name)add(0x6201+i,'stat:'+name)})
for(const [i,letter] of Array.from('abcdefghijklmnopqrstuvwxyz').entries())add(0xbbb0+i+(i>=11?1:0),'text-char:'+letter,1)

export interface ProgramFile {
  name:string
  lines:string[][]
}

export class ProgramFileError extends Error {}
export function programErrorLines(message:string):string[] {
  return message.match(/\S.{0,35}(?=\s|$)|\S{1,36}/gu)??[message]
}
const malformed=(label:string):never=>{throw new ProgramFileError('Invalid .8xp file. '+label)}
const nameChar=(value:number)=>value===0x5b?'θ':String.fromCharCode(value)
const isNameChar=(code:number)=>code>=0x41&&code<=0x5b||code>=0x30&&code<=0x39
function checksum(bytes:Uint8Array):number {
  let sum=0
  for(const byte of bytes)sum+=byte
  return sum&0xffff
}
const hex=(value:number)=>'0x'+value.toString(16).toUpperCase().padStart(value>255?4:2,'0')

export function readProgramFile(bytes:Uint8Array):ProgramFile {
  if(bytes.length<70||bytes.length>MAX_PROGRAM_FILE_BYTES||signature.some((value,i)=>bytes[i]!==value))
    return malformed('The program header is missing or damaged.')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const word=(i:number)=>view.getUint16(i,true)
  const end=dataOffset+word(53)
  if(end+2!==bytes.length)return malformed('The file length does not match its header.')
  if(checksum(bytes.subarray(dataOffset,end))!==word(end))return malformed('The checksum does not match.')
  const headerSize=word(dataOffset)
  if(headerSize!==11&&headerSize!==13)return malformed('The variable header is unsupported.')
  const type=bytes[dataOffset+4],len=word(dataOffset+2),data=dataOffset+headerSize+4
  if(data+len!==end||len<2||word(data-2)!==len||word(data)!==len-2)
    return malformed('Expected one complete program variable.')
  if(type!==5&&type!==6)throw new ProgramFileError('Choose a TI-BASIC program file (.8xp).')
  const nameBytes=bytes.subarray(dataOffset+5,dataOffset+13)
  const padding=nameBytes.indexOf(0)
  if(padding>=0&&nameBytes.subarray(padding).some(Boolean))return malformed('The program name is damaged.')
  const name=Array.from(nameBytes.subarray(0,padding<0?8:padding),nameChar).join('')
  if(!isProgramName(name))return malformed('The program name is invalid.')
  const lines:string[][]=[[]],issues=new Map<number,Set<string>>()
  let inString=false
  const problem=(token:string)=>{
    const n=lines.length
    if(!issues.has(n))issues.set(n,new Set())
    issues.get(n)!.add(token)
  }
  for(let i=data+2;i<end;i++) {
    const byte=bytes[i]
    if(byte===newline) {
      if(lines.length>=MAX_PROGRAM_LINES)return malformed('The program has too many lines.')
      lines.push([]);inString=false;continue
    }
    let code=byte
    if(prefixes.has(byte)) {
      if(i+1>=end) {problem(hex(code)+' (incomplete)');break}
      code=(byte<<8)|bytes[++i]
    }
    let token=byCode.get(code)
    if(token==='"'&&(inString||!isDmsSecond(lines.at(-1)!,lines.at(-1)!.length)))inString=!inString
    if(!inString&&(token==='prgm'||token==='∟')) {
      const limit=token==='prgm'?8:5
      let name=''
      while(name.length<limit&&i+1<end&&isNameChar(bytes[i+1]))name+=nameChar(bytes[++i])
      if(name) {
        if(token==='prgm'&&isProgramName(name))token='prgm:'+name
        else if(token==='∟'&&isListName('∟'+name))token='∟'+name
        else {problem(hex(code)+' '+name);continue}
      }
    }
    if(!token||!isToken(token)||unavailableProgramTokens.has(token)||(!inString&&token.startsWith('text-char:'))) {
      problem(hex(code)+(token?' ('+token+')':''));continue
    }
    const line=lines.at(-1)!
    if(line.length>=MAX_PROGRAM_TOKENS)return malformed('Line '+lines.length+' exceeds the program editor limit.')
    line.push(token)
  }
  if(issues.size) {
    const items=Array.from(issues,([line,tokens])=>'Line '+line+': '+[...tokens].slice(0,3).join(', ')+
      (tokens.size>3?' and '+(tokens.size-3)+' more tokens':''))
    const summary=items.slice(0,50).join('. ')
    const remaining=items.length>50?' and '+(items.length-50)+' more affected lines.':''
    throw new ProgramFileError('Unsupported program tokens. '+summary+remaining)
  }
  return {name,lines}
}

export function writeProgramFile({name,lines}:ProgramFile):Uint8Array<ArrayBuffer> {
  if(!isProgramName(name))throw new ProgramFileError('The program name is invalid.')
  if(!lines.length||lines.length>MAX_PROGRAM_LINES)throw new ProgramFileError('The program has an invalid number of lines.')
  const data:number[]=[]
  let version=0
  let clock=false
  function emit(token:string,line:number):void {
    const encoded=byToken.get(token)
    if(!encoded||unavailableProgramTokens.has(token))
      throw new ProgramFileError('Line '+line+': cannot export token '+JSON.stringify(token)+'.')
    version=Math.max(version,encoded.version)
    if(encoded.code>=0xef00&&encoded.code<=0xef10&&encoded.code!==0xef05&&encoded.code!==0xef06)clock=true
    if(encoded.code>255)data.push(encoded.code>>8)
    data.push(encoded.code&255)
  }
  for(const [index,line] of lines.entries()) {
    const lineNo=index+1
    if(line.length>MAX_PROGRAM_TOKENS)throw new ProgramFileError('Line '+lineNo+' exceeds the program editor limit.')
    if(index)data.push(newline)
    for(const token of line) {
      if(token.startsWith('prgm:')&&isProgramName(token.slice(5))) {
        emit('prgm',lineNo)
        for(const char of token.slice(5))emit(char,lineNo)
      } else if(token.startsWith('∟')&&isListName(token)) {
        emit('∟',lineNo)
        for(const char of token.slice(1))emit(char,lineNo)
      } else if(isStringLiteral(token)) {
        emit('"',lineNo)
        for(const char of token.slice(7))emit(/^[a-z]$/u.test(char)?'text-char:'+char:char,lineNo)
        emit('"',lineNo)
      } else emit(token,lineNo)
    }
    if(data.length+19>maxSection)throw new ProgramFileError('The program is too large to export as .8xp.')
  }
  const sectionLength=data.length+19
  const bytes=new Uint8Array(dataOffset+sectionLength+2)
  const view=new DataView(bytes.buffer)
  const word=(offset:number,value:number)=>view.setUint16(offset,value,true)
  bytes.set(signature)
  bytes[10]=0x13
  bytes.set(new TextEncoder().encode('Graphing Calc 84'),11)
  word(53,sectionLength)
  word(55,13)
  word(57,data.length+2)
  bytes[59]=5
  bytes.set(Array.from(name,char=>char==='θ'?0x5b:char.charCodeAt(0)),60)
  bytes[68]=version+(clock?0x20:0)
  word(70,data.length+2)
  word(72,data.length)
  bytes.set(data,74)
  word(bytes.length-2,checksum(bytes.subarray(dataOffset,bytes.length-2)))
  return bytes
}
