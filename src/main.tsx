import { useState } from "react";
import { createRoot } from "react-dom/client";
import { runDemo, sampleActivity } from "./demo.ts";
import "./style.css";

function App(){
  const [steps,setSteps]=useState<string[]>([]);
  const [error,setError]=useState("");
  return <main><header><span>INK TASKS</span><small>M0.1 · Foundation</small></header>
    <h1>Handwritten classroom assignments</h1>
    <p>Local architecture preview. Microsoft Teams is not connected. Synthetic data only.</p>
    <section><h2>{sampleActivity.title}</h2>{sampleActivity.questions.map(q=><article key={q.id}><strong>{q.prompt}</strong><span>{q.maxPoints} marks · {q.canvas.paper} paper</span></article>)}</section>
    <section><h2>Lifecycle smoke test</h2><p>Runs the local adapter from draft to returned feedback. No real assignment is created.</p>
      <button onClick={async()=>{setError("");try{setSteps(await runDemo());}catch(e){setSteps([]);setError(String(e));}}}>Run local workflow</button>
      <ol aria-live="polite">{steps.map(s=><li key={s}>{s}</li>)}</ol>{error&&<p role="alert">{error}</p>}
    </section><footer>Canvas UI and Teams packaging arrive in M0.2.</footer></main>;
}
createRoot(document.getElementById("root")!).render(<App/>);
