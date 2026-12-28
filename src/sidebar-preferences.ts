export type SidebarSections={inbox:boolean;tags:boolean;pinned:boolean;tasks:boolean};
export const sidebarKey='defter-sidebar-sections';
export function readSidebar():SidebarSections{
  try{const value=JSON.parse(localStorage.getItem(sidebarKey)??'{}');return {inbox:value?.version===2&&value.inbox===true,tags:value?.version===2&&value.tags===true,pinned:value?.pinned!==false,tasks:value?.tasks!==false};}
  catch{return {inbox:false,tags:false,pinned:true,tasks:true};}
}
export function saveSidebar(value:SidebarSections){
  try{localStorage.setItem(sidebarKey,JSON.stringify({...value,version:2}));return true;}catch{return false;}
}
