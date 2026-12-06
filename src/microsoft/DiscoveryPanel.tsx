import {useEffect,useRef,useState} from "react";
import type {HostState} from "../teams/host.ts";
import {parseMicrosoftConfig} from "./config.ts";
import type {MicrosoftConfig} from "./config.ts";
import {GraphClient,GraphError} from "./graph.ts";
import {graphDiscovery} from "./discovery.ts";
import type {Discovery} from "./discovery.ts";
import type {DiscoverySession} from "./identity.ts";
import {mockDiscovery} from "./mock.ts";
import type {MockScenario} from "./mock.ts";

function safeError(e:unknown){
  if(e instanceof GraphError)return e.message+(e.status===429&&e.retryAfter&&/^\d+$/.test(e.retryAfter)?" Retry after "+e.retryAfter+" seconds.":"");
  // Never display raw MSAL/network errors, which may contain account identifiers.
  return "Discovery failed. Check the test tenant, account, consent and host configuration; reconnect to retry.";
}
export function DiscoveryPanel({host,live=false}:{host:HostState|undefined;live?:boolean}){
  const [scenario,setScenario]=useState<MockScenario>("teacher"),[result,setResult]=useState<Discovery>(),[error,setError]=useState(""),[busy,setBusy]=useState(false),[selected,setSelected]=useState("");
  const session=useRef<DiscoverySession|undefined>(undefined),controller=useRef<AbortController|undefined>(undefined),mounted=useRef(true);
  let config:MicrosoftConfig|undefined,configError="";
  if(live){try{config=parseMicrosoftConfig(import.meta.env,location.href);}catch(e){configError=String(e);}}
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();void session.current?.disconnect();};},[]);
  async function run(){
    if(busy||(live&&!config))return;
    setBusy(true);setError("");setResult(undefined);setSelected("");
    const abort=new AbortController();controller.current=abort;
    try{
      let data:Discovery;
      if(live&&config){
        if(!host||host.kind==="unavailable")throw Error("Host not ready");
        await session.current?.disconnect();session.current=undefined;
        const {connectMicrosoft}=await import("./msal.ts");
        const connected=await connectMicrosoft(config,host.kind==="teams");
        if(!mounted.current||abort.signal.aborted){await connected.disconnect();return;}
        session.current=connected;
        data=await graphDiscovery(new GraphClient(s=>connected.token(s)),connected.identity).discover(abort.signal);
      }else data=await mockDiscovery(scenario).discover(abort.signal);
      if(mounted.current&&!abort.signal.aborted)setResult(data);
    }catch(e){await session.current?.disconnect();session.current=undefined;if(mounted.current&&!abort.signal.aborted)setError(safeError(e));}
    finally{if(mounted.current)setBusy(false);}
  }
  async function disconnect(){
    setBusy(true);controller.current?.abort();
    try{await session.current?.disconnect();}finally{session.current=undefined;setResult(undefined);setSelected("");setError("");setBusy(false);}
  }
  const chosen=result?.classes.find(c=>c.id===selected);
  return <section className="discovery-panel">
    <div className="section-heading"><div><h2>{live?"Microsoft classroom discovery":"Microsoft integration simulator"}</h2><p>{live?"Read-only EDU test tenant diagnostics. No assignments or student data storage.":"Synthetic Graph responses; no network requests or Microsoft sign-in."}</p></div><span className="tag">{live?"Live test only":"Mock Graph"}</span></div>
    {live?<><p>Use only administrator-approved dummy accounts. This view is separate from the local classroom; discovery results are held in memory.</p>{configError&&<p role="alert">{configError}</p>}{!config&&!configError&&<p>Live sign-in is disabled in this build. See the M0.3a setup guide.</p>}</>:<label>Simulated identity / response <select value={scenario} disabled={busy} onChange={e=>{setScenario(e.target.value as MockScenario);setResult(undefined);setSelected("");setError("");}}>{(["teacher","student","mixed","empty","denied","throttled"] as const).map(s=><option key={s} value={s}>{s}</option>)}</select></label>}
    <div className="toolbar"><button className="primary" disabled={busy||(live&&(!config||!host||host.kind==="unavailable"))} onClick={()=>void run()}>{busy?"Working…":live?"Connect and discover":"Run discovery test"}</button>{live&&<button disabled={busy||!result} onClick={()=>void disconnect()}>Disconnect Ink Tasks</button>}</div>
    {error&&<p className="editor-error" role="alert">{error}</p>}
    {result&&<div role="status"><h3>{result.displayName}</h3><p>{result.classes.length} classes · {result.classes.filter(c=>c.role==="teacher").length} taught</p>{!result.classes.length&&<p>No classes found.</p>}
      {!!result.classes.length&&<label>Class <select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose class</option>{result.classes.map(c=><option key={c.id} value={c.id}>{c.name} — {c.role==="teacher"?"Teacher":"Member (not listed as teacher)"}</option>)}</select></label>}
      {chosen&&<p><strong>{chosen.name}</strong> · {chosen.role==="teacher"?"Teacher":"Member"} · Assignment integration follows in M0.4.</p>}
    </div>}
  </section>;
}
