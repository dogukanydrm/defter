import {Fragment} from 'react';
export const foldSearch=(text:string)=>text.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i');
export type Match={from:number;to:number};
export function searchMatches(text:string,query:string,limit=1000):Match[]{
  const needle=foldSearch(query.trim());if(!needle)return [];
  let folded='',offset=0;const starts:number[]=[],ends:number[]=[];
  // ASCII runs have one-to-one offsets and need no per-character locale work.
  // Non-ASCII code points retain the original folding/offset semantics.
  for(const part of text.matchAll(/[\x00-\x7f]+|[^\x00-\x7f]/gu)){
    const chunk=part[0],ascii=chunk.charCodeAt(0)<128;
    const value=ascii?chunk.toLowerCase():foldSearch(chunk);
    for(let i=0;i<value.length;i++){starts.push(ascii?offset+i:offset);ends.push(ascii?offset+i+1:offset+chunk.length);}
    folded+=value;offset+=chunk.length;
  }
  const matches:Match[]=[];let at=folded.indexOf(needle);
  while(at!==-1&&matches.length<limit){matches.push({from:starts[at],to:ends[at+needle.length-1]});at=folded.indexOf(needle,at+needle.length);}
  return matches;
}
export function searchSnippet(text:string,query:string){
  if(!query.trim()){const value=text.trim();let end=Math.min(value.length,240);if(end<value.length&&/[\uD800-\uDBFF]/.test(value[end-1]))end--;return value.slice(0,end)+(end<value.length?'…':'');}
  const first=searchMatches(text,query,1)[0];let start=Math.max(0,(first?.from??0)-40);
  // Do not cut an emoji's UTF-16 pair in half.
  if(start&&/[\uDC00-\uDFFF]/.test(text[start]))start--;
  const end=Math.min(text.length,Math.max(start+150,(first?.to??0)+40));
  return `${start?'…':''}${text.slice(start,end)}${end<text.length?'…':''}`;
}
export function SearchHighlight({text,query}:{text:string;query:string}){
  const matches=searchMatches(text,query);let end=0;
  return <>{matches.map((m,i)=>{const before=text.slice(end,m.from);end=m.to;return <Fragment key={i}>{before}<mark className="search-match">{text.slice(m.from,m.to)}</mark></Fragment>;})}{text.slice(end)}</>;
}
