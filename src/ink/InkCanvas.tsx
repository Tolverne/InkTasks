import { useEffect,useRef,useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Stroke,Question } from "../domain/models.ts";
import { appendStroke,emptyHistory,normalizedPoint,redo,undo } from "./geometry.ts";
import { renderInk } from "./render.ts";

interface CanvasProps { settings?:Question["canvas"]; background?:{url:string;alt:string}; compact?:boolean; initialStrokes?:Stroke[]; onChange?:(strokes:Stroke[])=>void; onDrawingChange?:(active:boolean)=>void; readOnly?:boolean; baseStrokes?:Stroke[]; annotationMode?:boolean; disabled?:boolean; showOverlay?:boolean; }
export function InkCanvas({settings,background,compact=false,initialStrokes=[],onChange,onDrawingChange,readOnly=false,baseStrokes,annotationMode=false,disabled=false,showOverlay=true}:CanvasProps={}){
  const W=settings?.width??800,H=settings?.height??400;
  const canvas=useRef<HTMLCanvasElement>(null);
  const baseCanvas=useRef<HTMLCanvasElement>(null);
  const history=useRef({strokes:structuredClone(initialStrokes),redo:[] as Stroke[]});
  const active=useRef<{pointerId:number;stroke:Stroke}|null>(null);
  const raf=useRef<number|null>(null);
  const [tool,setTool]=useState<"pen"|"eraser">("pen");
  const [color,setColor]=useState(annotationMode?"#bd303c":"#2454a5");
  const [paper,setPaper]=useState<"grid"|"lined"|"blank">("grid");
  const [penOnly,setPenOnly]=useState(false);
  const [width,setWidth]=useState(3);
  const [counts,setCounts]=useState({strokes:initialStrokes.length,redo:0});
  const [input,setInput]=useState("Not yet used");
  const [drawing,setDrawing]=useState(false);
  const draw=()=>{
    if(baseCanvas.current)renderInk(baseCanvas.current,baseStrokes??[],W,H);
    if(canvas.current)renderInk(canvas.current,active.current?[...history.current.strokes,active.current.stroke]:history.current.strokes,W,H);
  };
  const schedule=()=>{
    if(raf.current!==null)return;
    raf.current=requestAnimationFrame(()=>{raf.current=null;draw();});
  };
  const refresh=()=>{setCounts({strokes:history.current.strokes.length,redo:history.current.redo.length});schedule();};
  useEffect(()=>{
    const el=canvas.current;if(!el)return;
    const observer=new ResizeObserver(schedule);observer.observe(el);schedule();
    return()=>{observer.disconnect();if(raf.current!==null)cancelAnimationFrame(raf.current);raf.current=null;};
  },[W,H,baseStrokes]);
  const point=(e:PointerEvent,el:HTMLCanvasElement)=>normalizedPoint(e.clientX,e.clientY,el.getBoundingClientRect(),e.pressure,e.pointerType);
  const down=(e:ReactPointerEvent<HTMLCanvasElement>)=>{
    if(readOnly || disabled || active.current || (penOnly&&e.pointerType!=="pen") || (e.pointerType==="mouse"&&e.button!==0))return;
    e.preventDefault();
    const el=e.currentTarget;el.setPointerCapture(e.pointerId);
    active.current={pointerId:e.pointerId,stroke:{id:crypto.randomUUID(),tool,color,width:tool==="eraser"?width*5:width,points:[point(e.nativeEvent,el)]}};
    setDrawing(true);onDrawingChange?.(true);setInput(e.pointerType||"unknown");schedule();
  };
  const move=(e:ReactPointerEvent<HTMLCanvasElement>)=>{
    if(active.current?.pointerId!==e.pointerId)return;
    const native=e.nativeEvent;const events=native.getCoalescedEvents?.()??[];
    for(const p of events.length?events:[native])active.current.stroke.points.push(point(p,e.currentTarget));
    schedule();
  };
  const finish=(e:ReactPointerEvent<HTMLCanvasElement>,commit:boolean)=>{
    const a=active.current;if(!a||a.pointerId!==e.pointerId)return;
    if(commit){
      const last=point(e.nativeEvent,e.currentTarget),previous=a.stroke.points.at(-1);
      if(previous&&(previous.x!==last.x||previous.y!==last.y))a.stroke.points.push({...last,pressure:previous.pressure});
      history.current=appendStroke(history.current,a.stroke);
    }
    active.current=null;setDrawing(false);onDrawingChange?.(false);
    if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
    refresh();if(commit)onChange?.(structuredClone(history.current.strokes));
  };
  const changed=()=>{refresh();onChange?.(structuredClone(history.current.strokes));};
  return <section className={"ink-panel"+(compact?" compact":"")}>
    {!compact&&<div className="section-heading"><div><h2>Handwriting test</h2><p>Solve 3x + 7 = 22, or draw anything on the test canvas.</p></div><span className="tag">Synthetic activity</span></div>}
    {!readOnly&&<><div className="toolbar" role="group" aria-label="Drawing tools">
      <button disabled={disabled||drawing} aria-pressed={tool==="pen"} onClick={()=>setTool("pen")}>Pen</button>
      <button disabled={drawing} aria-pressed={tool==="eraser"} onClick={()=>setTool("eraser")}>Eraser</button>
      <label>Colour <select disabled={drawing} value={color} onChange={e=>setColor(e.target.value)}><option value="#2454a5">Blue</option><option value="#222222">Black</option><option value="#bd303c">Red</option></select></label>
      <label>Width <select disabled={drawing} value={width} onChange={e=>setWidth(Number(e.target.value))}><option value={2}>Fine</option><option value={3}>Medium</option><option value={5}>Thick</option></select></label>
      <button disabled={drawing||!counts.strokes} onClick={()=>{history.current=undo(history.current);changed();}}>Undo</button>
      <button disabled={drawing||!counts.redo} onClick={()=>{history.current=redo(history.current);changed();}}>Redo</button>
      <button disabled={drawing||!counts.strokes} onClick={()=>{if(onChange&&!window.confirm(annotationMode?"Clear teacher annotations? Student work will remain.":"Clear all handwriting for this question?"))return;history.current=emptyHistory();changed();}}>Clear</button>
    </div>
    <div className="toolbar secondary">
      {!settings&&<label>Paper <select value={paper} onChange={e=>setPaper(e.target.value as typeof paper)}><option value="grid">Squared</option><option value="lined">Lined</option><option value="blank">Blank</option></select></label>}
      <label><input type="checkbox" checked={penOnly} disabled={drawing} onChange={e=>setPenOnly(e.target.checked)}/> Stylus only (ignore touch and mouse)</label>
    </div></>}
    <div className={"paper "+(settings?.paper??paper)} style={{aspectRatio:W+"/"+H}}>
      {background&&<img className="canvas-background" src={background.url} alt={background.alt}/>}
      {baseStrokes&&<canvas ref={baseCanvas} className="base-ink" aria-hidden="true"/>}
      <canvas ref={canvas} className={baseStrokes?"overlay-ink":undefined} aria-label={readOnly?"Submitted handwriting, read-only":annotationMode?"Teacher annotation layer":"Handwriting area. Use a pen, mouse or touch to draw."} style={{...(readOnly?{touchAction:"auto",cursor:"default"}:{}),visibility:showOverlay?"visible":"hidden"}} onPointerDown={down} onPointerMove={move} onPointerUp={e=>finish(e,true)} onPointerCancel={e=>finish(e,false)} onLostPointerCapture={e=>{if(active.current?.pointerId===e.pointerId){active.current=null;setDrawing(false);onDrawingChange?.(false);refresh();}}}/>
    </div>
    <div className="canvas-status" aria-live="polite"><span>Input: {input}</span><span>Strokes: {counts.strokes}</span><span>{readOnly?"Read-only":annotationMode?"Teacher ink only — save with mark":onChange?"Autosave after each completed edit":"Temporary session — not submitted or saved"}</span></div>
  </section>;
}
