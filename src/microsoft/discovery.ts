import type { Identity } from "./identity.ts";
import { GraphClient } from "./graph.ts";
export interface DiscoveredClass {id:string;name:string;role:"teacher"|"member";}
export interface Discovery {identity:Identity;displayName:string;classes:DiscoveredClass[];}
export interface DiscoveryPort {discover(signal?:AbortSignal):Promise<Discovery>;}
function item(v:unknown):{id:string;displayName:string}{
  if(!v||typeof v!=="object")throw Error("Invalid Graph record");
  const x=v as Record<string,unknown>;
  if(typeof x.id!=="string"||!x.id||typeof x.displayName!=="string"||!x.displayName)throw Error("Graph record lacks id or display name");
  return {id:x.id,displayName:x.displayName};
}
/** Membership is per class; a non-teaching member is not assumed to be a student. */
export function mergeClasses(member:unknown[],taught:unknown[]):DiscoveredClass[]{
  const classes=new Map<string,DiscoveredClass>();
  for(const v of member){const c=item(v);classes.set(c.id,{id:c.id,name:c.displayName,role:"member"});}
  for(const v of taught){const c=item(v);classes.set(c.id,{id:c.id,name:c.displayName,role:"teacher"});}
  return [...classes.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
export function graphDiscovery(client:GraphClient,identity:Identity):DiscoveryPort{
  return {async discover(signal){
    const profile=item(await client.get("/me?$select=id,displayName",["User.Read"],signal));
    if(profile.id.toLowerCase()!==identity.userId.toLowerCase())throw Error("Graph profile does not match authenticated account.");
    // Both requests must succeed; never infer a role from a failed taughtClasses request.
    const member=await client.list("/education/me/classes",["EduRoster.ReadBasic"],signal);
    const taught=await client.list("/education/me/taughtClasses",["EduRoster.ReadBasic"],signal);
    return {identity:{...identity},displayName:profile.displayName,classes:mergeClasses(member,taught)};
  }};
}
