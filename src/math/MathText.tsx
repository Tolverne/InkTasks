import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { splitNotation } from "./notation.ts";

export function MathText({text,className="prompt"}:{text:string;className?:string}){
  const parts=useMemo(()=>splitNotation(text).map(p=>{
    if(p.kind==="text")return {...p,html:undefined};
    try{
      return {...p,html:katex.renderToString(p.value,{displayMode:p.kind==="display",throwOnError:true,trust:false,strict:"warn",maxExpand:200,maxSize:20,output:"htmlAndMathml"})};
    }catch{return {...p,html:undefined};}
  }),[text]);
  return <div className={"math-text "+className}>{parts.map((p,i)=>p.html!==undefined?
    <span key={i} className={p.kind==="display"?"math-display":"math-inline"} dangerouslySetInnerHTML={{__html:p.html}}/>:
    <span key={i} className={p.kind!=="text"?"math-error":undefined}>{p.kind==="text"?p.value:(p.kind==="inline"?"\\(":"\\[")+p.value+(p.kind==="inline"?"\\)":"\\]")}</span>)}</div>;
}
