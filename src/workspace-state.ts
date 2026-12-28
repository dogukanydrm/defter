// This browser's workspace follows its single-owner local database. No note
// content, credentials, or sync mutations belong in these optional preferences.
const key='defter-workspace-v1';
type Position={content:number;paper:number};
type Workspace={selected:string|null;collapsed:string[];positions:[string,Position][]};
const validId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=128;
const offset=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.min(value,1e8):0;
export function readWorkspace():Workspace{
  try{
    const raw=JSON.parse(localStorage.getItem(key)??'null');
    return {
      selected:validId(raw?.selected)?raw.selected:null,
      collapsed:Array.isArray(raw?.collapsed)?raw.collapsed.filter(validId).slice(-200):[],
      positions:Array.isArray(raw?.positions)?raw.positions.filter((row:unknown)=>Array.isArray(row)&&validId(row[0])&&row[1]&&typeof row[1]==='object').slice(-100).map(([id,p]:[string,Position])=>[id,{content:offset(p.content),paper:offset(p.paper)}]):[],
    };
  }catch{return {selected:null,collapsed:[],positions:[]};}
}
export function saveWorkspace(patch:Partial<Workspace>){
  try{localStorage.setItem(key,JSON.stringify({...readWorkspace(),...patch}));}catch{/* Storage restrictions must never prevent writing notes. */}
}
export function savePosition(id:string,position:Position){
  const positions=readWorkspace().positions.filter(([noteId])=>noteId!==id);
  positions.push([id,position]);saveWorkspace({positions:positions.slice(-100)});
}
