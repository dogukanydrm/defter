export type TaskRepeat='daily'|'weekly'|null;
// Advance from the occurrence, never from a device's wall clock. Concurrent
// offline completions of the same occurrence therefore produce the same date.
export function completedTask(attrs:Record<string,any>,checked:boolean){
 if(!attrs.checked&&checked&&attrs.repeat&&attrs.dueAt){
  const interval=attrs.repeat==='daily'?86400000:604800000;
  const dueAt=attrs.dueAt+interval;
  if(dueAt>253402300799000)return {...attrs,checked:true,repeat:null};
  return {...attrs,...(attrs.snoozedUntil!=null?{snoozedUntil:null}:{}),checked:false,dueAt,remindAt:attrs.remindAt==null?null:attrs.remindAt+interval};
 }
 return {...attrs,...(checked&&attrs.snoozedUntil!=null?{snoozedUntil:null}:{}),checked};
}
