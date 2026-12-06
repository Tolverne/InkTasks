export type Segment={kind:"text"|"inline"|"display";value:string};
/** Explicit TeX delimiters preserve legacy plain text, currency and Unicode. */
export function splitNotation(text:string):Segment[]{
  const out:Segment[]=[];
  const pattern=/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;
  let pos=0;
  for(const m of text.matchAll(pattern)){
    const start=m.index!;
    if(start>pos)out.push({kind:"text",value:text.slice(pos,start)});
    out.push({kind:m[1]!==undefined?"inline":"display",value:m[1]??m[2]});
    pos=start+m[0].length;
  }
  if(pos<text.length)out.push({kind:"text",value:text.slice(pos)});
  return out;
}
