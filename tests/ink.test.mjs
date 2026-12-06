import test from "node:test";
import assert from "node:assert/strict";
import { normalizedPoint,pressureWidth,emptyHistory,appendStroke,undo,redo } from "../src/ink/geometry.ts";
const stroke=id=>({id,tool:"pen",color:"#2454a5",width:3,points:[{x:.5,y:.5,pressure:.7}]});
test("normalized positions independent of display dimensions",()=>{
  assert.deepEqual(normalizedPoint(110,70,{left:10,top:20,width:200,height:100},.7,"pen"),{x:.5,y:.5,pressure:.7});
  assert.deepEqual(normalizedPoint(50,25,{left:0,top:0,width:100,height:50},0,"mouse"),{x:.5,y:.5,pressure:.5});
});
test("clamping, invalid area and pressure width",()=>{
  assert.deepEqual(normalizedPoint(-1,101,{left:0,top:0,width:100,height:100},1.1,"pen"),{x:0,y:1,pressure:1});
  assert.throws(()=>normalizedPoint(0,0,{left:0,top:0,width:0,height:100},.5,"pen"));
  assert.ok(pressureWidth(3,.9)>pressureWidth(3,.1));
});
test("undo redo including eraser stroke and new branch clears redo",()=>{
  let h=appendStroke(emptyHistory(),stroke("a"));
  h=appendStroke(h,{...stroke("b"),tool:"eraser"});
  h=undo(h);assert.equal(h.strokes.length,1);assert.equal(h.redo[0].tool,"eraser");
  h=redo(h);assert.equal(h.strokes[1].id,"b");
  h=appendStroke(undo(h),stroke("c"));assert.deepEqual(h.strokes.map(s=>s.id),["a","c"]);assert.equal(h.redo.length,0);
});
