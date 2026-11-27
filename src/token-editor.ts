import { newTemplate, templateSpan, verticalTemplateMove, type Template } from './templates'

export type EditKey={token?:string;template?:Template;prefix?:string[]}
export interface TokenEditor {draft:string[];cursor:number}

export function editTokens(draft:readonly string[],cursor:number,id:string,key:EditKey={},allowStore=false):TokenEditor|undefined {
  const next=[...draft]
  if(id==='up'||id==='down') {
    const position=verticalTemplateMove(draft,cursor,id==='up'?-1:1)
    return position===undefined?undefined:{draft:next,cursor:position}
  }
  if(id==='left'||id==='right') return {draft:next,cursor:Math.max(0,Math.min(draft.length,cursor+(id==='left'?-1:1)))}
  if(id==='clear')return {draft:[],cursor:0}
  if(id==='delete') {
    const span=templateSpan(draft,cursor)
    if(span) {next.splice(span.start,span.end-span.start+1);return {draft:next,cursor:span.start}}
    next.splice(cursor,1)
    return {draft:next,cursor}
  }
  if(key.template) {
    const prefix=key.prefix??[]
    next.splice(cursor,0,...prefix,...newTemplate(key.template))
    return {draft:next,cursor:cursor+prefix.length+1}
  }
  if(!key.token||(!allowStore&&key.token==='→'))return undefined
  next.splice(cursor,0,key.token)
  return {draft:next,cursor:cursor+1}
}
