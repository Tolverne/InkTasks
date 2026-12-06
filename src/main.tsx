import { useEffect,useState } from "react";
import { createRoot } from "react-dom/client";
import { runDemo } from "./demo.ts";
import { ActivityEditor } from "./authoring/ActivityEditor.tsx";
import { browserLibrary } from "./adapters/browserLibrary.ts";
import { InkCanvas } from "./ink/InkCanvas.tsx";
import { connectHost } from "./teams/host.ts";
import type { HostState } from "./teams/host.ts";
import "./style.css";

function App(){
  const [host,setHost]=useState<HostState>();
  const [steps,setSteps]=useState<string[]>([]);
  const [error,setError]=useState("");
  const config=new URLSearchParams(location.search).get("mode")==="config";
  useEffect(()=>connectHost(setHost),[]);
  useEffect(()=>{document.documentElement.dataset.theme=host?.theme??"default";},[host?.theme]);
  const label=!host?"Checking Teams connection…":host.kind==="teams"?"Teams SDK connected":host.kind==="browser"?"Standalone browser":"Teams connection unavailable";
  return <main><header><span>INK TASKS</span><small>M1.1 · Teacher authoring</small></header>
    <div className="section-heading"><div><h1>{config?"Add Ink Tasks":"Handwritten classroom assignments"}</h1><p>Test version. Use synthetic work only — no school accounts or student submissions are accessed.</p></div><span className="tag" role="status">{label}</span></div>
    {config?<section><h2>Classroom tab setup</h2><p>{host?.configurationReady?"Ready. Select Save in Teams to add this test canvas to the channel.":!host?"Connecting to Teams…":"Open this configuration page from the Teams Add a tab dialog. If Save is unavailable, check your custom app policy and host connection."}</p></section>:<>
    <ActivityEditor library={browserLibrary}/>
    <details><summary>Handwriting test (M0.2)</summary><InkCanvas/></details>
    <details><summary>Run M0.1 local lifecycle test</summary><p>Simulates draft, publish, submit, mark and return. No native assignment is created.</p><button className="primary" onClick={async()=>{setError("");try{setSteps(await runDemo());}catch(e){setSteps([]);setError(String(e));}}}>Run local workflow</button><ol aria-live="polite">{steps.map(s=><li key={s}>{s}</li>)}</ol>{error&&<p role="alert">{error}</p>}</details>
    <footer>Ink Tasks M1.1 · Authentication and native assignments follow in M0.3–M0.5. <a href="./privacy.html">Privacy</a> · <a href="./terms.html">Terms</a></footer>
    </>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<App/>);
