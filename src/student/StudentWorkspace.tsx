import { useEffect,useMemo,useRef,useState } from "react";
import type { Question,Stroke,QuestionMark } from "../domain/models.ts";
import { awardedPoints,totalPoints } from "../domain/rules.ts";
import { MathText } from "../math/MathText.tsx";
import { InkCanvas } from "../ink/InkCanvas.tsx";
import { AnswerSession,editable } from "./session.ts";
import type { AssignedActivity,StudentPort } from "./port.ts";

const EMPTY:Stroke[]=[];
const labels={working:"Working",submitted:"Submitted",returned:"Returned",revisionRequested:"Revision requested"};
function QuestionView({q,index,blob,strokes,onChange,onDrawingChange,locked,mark}:{q:Question;index:number;blob?:Blob;strokes:Stroke[];onChange:(strokes:Stroke[])=>void;onDrawingChange:(active:boolean)=>void;locked:boolean;mark?:QuestionMark}){
  const [url,setUrl]=useState<string>();
  useEffect(()=>{if(!blob){setUrl(undefined);return;}const u=URL.createObjectURL(blob);setUrl(u);return()=>URL.revokeObjectURL(u);},[blob]);
  return <article className="preview-question">
    <div className="section-heading"><h3>Question {index+1}</h3><span>{q.maxPoints} marks</span></div>
    <MathText text={q.prompt}/>
    {q.image?.placement==="above"&&url&&<img className="question-image" src={url} alt={q.image.alt}/>}
    <InkCanvas settings={q.canvas} background={q.image?.placement==="background"&&url?{url,alt:q.image.alt}:undefined}
      compact baseStrokes={mark?strokes:undefined} initialStrokes={mark?mark.annotations:strokes} onChange={onChange} onDrawingChange={onDrawingChange} readOnly={locked}/>
    {mark&&<div className="released-feedback"><strong>{mark.points}/{q.maxPoints} marks</strong>{mark.feedback&&<MathText text={mark.feedback}/>}</div>}
  </article>;
}
function AnswerScreen({assigned,port,onBack,onBlock}:{assigned:AssignedActivity;port:StudentPort;onBack:()=>void;onBlock:(v:boolean)=>void}){
  const session=useMemo(()=>new AnswerSession(port,assigned.submission),[port,assigned]);
  const [state,setState]=useState(session.snapshot);
  const [drawing,setDrawing]=useState(false);
  const [notice,setNotice]=useState("");
  const [undoBusy,setUndoBusy]=useState(false),[undoError,setUndoError]=useState("");
  const returned=state.submission.status==="returned"?assigned.history?.find(h=>h.kind==="returned"&&h.submission.revision===state.submission.revision-1):undefined;
  const history=(assigned.history??[]).filter(h=>h.id!==returned?.id);
  const activeQuestions=useRef(new Set<string>());
  useEffect(()=>session.subscribe(setState),[session]);
  const blocked=drawing||state.saving||state.submitting||state.dirty||undoBusy;
  useEffect(()=>{onBlock(blocked);return()=>onBlock(false);},[blocked,onBlock]);
  useEffect(()=>{
    const warn=(e:BeforeUnloadEvent)=>{if(drawing||session.snapshot().dirty||session.snapshot().saving||session.snapshot().submitting){e.preventDefault();e.returnValue="";}};
    window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);
  },[session,drawing]);
  const locked=!editable(state.submission)||state.submitting||undoBusy;
  const saveLabel=state.submitting?"Submitting…":state.saving?"Saving…":state.error?"Save or submission error":state.dirty?"Unsaved changes":"Saved on this device";
  async function submit(){
    if(drawing||locked)return;
    if(!window.confirm("Submit this activity? Your answers will be locked for marking."))return;
    const ok=await session.turnIn();
    if(ok)setNotice("Submitted successfully. Your answers are now locked.");
  }
  async function undoSubmission(){
    if(undoBusy||!window.confirm("Undo submission and reopen answers? This is allowed only before marking starts."))return;
    setUndoBusy(true);setUndoError("");
    try{await port.undoSubmit(state.submission.id,state.submission.revision);onBack();}
    catch(e){setUndoError(String(e));}finally{setUndoBusy(false);}
  }
  return <section className="student-activity">
    <div className="section-heading"><button disabled={blocked} onClick={onBack}>← My activities</button><span className="tag">{labels[state.submission.status]}</span></div>
    <h2>{assigned.activity.title}</h2><p>{totalPoints(assigned.activity)} marks · {assigned.activity.questions.length} questions{assigned.activity.dueAt?" · Due "+new Date(assigned.activity.dueAt).toLocaleString():""}</p>
    <div className="student-save" role="status">{saveLabel}{state.submission.submittedAt?" · Submitted "+new Date(state.submission.submittedAt).toLocaleString():""}</div>
    {undoError&&<p className="editor-error" role="alert">{undoError}</p>}
    {returned?.marking&&<div className="released-feedback"><strong>Returned grade: {awardedPoints(returned.marking)}/{totalPoints(assigned.activity)}</strong>{returned.message&&<p>{returned.message}</p>}</div>}
    {state.submission.status==="revisionRequested"&&<div className="released-feedback"><strong>Revision requested</strong><p>{history.find(h=>h.kind==="revisionRequested")?.message}</p><p>Review previous feedback below, edit your answers and submit again.</p></div>}
    {state.error&&<div className="editor-error" role="alert"><p>{state.error}</p>
      {state.dirty&&<button disabled={state.saving||state.submitting} onClick={()=>void session.flush()}>Retry save</button>}
      <button disabled={drawing||state.saving||state.submitting} onClick={()=>{if(window.confirm("Reload saved answers? Any unsaved changes will be lost."))onBack();}}>Reload saved work</button>
      <p>Unsaved work is retained on this screen. If another tab changed this submission, reload its saved version instead of overwriting it.</p></div>}
    {assigned.activity.questions.map((q,i)=><QuestionView key={q.id} q={q} index={i} blob={q.image?assigned.images[q.image.assetId]:undefined}
      strokes={state.answers.find(a=>a.questionId===q.id)?.strokes??EMPTY} locked={locked} mark={returned?.marking?.marks.find(m=>m.questionId===q.id)}
      onChange={strokes=>session.edit(q.id,strokes)}
      onDrawingChange={v=>{if(v)activeQuestions.current.add(q.id);else activeQuestions.current.delete(q.id);setDrawing(activeQuestions.current.size>0);}}/>)}
    {notice&&<p role="status">{notice}</p>}
    {!!history.length&&<details className="attempt-history" open={state.submission.status==="revisionRequested"?true:undefined}><summary>Previous released feedback ({history.length})</summary>{history.map(h=><details key={h.id}><summary>{h.kind==="returned"?"Returned":"Revision requested"} · {new Date(h.releasedAt).toLocaleString()}{h.kind==="returned"&&h.marking?" · "+awardedPoints(h.marking)+"/"+totalPoints(assigned.activity):""}</summary><p className="prompt">{h.message}</p>{h.kind==="revisionRequested"&&h.marking&&<p className="muted">Provisional marks — not a final grade.</p>}{assigned.activity.questions.map((q,i)=><QuestionView key={q.id} q={q} index={i} blob={q.image?assigned.images[q.image.assetId]:undefined} strokes={h.submission.answers.find(a=>a.questionId===q.id)?.strokes??EMPTY} mark={h.marking?.marks.find(m=>m.questionId===q.id)} locked onChange={()=>{}} onDrawingChange={()=>{}}/>)}</details>)}</details>}
    <div className="editor-footer">{editable(state.submission)?<><span className="muted">Completed strokes save automatically. Blank answers are allowed.</span><button className="primary" disabled={drawing||state.submitting} onClick={()=>void submit()}>Submit assignment</button></>:<><p>{state.submission.status==="returned"?"Returned work is read-only.":"Submitted work is read-only. Teacher marks are private until released."}</p>{state.submission.status==="submitted"&&<button disabled={undoBusy} onClick={()=>void undoSubmission()}>{undoBusy?"Reopening…":"Undo submission"}</button>}</>}</div>
  </section>;
}
export function StudentWorkspace({port,name,onBlock}:{port:StudentPort;name:string;onBlock:(v:boolean)=>void}){
  const [rows,setRows]=useState<AssignedActivity[]>([]);
  const [selected,setSelected]=useState<AssignedActivity|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState("");
  const [epoch,setEpoch]=useState(0);
  useEffect(()=>{let alive=true;setLoading(true);setError("");port.listAssigned().then(r=>{if(alive){setRows(r);setLoading(false);}},e=>{if(alive){setError(String(e));setLoading(false);}});return()=>{alive=false;};},[port,epoch]);
  const back=()=>{onBlock(false);setSelected(null);setEpoch(v=>v+1);};
  if(selected)return <AnswerScreen key={selected.submission.id} assigned={selected} port={port} onBack={back} onBlock={onBlock}/>;
  return <section><div className="section-heading"><div><h2>My activities</h2><p>{name} · simulated classroom</p></div><button disabled={loading} onClick={()=>setEpoch(v=>v+1)}>Refresh</button></div>
    {loading&&<p>Loading saved activities…</p>}
    {error&&<p role="alert" className="editor-error">{error}</p>}
    {!loading&&!error&&!rows.length&&<p>No published activities yet. Switch to Teacher and publish an activity.</p>}
    {!loading&&rows.map(r=><div className="library-row" key={r.activity.id}><div className="student-row-title"><strong>{r.activity.title}</strong><span>{r.activity.questions.length} questions · {totalPoints(r.activity)} marks{r.activity.dueAt?" · Due "+new Date(r.activity.dueAt).toLocaleString():""}</span></div><span className="tag">{labels[r.submission.status]}</span><button className="primary" onClick={()=>setSelected(r)}>{editable(r.submission)?r.submission.answers.length?"Resume":"Start":r.submission.status==="returned"?"View feedback":"View work"}</button></div>)}
  </section>;
}
