import { app,pages } from "@microsoft/teams-js";

export type HostState = {kind:"browser"|"teams"|"unavailable";theme:"default"|"dark"|"contrast";configurationReady:boolean};
const themeOf=(theme:string|undefined):HostState["theme"]=>theme==="dark"?"dark":theme==="contrast"?"contrast":"default";
const isConfig=()=>new URLSearchParams(location.search).get("mode")==="config";
let started:Promise<HostState>|undefined;
let listener:((state:HostState)=>void)|undefined;
let state:HostState={kind:"browser",theme:"default",configurationReady:false};
const publish=(next:HostState)=>{state=next;listener?.(next);return next;};
/** Read only theme and host capability. No user, class IDs or tokens are stored or logged. */
export function connectHost(onChange:(state:HostState)=>void):()=>void {
  listener=onChange;
  if(!started)started=(async()=>{
    try{
      await app.initialize();
      const context=await app.getContext();
      let ready=false;
      if(isConfig()&&pages.config.isSupported()){
        pages.config.registerOnSaveHandler(event=>{
          const base=new URL("./",location.href).href;
          void pages.config.setConfig({entityId:"ink-tasks-classroom",suggestedDisplayName:"Ink Tasks",contentUrl:base,websiteUrl:base})
            .then(()=>event.notifySuccess(),()=>event.notifyFailure("Could not configure Ink Tasks. Try again."));
        });
        pages.config.setValidityState(true);ready=true;
      }
      const next=publish({kind:"teams",theme:themeOf(context.app.theme),configurationReady:ready});
      app.registerOnThemeChangeHandler(theme=>publish({...state,theme:themeOf(theme)}));
      return next;
    }catch{
      return publish({kind:window.parent===window&&!isConfig()?"browser":"unavailable",theme:"default",configurationReady:false});
    }
  })();
  else void started.then(()=>listener?.(state));
  return()=>{if(listener===onChange)listener=undefined;};
}
