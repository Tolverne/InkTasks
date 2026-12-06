import type { InkPoint, Stroke } from "../domain/models.ts";

const clamp = (n:number) => Math.min(1,Math.max(0,n));
export function normalizedPoint(x:number,y:number,rect:{left:number;top:number;width:number;height:number},pressure:number,pointerType:string):InkPoint {
  if(rect.width<=0 || rect.height<=0) throw Error("Canvas has no area");
  return {x:clamp((x-rect.left)/rect.width),y:clamp((y-rect.top)/rect.height),pressure:pointerType==="pen"?clamp(pressure):0.5};
}
export function pressureWidth(width:number,pressure:number):number {
  return width*(0.35+1.3*clamp(pressure));
}
export interface InkHistory { strokes:Stroke[]; redo:Stroke[]; }
export const emptyHistory = ():InkHistory => ({strokes:[],redo:[]});
export function appendStroke(h:InkHistory,s:Stroke):InkHistory {
  return s.points.length?{strokes:[...h.strokes,s],redo:[]}:h;
}
export function undo(h:InkHistory):InkHistory {
  if(!h.strokes.length)return h;
  return {strokes:h.strokes.slice(0,-1),redo:[...h.redo,h.strokes[h.strokes.length-1]]};
}
export function redo(h:InkHistory):InkHistory {
  if(!h.redo.length)return h;
  return {strokes:[...h.strokes,h.redo[h.redo.length-1]],redo:h.redo.slice(0,-1)};
}
