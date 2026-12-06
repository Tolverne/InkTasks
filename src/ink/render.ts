import type { Stroke } from "../domain/models.ts";
import { pressureWidth } from "./geometry.ts";

/** Draw only the ink layer; the paper background is a separate CSS layer. */
export function renderInk(canvas:HTMLCanvasElement,strokes:readonly Stroke[],logicalWidth:number,logicalHeight:number):void {
  const rect=canvas.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const dpr=Math.min(window.devicePixelRatio||1,3);
  const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
  if(canvas.width!==w)canvas.width=w;
  if(canvas.height!==h)canvas.height=h;
  const ctx=canvas.getContext("2d");if(!ctx)return;
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
  ctx.setTransform(w/logicalWidth,0,0,h/logicalHeight,0,0);
  ctx.lineCap="round";ctx.lineJoin="round";
  for(const s of strokes){
    ctx.globalCompositeOperation=s.tool==="eraser"?"destination-out":"source-over";
    ctx.strokeStyle=s.color;ctx.fillStyle=s.color;
    const pts=s.points;
    if(!pts.length)continue;
    const width=(p:number)=>s.tool==="eraser"?s.width:pressureWidth(s.width,p);
    ctx.beginPath();ctx.arc(pts[0].x*logicalWidth,pts[0].y*logicalHeight,width(pts[0].pressure)/2,0,Math.PI*2);ctx.fill();
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i];ctx.lineWidth=width((a.pressure+b.pressure)/2);
      ctx.beginPath();ctx.moveTo(a.x*logicalWidth,a.y*logicalHeight);ctx.lineTo(b.x*logicalWidth,b.y*logicalHeight);ctx.stroke();
    }
  }
  ctx.globalCompositeOperation="source-over";
}
