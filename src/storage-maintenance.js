import fs from 'node:fs/promises';
import path from 'node:path';
const ROOTS=['data/media','data/downloads'].map(x=>path.resolve(x));
export const CLEANUP_THRESHOLD=2.5*1024**3, CLEANUP_TARGET=2*1024**3;
async function inventory(roots){const files=[];for(const root of roots)await walk(root,files);return files;}
async function walk(dir,out){let ents;try{ents=await fs.readdir(dir,{withFileTypes:true});}catch{return;}for(const ent of ents){const p=path.join(dir,ent.name);if(ent.isSymbolicLink())continue;if(ent.isDirectory())await walk(p,out);else if(ent.isFile()){try{const s=await fs.stat(p);out.push({path:p,size:s.size,mtime:s.mtimeMs});}catch{}}}}
export async function pruneMedia({threshold=CLEANUP_THRESHOLD,target=CLEANUP_TARGET,roots=ROOTS,minAgeMs=60*60*1000,now=Date.now()}={}){if(!Array.isArray(roots)||target<0||threshold<target)throw new Error('Invalid cleanup policy.');const files=await inventory(roots);let total=files.reduce((a,x)=>a+x.size,0),deleted=0,filesDeleted=0;if(total<=threshold)return{checkedBytes:total,deletedBytes:0,filesDeleted,stillAboveTarget:false};const candidates=files.filter(x=>now-x.mtime>=minAgeMs).sort((a,b)=>a.mtime-b.mtime);for(const file of candidates){if(total<=target)break;try{await fs.unlink(file.path);total-=file.size;deleted+=file.size;filesDeleted++;}catch{}}for(const root of roots)await removeEmpty(root);return{checkedBytes:total,deletedBytes:deleted,filesDeleted,stillAboveTarget:total>target};}
async function removeEmpty(dir){let ents;try{ents=await fs.readdir(dir,{withFileTypes:true});}catch{return;}for(const e of ents)if(e.isDirectory()&&!e.isSymbolicLink())await removeEmpty(path.join(dir,e.name));try{await fs.rmdir(dir);}catch{}}

/** Preview or delete stale generated scratch media only. The CLI passes only data/media and data/downloads. */
export async function cleanStaleMedia({roots=ROOTS,minAgeMs=60*60*1000,now=Date.now(),apply=false}={}){
 if(!Array.isArray(roots)||!Number.isFinite(minAgeMs)||minAgeMs<0)throw new Error('Invalid stale-media cleanup policy.');
 const files=await inventory(roots),candidates=files.filter(file=>now-file.mtime>=minAgeMs).sort((a,b)=>a.mtime-b.mtime);
 let deletedBytes=0,filesDeleted=0;
 if(apply){for(const file of candidates){try{await fs.unlink(file.path);deletedBytes+=file.size;filesDeleted++;}catch{}}for(const root of roots)await removeEmpty(root);}
 return{apply,candidateBytes:candidates.reduce((sum,file)=>sum+file.size,0),candidateFiles:candidates.length,deletedBytes,filesDeleted,keptRecentFiles:files.length-candidates.length};
}
