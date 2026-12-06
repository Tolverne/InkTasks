export function markingShortcut(e:{key:string;ctrlKey:boolean;metaKey:boolean;altKey:boolean;shiftKey:boolean;isComposing?:boolean;repeat?:boolean}):"saveNext"|"previous"|"next"|undefined{
  if(e.isComposing||e.repeat)return;
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key==="Enter")return "saveNext";
  if(e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey){
    if(e.key==="ArrowLeft")return "previous";
    if(e.key==="ArrowRight")return "next";
  }
}
