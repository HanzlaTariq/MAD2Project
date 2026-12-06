import {mkdirSync,writeFileSync,renameSync,readFileSync,rmSync,existsSync,readdirSync,unlinkSync} from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {AppError,ensure,digest,secret,collectionCode,claimHash,sameHash,Ticket,Shop,event,mutate,projection} from './domain';
import {db,one,all,run,photoDir,backupDir} from './db';

const now=()=>new Date().toISOString();
const parse=<T>(s:string)=>JSON.parse(s) as T;
const searchText=(t:Ticket)=>`${t.number} ${t.customerName} ${t.model}`.toLowerCase();

export function rateLimit(key:string,limit=100){
 const k=digest(key),time=Date.now(),window=Math.floor(time/60000);
 db.transaction(()=>{
  const d=one<{window:number;count:number}>('SELECT window,count FROM rate_limits WHERE key=?',k);
  const count=d?.window===window?d.count+1:1;ensure(count<=limit,'Too many attempts. Please wait a minute.',429);
  run('INSERT INTO rate_limits(key,window,count,expires_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET window=excluded.window,count=excluded.count,expires_at=excluded.expires_at',k,window,count,time+86400000);
 })();
}
export function getShop(uid:string){
 const s=one<{data:string;deleting:number}>('SELECT data,deleting FROM shops WHERE uid=?',uid);
 ensure(s,'Set up your shop to continue.',404);ensure(!s!.deleting,'Account deletion is pending.',403);return parse<Shop>(s!.data);
}
export function getTicket(uid:string,id:string){
 getShop(uid);const s=one<{data:string}>('SELECT data FROM tickets WHERE id=? AND uid=?',id,uid);
 ensure(s,'Repair record not found.',404);return parse<Ticket>(s!.data);
}
function photoFile(rel:string){const full=path.resolve(photoDir,rel);ensure(full.startsWith(photoDir+path.sep),'Invalid photo path.',400);return full;}

export async function upload(uid:string,d:any){
 getShop(uid);const key=`${d.requestId}_${d.slot}`;const hash=digest(d.base64);
 const existing=()=>one<{hash:string;deleting:number}>('SELECT hash,deleting FROM uploads WHERE uid=? AND id=?',uid,key);
 const prev=existing();
 if(prev){ensure(prev.hash===hash&&!prev.deleting,'This image slot is already used. Start a new intake or retry the same image.');return {slot:d.slot};}
 const input=Buffer.from(d.base64,'base64');ensure(input.length<=3*1024*1024,'Each image must be at most 3 MB.',400);
 let data:Buffer;
 try{
  const metadata=await sharp(input,{limitInputPixels:16000000}).metadata();ensure(['jpeg','png'].includes(metadata.format||''),'Use JPEG or PNG.',400);
  data=await sharp(input,{limitInputPixels:16000000}).rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).jpeg({quality:80}).toBuffer();
 }catch{throw new AppError(400,'Use a valid JPEG or PNG exterior-condition photo.');}
 const rel=`shops/${uid}/intakes/${d.requestId}/${d.slot}.jpg`,file=photoFile(rel);
 // Everything below is synchronous, so no other request can interleave between the check, the file write and the record.
 db.transaction(()=>{
  const p=existing();if(p){ensure(p.hash===hash,'Image slot conflict. Retry the original image or start a new intake.');return;}
  mkdirSync(path.dirname(file),{recursive:true});const tmp=`${file}.${process.pid}.tmp`;writeFileSync(tmp,data,{mode:0o600});renameSync(tmp,file);
  run('INSERT INTO uploads(uid,id,path,hash,created_at,consumed,deleting) VALUES(?,?,?,?,?,0,0)',uid,key,rel,hash,now());
 })();
 return {slot:d.slot};
}

export function ownerCommand(uid:string,op:string,d:any){
 const fingerprint=digest(JSON.stringify({op,d}));const at=now();
 const raw=(op==='createTicket'||op==='reissueClaim')?collectionCode():op==='issueAccess'?secret():undefined;
 const saveCommand=(result:unknown)=>run('INSERT INTO commands(uid,id,fingerprint,result,at) VALUES(?,?,?,?,?)',uid,d.requestId,fingerprint,JSON.stringify(result),at);
 const saveTicket=(t:Ticket)=>run('UPDATE tickets SET status=?,data=? WHERE id=? AND uid=?',t.status,JSON.stringify(t),t.id,uid);
 const result=db.transaction(()=>{
  const ss=one<{data:string;deleting:number}>('SELECT data,deleting FROM shops WHERE uid=?',uid);
  const cs=one<{fingerprint:string;result:string}>('SELECT fingerprint,result FROM commands WHERE uid=? AND id=?',uid,d.requestId);
  if(cs){ensure(cs.fingerprint===fingerprint,'Retry identifier was used for another command.');return {...parse<any>(cs.result),replayed:true,secretUnavailable:['createTicket','issueAccess','reissueClaim'].includes(op)};}
  if(op==='onboard'){
   ensure(!ss,'This account already owns a shop.');const {requestId,...profile}=d;
   run('INSERT INTO shops(uid,data,deleting) VALUES(?,?,0)',uid,JSON.stringify({...profile,createdAt:at}));const out={ok:true};saveCommand(out);return out;
  }
  ensure(ss&&!ss.deleting,'Shop is unavailable.',403);const shop=parse<Shop>(ss!.data);
  if(op==='updateShop'){const {requestId,...profile}=d;run('UPDATE shops SET data=? WHERE uid=?',JSON.stringify({...shop,...profile}),uid);const out={ok:true};saveCommand(out);return out;}
  if(op==='createTicket'){
   const n=(one<{value:number}>('SELECT value FROM counters WHERE uid=?',uid)?.value||1000)+1;ensure(n<=11000,'This MVP supports 10,000 repair records per shop.');
   const uploads=d.photoSlots.map((slot:number)=>one<{id:string;path:string;consumed:number;deleting:number}>('SELECT id,path,consumed,deleting FROM uploads WHERE uid=? AND id=?',uid,`${d.requestId}_${slot}`));
   for(const u of uploads)ensure(u&&!u.consumed&&!u.deleting,'A condition photo is not saved. Retry its upload before saving the repair.',400);
   ensure(d.checkInAt>at,'Choose a future completion/check-in time.',400);
   const id=digest(`${uid}:${d.requestId}`).slice(0,32);
   const {requestId,photoSlots,...fields}=d;
   const t:Ticket={...fields,id,number:`RP-${n}`,shop,contact:{...d.contact,permissionAt:at},photoPaths:uploads.map((u:any)=>u.path),createdAt:at,updatedAt:at,status:'Received',quotes:[],events:[],communications:[],payments:[],accessEpoch:{customer:0,family:0}};
   event(t,'received',uid,at,'Device received with intake acknowledgement');
   run('INSERT INTO tickets(id,uid,created_at,status,search,data) VALUES(?,?,?,?,?,?)',id,uid,at,t.status,searchText(t),JSON.stringify(t));
   run('INSERT INTO secrets(ticket_id,hash,attempts,locked_until) VALUES(?,?,0,0)',id,claimHash(raw!));
   run('INSERT INTO counters(uid,value) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET value=excluded.value',uid,n);
   uploads.forEach((u:any)=>run('UPDATE uploads SET consumed=1 WHERE uid=? AND id=?',uid,u.id));
   const out={ticketId:id,number:t.number};saveCommand(out);return {...out,collectionCode:raw};
  }
  const ts=one<{data:string}>('SELECT data FROM tickets WHERE id=? AND uid=?',d.ticketId,uid);ensure(ts,'Repair record not found.',404);
  let t=parse<Ticket>(ts!.data);let out:any={ticketId:t.id};
  if(op==='issueAccess'||op==='revokeAccess'){
   if(op==='issueAccess'){
    ensure(d.scope!=='family'||t.contact.kind==='B','Family access requires a permitted family contact.',400);
    ensure(d.scope!=='customer'||t.contact.kind==='A'||d.customerPermission,'Record separate customer permission for this link.',400);
   }
   t.accessEpoch[d.scope as 'customer'|'family']++;
   event(t,op,uid,at,`${d.scope} access ${op==='issueAccess'?'reissued':'revoked'}`);
   if(op==='issueAccess'){
    const expiresAt=new Date(Date.now()+d.days*86400000).toISOString();
    run('INSERT INTO access(hash,uid,ticket_id,scope,epoch,expires_at) VALUES(?,?,?,?,?,?)',digest(raw!),uid,t.id,d.scope,t.accessEpoch[d.scope as 'customer'|'family'],expiresAt);
    out={...out,scope:d.scope,expiresAt};
   }
  }else if(op==='reissueClaim'){
   ensure(t.status!=='Delivered','Delivered tickets cannot receive new collection codes.');
   run('INSERT INTO secrets(ticket_id,hash,attempts,locked_until) VALUES(?,?,0,0) ON CONFLICT(ticket_id) DO UPDATE SET hash=excluded.hash,attempts=0,locked_until=0',t.id,claimHash(raw!));
   event(t,'claim-reissue',uid,at,d.reason);
  }else if(op==='handover'){
   const claim=one<{hash:string;attempts:number;locked_until:number}>('SELECT hash,attempts,locked_until FROM secrets WHERE ticket_id=?',t.id);
   ensure(claim,'Collection credential is unavailable. Reissue it after manual verification.');
   ensure(claim!.locked_until<Date.now(),'Collection verification is temporarily locked. Try after 15 minutes.',429);
   if(d.code&&!sameHash(claim!.hash,claimHash(d.code))){
    const attempts=claim!.attempts+1;run('UPDATE secrets SET attempts=?,locked_until=? WHERE ticket_id=?',attempts,attempts%5===0?Date.now()+900000:0,t.id);
    event(t,'proof-failed',uid,at,'Collection proof did not match');saveTicket(t);return {error:'Collection proof did not match. Device has not been released.'};
   }
   ensure(d.code||d.recoveryNote.length>=30,'Document manual identity resolution before release.',400);
   t=mutate(t,op,d,uid,at);
  }else t=mutate(t,op,d,uid,at);
  saveTicket(t);saveCommand(out);
  if(op==='issueAccess')out={...out,token:raw};if(op==='reissueClaim')out={...out,collectionCode:raw};return out;
 })();
 if((result as any).error)throw new AppError(403,(result as any).error);return result;
}

const unavailable='This private link is unavailable. Ask the shop for a new link.';
function scoped(token:string){
 const a=one<{uid:string;ticket_id:string;scope:'customer'|'family';epoch:number;expires_at:string}>('SELECT uid,ticket_id,scope,epoch,expires_at FROM access WHERE hash=?',digest(token));
 ensure(a&&a.expires_at>now(),unavailable,403);
 const ss=one<{deleting:number}>('SELECT deleting FROM shops WHERE uid=?',a!.uid),ts=one<{data:string}>('SELECT data FROM tickets WHERE id=? AND uid=?',a!.ticket_id,a!.uid);
 const t=ts?parse<Ticket>(ts.data):undefined;
 ensure(ss&&!ss.deleting&&t&&t.accessEpoch[a!.scope]===a!.epoch,unavailable,403);return {a:a!,t:t!};
}
export function track(token:string){const {a,t}=scoped(token);return projection(t,a.scope,now());}
export function customerDecision(d:any){
 return db.transaction(()=>{
  const {a,t}=scoped(d.token);ensure(a.scope==='customer','This private link does not allow a decision.',403);
  const id=`web_${digest(d.token+':'+d.requestId)}`,prev=one<{fingerprint:string}>('SELECT fingerprint FROM commands WHERE uid=? AND id=?',a.uid,id);
  const fingerprint=digest(JSON.stringify({version:d.version,value:d.value,ticketId:t.id}));
  if(prev){ensure(prev.fingerprint===fingerprint,'Decision retry conflict.');return {ok:true,replayed:true};}
  const updated=mutate(t,'decision',{...d,channel:'web',verification:'Customer-scoped private link; no independent identity verification'},'customer-link',now());
  run('UPDATE tickets SET status=?,data=? WHERE id=? AND uid=?',updated.status,JSON.stringify(updated),t.id,a.uid);
  run('INSERT INTO commands(uid,id,fingerprint,result,at) VALUES(?,?,?,?,?)',a.uid,id,fingerprint,JSON.stringify({ok:true}),now());return {ok:true};
 })();
}

export function listTickets(uid:string,d:any){
 getShop(uid);
 const where=['uid=?',d.history?"status='Delivered'":"status<>'Delivered'"],args:unknown[]=[uid];
 if(d.status){where.push('status=?');args.push(d.status);}
 if(d.from){where.push('created_at>=?');args.push(d.from);}
 if(d.to){where.push('created_at<=?');args.push(d.to);}
 const q=(d.query||'').toLowerCase();if(q){where.push('instr(search,?)>0');args.push(q);}
 const clause=where.join(' AND ');
 const total=one<{n:number}>(`SELECT COUNT(*) n FROM tickets WHERE ${clause}`,...args)!.n;
 const rows=all<{data:string}>(`SELECT data FROM tickets WHERE ${clause} ORDER BY created_at DESC,id LIMIT 25 OFFSET ?`,...args,d.page*25);
 return {total,page:d.page,pageSize:25,tickets:rows.map(r=>parse<Ticket>(r.data)).map(t=>({id:t.id,number:t.number,customerName:t.customerName,device:`${t.brand} ${t.model}`,status:t.status,checkInAt:t.checkInAt,createdAt:t.createdAt}))};
}
export function dashboard(uid:string,d:any){
 getShop(uid);const all_=all<{data:string}>('SELECT data FROM tickets WHERE uid=?',uid).map(r=>parse<Ticket>(r.data));
 const within=(at:string)=>(!d.from||at>=d.from)&&(!d.to||at<=d.to);const records=all_.filter(t=>within(t.createdAt));
 return {open:records.filter(t=>t.status!=='Delivered').length,ready:records.filter(t=>t.status==='Ready for Pickup'||t.status==='Ready for Return').length,delivered:all_.filter(t=>t.final&&within(t.final.at)).length,paidMinor:all_.reduce((s,t)=>s+t.payments.filter(p=>within(p.at)).reduce((a,p)=>a+p.amountMinor,0),0),byStatus:Object.fromEntries(['Received','Checking','Awaiting Approval','Repairing','Ready for Pickup','Ready for Return'].map(s=>[s,records.filter(t=>t.status===s).length]))};
}
export function photo(uid:string,d:any){
 const t=getTicket(uid,d.ticketId);ensure(t.photoPaths[d.slot],'Photo not found.',404);
 const file=photoFile(t.photoPaths[d.slot]);ensure(existsSync(file),'Photo not found.',404);
 return {base64:readFileSync(file).toString('base64')};
}
export function detail(uid:string,id:string){return getTicket(uid,id);}
export function deleteAccount(uid:string){
 db.transaction(()=>{
  if(one('SELECT 1 FROM deletion_requests WHERE uid=?',uid))return;
  run('UPDATE shops SET deleting=1 WHERE uid=?',uid);
  run('INSERT INTO deletion_requests(uid,requested_at,purge_after) VALUES(?,?,?)',uid,now(),new Date(Date.now()+7*86400000).toISOString());
 })();
 return {ok:true,message:'Account is disabled in RepairProof. Account and associated shop data will be deleted within 7–8 days.'};
}

export function backup(){
 mkdirSync(backupDir,{recursive:true});const stamp=new Date().toISOString().slice(0,10);const file=path.join(backupDir,`repairproof-${stamp}.db`);
 if(existsSync(file))unlinkSync(file);db.exec(`VACUUM INTO '${file.replace(/'/g,"''")}'`);
 const old=readdirSync(backupDir).filter(f=>/^repairproof-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().slice(0,-14);for(const f of old)unlinkSync(path.join(backupDir,f));
 return file;
}
export function maintenance(){
 for(const r of all<{uid:string}>('SELECT uid FROM deletion_requests WHERE purge_after<=? LIMIT 20',now())){
  const uid=r.uid;rmSync(path.join(photoDir,'shops',uid),{recursive:true,force:true});
  db.transaction(()=>{
   run('DELETE FROM access WHERE uid=?',uid);
   run('DELETE FROM secrets WHERE ticket_id IN (SELECT id FROM tickets WHERE uid=?)',uid);
   for(const t of ['tickets','commands','uploads','counters','shops'])run(`DELETE FROM ${t} WHERE uid=?`,uid);
   run('DELETE FROM reset_tokens WHERE uid=?',uid);run('DELETE FROM users WHERE id=?',uid);run('DELETE FROM deletion_requests WHERE uid=?',uid);
  })();
 }
 const cutoff=new Date(Date.now()-86400000).toISOString();
 for(const u of all<{uid:string;id:string;path:string}>('SELECT uid,id,path FROM uploads WHERE consumed=0 AND created_at<?',cutoff)){
  rmSync(photoFile(u.path),{force:true});run('DELETE FROM uploads WHERE uid=? AND id=? AND consumed=0',u.uid,u.id);
 }
 run('DELETE FROM rate_limits WHERE expires_at<?',Date.now());run('DELETE FROM access WHERE expires_at<?',now());run('DELETE FROM reset_tokens WHERE expires_at<?',now());
 try{backup();}catch(e){console.error('RepairProof backup failed',e instanceof Error?e.message:'unknown');}
}
