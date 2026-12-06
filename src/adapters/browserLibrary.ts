import type { ActivityLibrary,ActivityRecord } from "../authoring/drafts.ts";
import { cleanRecord } from "../authoring/drafts.ts";

const DB="ink-tasks-local-v1";
export const ACTIVITIES="activities",SUBMISSIONS="submissions",MARKINGS="markings",RELEASES="releases";
const STORE=ACTIVITIES;
export function openDatabase():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,4);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:"activity.id"});if(!req.result.objectStoreNames.contains(SUBMISSIONS))req.result.createObjectStore(SUBMISSIONS,{keyPath:"id"});if(!req.result.objectStoreNames.contains(MARKINGS))req.result.createObjectStore(MARKINGS,{keyPath:"marking.submissionId"});if(!req.result.objectStoreNames.contains(RELEASES))req.result.createObjectStore(RELEASES,{keyPath:"id"});};
    req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
    req.onerror=()=>reject(req.error??Error("Could not open activity library."));
    req.onblocked=()=>reject(Error("Activity library upgrade blocked. Close other Ink Tasks tabs."));
  });
}
async function transact<T>(mode:IDBTransactionMode,action:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await openDatabase();
  try{return await new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(STORE,mode),req=action(tx.objectStore(STORE));
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error??req.error??Error("Activity storage transaction failed."));
    tx.onerror=()=>reject(tx.error??req.error??Error("Activity storage error."));
  });}finally{db.close();}
}
export const browserLibrary:ActivityLibrary={
  async list(){const rows=await transact<ActivityRecord[]>("readonly",store=>store.getAll());return rows.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));},
  async save(record){await transact("readwrite",store=>store.put(cleanRecord(record)));},
  async remove(id){await transact("readwrite",store=>store.delete(id));}
};
