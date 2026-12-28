export type Appearance = {mode:'system'|'light'|'dark'; palette:'sage'|'sand'|'blue'|'rose'; centered:boolean};
const key='defter-appearance';
export function readAppearance(): Appearance {
  try {
    const value=JSON.parse(localStorage.getItem(key) ?? '{}');
    return {mode:['system','light','dark'].includes(value?.mode)?value.mode:'system',
      centered:value?.centered!==false,palette:['sage','sand','blue','rose'].includes(value?.palette)?value.palette:'sage'};
  } catch { return {mode:'system',palette:'sage',centered:true}; }
}
export function applyAppearance(value:Appearance) {
  const dark=value.mode==='dark'||value.mode==='system'&&matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.mode=dark?'dark':'light';
  document.documentElement.dataset.palette=value.palette;
  document.documentElement.dataset.centered=String(value.centered);
  document.documentElement.style.colorScheme=dark?'dark':'light';
  const color=getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',color);
}
export function saveAppearance(value:Appearance) {
  applyAppearance(value);
  try {localStorage.setItem(key,JSON.stringify(value));return true;} catch {return false;}
}
applyAppearance(readAppearance());
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>applyAppearance(readAppearance()));
window.addEventListener('storage',e=>{if(e.key===key||e.key===null)applyAppearance(readAppearance());});
