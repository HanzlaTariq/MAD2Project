import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import type {Server} from 'node:http';

process.env.DATA_DIR=mkdtempSync(path.join(tmpdir(),'rp-test-'));
let server:Server,base='',store:typeof import('../src/store'),dbm:typeof import('../src/db'),auth:typeof import('../src/auth');
const pw='DemoRepair#2026';
const post=async(p:string,data:unknown,token?:string)=>{const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(data)});return {status:r.status,body:await r.json() as any};};
const shop={name:'RepairProof Demo Workshop',phone:'03000000000',address:'Fictitious demonstration address',hours:'Mon–Sat · 10:00 AM–8:00 PM',warrantyTerms:'Recorded replacement part only. Liquid and impact damage excluded.',timezone:'Asia/Karachi'};
const contact=(kind:string)=>({kind,number:kind==='C'?'':'03000000000',recipient:kind==='B'?'Demo Brother':'',permission:kind==='B',purpose:kind==='B'?'Status and pickup information only':''});
const intake=(kind='A')=>({customerName:'Demo '+kind,brand:'Demo',model:'Phone Model 12',problem:'Screen does not respond',condition:'Corner scratches',accessories:'Blue case',contact:contact(kind),estimateMinor:450000,returnFeeMinor:10000,returnFeeAgreement:'Customer agreed PKR 100 inspection if returned unrepaired.',checkInAt:new Date(Date.now()+259200000).toISOString(),acknowledgement:'Customer acknowledged condition, accessories, estimate and check-in.',photoSlots:[] as number[]});
const stamp=Date.now();
let A:any,B:any;
const cmd=(op:string,data:any={},token=A.token,id=randomUUID())=>post('/api/owner/'+op,{...data,requestId:id},token);
async function ok(op:string,data:any={},token=A.token,id?:string){const r=await cmd(op,data,token,id);assert.equal(r.status,200,JSON.stringify(r));return r.body;}

before(async()=>{
 const {createApp}=await import('../src/app');store=await import('../src/store');dbm=await import('../src/db');auth=await import('../src/auth');
 server=createApp().listen(0);await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${(server.address() as any).port}`;
});
after(()=>{server.close();dbm.db.close();rmSync(process.env.DATA_DIR!,{recursive:true,force:true});});

test('auth: register, login, wrong password, reset, session revocation',async()=>{
 let r=await post('/api/auth/register',{email:`shop-a-${stamp}@example.test`,password:pw});assert.equal(r.status,200);A=r.body;
 r=await post('/api/auth/register',{email:`shop-b-${stamp}@example.test`,password:pw});assert.equal(r.status,200);B=r.body;
 assert.notEqual(A.uid,B.uid);
 r=await post('/api/auth/register',{email:`SHOP-A-${stamp}@example.test`,password:pw});assert.equal(r.status,409);
 r=await post('/api/auth/register',{email:`short-${stamp}@example.test`,password:'short'});assert.equal(r.status,400);
 r=await post('/api/auth/login',{email:`shop-a-${stamp}@example.test`,password:pw});assert.equal(r.status,200);assert.ok(r.body.token);
 r=await post('/api/auth/login',{email:`shop-a-${stamp}@example.test`,password:'wrong-password'});assert.equal(r.status,401);
 r=await post('/api/auth/login',{email:`nobody-${stamp}@example.test`,password:pw});assert.equal(r.status,401);
 r=await post('/api/owner/getShop',{},'a.b.c');assert.equal(r.status,401);
 r=await post('/api/owner/getShop',{},A.token.slice(0,-3)+'xxx');assert.equal(r.status,401);
 // password reset: unknown e-mail gives the same answer; real link works once and revokes old sessions
 r=await post('/api/auth/reset-request',{email:`nobody-${stamp}@example.test`});assert.equal(r.status,200);
 const link=auth.createResetLink(`shop-b-${stamp}@example.test`)!;const token=link.split('#t=')[1];
 r=await post('/api/auth/reset',{token,password:'NewPassword#2026'});assert.equal(r.status,200);
 r=await post('/api/auth/reset',{token,password:'Another#2026'});assert.equal(r.status,400);
 r=await post('/api/owner/getShop',{},B.token);assert.equal(r.status,401);
 r=await post('/api/auth/login',{email:`shop-b-${stamp}@example.test`,password:'NewPassword#2026'});assert.equal(r.status,200);B=r.body;
});

test('full repair workflow, isolation, idempotency, photos and deletion',async()=>{
 await ok('onboard',shop);await ok('onboard',{...shop,name:'Other shop'},B.token);
 let r=await post('/api/owner/onboard',{...shop,requestId:randomUUID()},A.token);assert.equal(r.status,409);
 r=await post('/api/owner/getShop',{},A.token);assert.equal(r.status,200);assert.equal(r.body.name,shop.name);

 const rid=randomUUID(),input=intake();
 const concurrent=await Promise.all([cmd('createTicket',input,A.token,rid),cmd('createTicket',input,A.token,rid)]);
 assert.equal(concurrent[0].status,200,JSON.stringify(concurrent));assert.equal(concurrent[1].status,200);
 assert.equal(concurrent[0].body.ticketId,concurrent[1].body.ticketId);
 const ticketId=concurrent[0].body.ticketId,code=concurrent.find(x=>x.body.collectionCode)!.body.collectionCode;
 assert.equal(concurrent.filter(x=>x.body.collectionCode).length,1,'collection code is shown exactly once');
 assert.equal(concurrent[0].body.number,'RP-1001');
 r=await cmd('createTicket',{...input,model:'Changed'},A.token,rid);assert.equal(r.status,409,'same request id with different body is rejected');

 r=await post('/api/owner/detail',{ticketId},B.token);assert.equal(r.status,404,'cross-shop read denied');
 r=await cmd('transition',{ticketId,to:'Checking'},B.token);assert.equal(r.status,404,'cross-shop mutation denied');
 const secretRow=dbm.one<any>('SELECT * FROM secrets WHERE ticket_id=?',ticketId);
 assert.equal(secretRow.hash.length,64);assert.ok(!JSON.stringify(secretRow).includes(code));

 const c=await ok('createTicket',intake('C'));assert.ok(c.collectionCode);
 const bt=await ok('createTicket',intake('B'));const fam=await ok('issueAccess',{ticketId:bt.ticketId,scope:'family',days:30});
 r=await post('/api/track',{token:fam.token});assert.deepEqual(Object.keys(r.body).sort(),['scope','number','status','checkInAt','shop','refreshedAt'].sort());
 r=await post('/api/decision',{token:fam.token,requestId:randomUUID(),version:1,value:'approved'});assert.equal(r.status,403);
 r=await post('/api/track',{token:'RP-1001'});assert.equal(r.status,400);
 r=await post('/api/track',{token:'x'.repeat(43)});assert.equal(r.status,403);
 await ok('revokeAccess',{ticketId:bt.ticketId,scope:'family'});r=await post('/api/track',{token:fam.token});assert.equal(r.status,403);

 const quote={ticketId,diagnosis:'Display fault',items:[{description:'Replacement screen',kind:'parts',quantity:1,unitMinor:450000}]};
 await ok('transition',{ticketId,to:'Checking'});await ok('issueQuote',quote);
 r=await cmd('transition',{ticketId,to:'Repairing'});assert.equal(r.status,409,'unapproved quote cannot authorize repair');
 const cust=await ok('issueAccess',{ticketId,scope:'customer',days:30}),decision={token:cust.token,requestId:randomUUID(),version:1,value:'approved'};
 r=await post('/api/decision',decision);assert.equal(r.status,200);r=await post('/api/decision',decision);assert.equal(r.status,200,'web approval retry is idempotent');
 await ok('transition',{ticketId,to:'Repairing'});
 await ok('issueQuote',{...quote,items:[{...quote.items[0],unitMinor:500000}]});
 r=await post('/api/decision',{...decision,requestId:randomUUID()});assert.equal(r.status,409,'old quote cannot authorize revised work');
 r=await post('/api/decision',{...decision,version:2,requestId:randomUUID()});assert.equal(r.status,200);
 await ok('transition',{ticketId,to:'Repairing'});
 r=await cmd('transition',{ticketId,to:'Ready for Pickup',completed:true,checked:false});assert.equal(r.status,409);
 await ok('transition',{ticketId,to:'Ready for Pickup',completed:true,checked:true});

 const hand={ticketId,code:'WRONG',recoveryNote:'',collector:'Demo Ali',deviceMatched:true,accessoriesChecked:true,physicalHandover:true,accessories:'Case returned',paidMinor:500000,paymentMethod:'cash',warranty:{start:new Date(Date.now()+5*3600000).toISOString().slice(0,10),end:new Date(Date.now()+2592000000).toISOString().slice(0,10),covered:'Screen',exclusions:'Liquid and impact'}};
 r=await cmd('handover',hand);assert.equal(r.status,403,'wrong collection proof blocks release');
 r=await cmd('handover',{...hand,code:cust.token});assert.equal(r.status,403,'tracking token cannot authorize collection');
 const afterFail=await post('/api/owner/detail',{ticketId},A.token);assert.equal(afterFail.body.events.filter((e:any)=>e.type==='proof-failed').length,2,'failed proofs are audited');
 const hid=randomUUID();await ok('handover',{...hand,code},A.token,hid);await ok('handover',{...hand,code},A.token,hid);
 r=await post('/api/owner/detail',{ticketId},A.token);assert.equal(r.body.payments.length,1);assert.equal(r.body.events.filter((e:any)=>e.type==='handover').length,1);assert.equal(r.body.status,'Delivered');
 r=await post('/api/owner/dashboard',{},A.token);assert.equal(r.body.paidMinor,500000);assert.equal(r.body.delivered,1);
 await ok('updateShop',{...shop,warrantyTerms:'Changed default'});
 r=await post('/api/owner/detail',{ticketId},A.token);assert.equal(r.body.shop.warrantyTerms,shop.warrantyTerms,'ticket keeps original terms');
 r=await post('/api/owner/getShop',{},A.token);assert.equal(r.body.warrantyTerms,'Changed default');
 r=await cmd('createTicket',{...intake('B'),contact:{...intake('B').contact,permission:false}});assert.equal(r.status,400);
 dbm.run('UPDATE access SET expires_at=? WHERE hash=?','2000-01-01T00:00:00.000Z',createHash('sha256').update(cust.token).digest('hex'));
 r=await post('/api/track',{token:cust.token});assert.equal(r.status,403,'expired token rejected');
 r=await post('/api/owner/detail',{ticketId});assert.equal(r.status,401,'signed-out request denied');

 // list / search / history
 r=await post('/api/owner/list',{},A.token);assert.equal(r.status,200);assert.equal(r.body.total,2);
 r=await post('/api/owner/list',{history:true},A.token);assert.equal(r.body.total,1);assert.equal(r.body.tickets[0].id,ticketId);
 r=await post('/api/owner/list',{query:'demo c'},A.token);assert.equal(r.body.total,1);
 r=await post('/api/owner/list',{query:'rp-1001',history:true},A.token);assert.equal(r.body.total,1);
 r=await post('/api/owner/list',{query:'zzz'},A.token);assert.equal(r.body.total,0);
 r=await post('/api/owner/list',{},B.token);assert.equal(r.body.total,0,'other shop sees nothing');

 // photos
 const sharp=(await import('sharp')).default;const img=await sharp({create:{width:32,height:32,channels:3,background:'#0B6B57'}}).png().toBuffer();
 const uploadId=randomUUID();r=await cmd('upload',{slot:0,base64:img.toString('base64')},A.token,uploadId);assert.equal(r.status,200,JSON.stringify(r));
 r=await cmd('upload',{slot:0,base64:img.toString('base64')},A.token,uploadId);assert.equal(r.status,200,'same image retry ok');
 const other=await sharp({create:{width:40,height:40,channels:3,background:'#ff0000'}}).png().toBuffer();
 r=await cmd('upload',{slot:0,base64:other.toString('base64')},A.token,uploadId);assert.equal(r.status,409,'different image for used slot rejected');
 r=await cmd('upload',{slot:1,base64:Buffer.from('not an image').toString('base64')},A.token);assert.equal(r.status,400);
 const pic=await ok('createTicket',{...intake(),photoSlots:[0]},A.token,uploadId);
 r=await post('/api/owner/photo',{ticketId:pic.ticketId,slot:0},B.token);assert.equal(r.status,404,'cross-shop photo denied');
 r=await post('/api/owner/photo',{ticketId:pic.ticketId,slot:0},A.token);assert.equal(r.status,200);assert.equal(Buffer.from(r.body.base64,'base64')[0],255,'JPEG');
 r=await cmd('createTicket',{...intake(),photoSlots:[0]});assert.equal(r.status,400,'incomplete upload prevents ticket');
 // abandoned upload cleanup
 const abandoned=randomUUID();await ok('upload',{slot:2,base64:img.toString('base64')},A.token,abandoned);
 const rel=dbm.one<any>('SELECT path FROM uploads WHERE id=?',`${abandoned}_2`).path;const file=path.join(dbm.photoDir,rel);assert.ok(existsSync(file));
 dbm.run('UPDATE uploads SET created_at=? WHERE id=?','2000-01-01T00:00:00.000Z',`${abandoned}_2`);store.maintenance();
 assert.ok(!existsSync(file),'abandoned image removed');assert.ok(existsSync(path.join(dbm.photoDir,dbm.one<any>('SELECT path FROM uploads WHERE id=?',`${uploadId}_0`).path)),'confirmed image kept');

 // account deletion
 const bTicket=await ok('createTicket',intake('C'),B.token);const bAccess=await ok('issueAccess',{ticketId:bTicket.ticketId,scope:'customer',days:30,customerPermission:true},B.token);
 r=await cmd('deleteAccount',{confirmation:'DELETE MY ACCOUNT',password:'wrong'},B.token);assert.equal(r.status,401,'deletion needs the password');
 r=await cmd('deleteAccount',{confirmation:'DELETE MY ACCOUNT',password:'NewPassword#2026'},B.token);assert.equal(r.status,200);
 r=await post('/api/track',{token:bAccess.token});assert.equal(r.status,403,'deletion blocks private access immediately');
 r=await post('/api/owner/list',{},B.token);assert.equal(r.status,403);
 const before_=dbm.one<any>('SELECT purge_after p FROM deletion_requests WHERE uid=?',B.uid).p;
 await cmd('deleteAccount',{confirmation:'DELETE MY ACCOUNT',password:'NewPassword#2026'},B.token);
 assert.equal(dbm.one<any>('SELECT purge_after p FROM deletion_requests WHERE uid=?',B.uid).p,before_,'retry does not delay purge');
 store.maintenance();assert.ok(dbm.one('SELECT 1 FROM shops WHERE uid=?',B.uid),'not purged before 7 days');
 dbm.run('UPDATE deletion_requests SET purge_after=? WHERE uid=?','2000-01-01T00:00:00.000Z',B.uid);store.maintenance();
 for(const t of ['shops','users','access','commands','counters'])assert.equal(dbm.one(`SELECT 1 FROM ${t} WHERE ${t==='users'?'id':'uid'}=?`,B.uid),undefined,t+' purged');
 assert.equal(dbm.one('SELECT 1 FROM tickets WHERE uid=?',B.uid),undefined);
 assert.ok(dbm.one('SELECT 1 FROM tickets WHERE uid=?',A.uid),'other shop untouched');
 r=await post('/api/owner/getShop',{},B.token);assert.equal(r.status,401,'deleted account cannot sign in');
 assert.ok(readdirSync(path.join(dbm.dataDir,'backups')).some(f=>f.endsWith('.db')),'daily backup written');
});

test('extend the agreed time: rules, audit trail, customer view',async()=>{
 const t=await ok('createTicket',intake(),A.token);const id=t.ticketId;
 const future=(h:number)=>new Date(Date.now()+h*3600000).toISOString();
 let r=await cmd('extendTime',{ticketId:id,checkInAt:future(-1),reason:'Part delayed'});assert.equal(r.status,400,'past time rejected');
 r=await cmd('extendTime',{ticketId:id,checkInAt:future(96),reason:''});assert.equal(r.status,400,'reason required');
 r=await cmd('extendTime',{ticketId:id,checkInAt:future(96),reason:'Part delayed'},B.token);assert.notEqual(r.status,200,'other shop cannot change it');
 const newTime=future(96),rid=randomUUID();
 await ok('extendTime',{ticketId:id,checkInAt:newTime,reason:'Part delayed',informed:'phone call'},A.token,rid);
 await ok('extendTime',{ticketId:id,checkInAt:newTime,reason:'Part delayed',informed:'phone call'},A.token,rid);
 r=await post('/api/owner/detail',{ticketId:id},A.token);
 assert.equal(r.body.checkInAt,newTime);assert.equal(r.body.timeChanges.length,1,'retry is idempotent');
 assert.equal(r.body.events.filter((e:any)=>e.type==='time-change').length,1);
 assert.match(r.body.events.at(-1).note,/Part delayed/);
 const cust=await ok('issueAccess',{ticketId:id,scope:'customer',days:30,customerPermission:true},A.token);
 r=await post('/api/track',{token:cust.token});assert.equal(r.body.checkInAt,newTime);assert.ok(r.body.timeChanged.previousCheckInAt);
 r=await cmd('extendTime',{ticketId:id,checkInAt:newTime,reason:'Same again'});assert.equal(r.status,400,'same time rejected');
 const fresh=await ok('createTicket',intake('B'),A.token);const fam=await ok('issueAccess',{ticketId:fresh.ticketId,scope:'family',days:30},A.token);
 r=await post('/api/track',{token:fam.token});assert.equal(r.body.timeChanged,undefined,'unchanged tickets expose no timeChanged');
});

test('request hardening',async()=>{
 let r=await fetch(base+'/api/track',{method:'GET'});assert.equal(r.status,405);
 r=await fetch(base+'/api/track',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}'});assert.equal(r.status,415);
 r=await fetch(base+'/api/track',{method:'POST',headers:{'Content-Type':'application/json'},body:'{bad'});assert.equal(r.status,400);
 r=await fetch(base+'/api/nothing',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,404);
 r=await fetch(base+'/api/track',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pad:'x'.repeat(4500000)})});assert.equal(r.status,413);
 const res=await fetch(base+'/api/track',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.match(res.headers.get('cache-control')||'',/no-store/);
 const health=await fetch(base+'/healthz');assert.equal(health.status,200);
});

test('rate limiting',async()=>{
 let last=0;for(let i=0;i<12;i++){last=(await post('/api/auth/login',{email:`rl-${stamp}@example.test`,password:'x'})).status;}
 assert.equal(last,429);
});
