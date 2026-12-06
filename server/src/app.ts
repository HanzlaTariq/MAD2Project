import express,{type Request,type Response,type NextFunction} from 'express';
import path from 'node:path';
import {existsSync} from 'node:fs';
import {ZodError} from 'zod';
import {AppError,ensure,digest} from './domain';
import {schemas,tracking,webDecision,credentials,resetRequest,resetConfirm} from './schemas';
import * as service from './store';
import * as auth from './auth';

const dev=process.env.DEV_CORS==='true';
const csp="default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export function createApp(){
 const app=express();
 app.disable('x-powered-by');
 if(process.env.TRUST_PROXY)app.set('trust proxy',process.env.TRUST_PROXY==='true'?true:Number(process.env.TRUST_PROXY)||process.env.TRUST_PROXY);
 app.get('/healthz',(_req,res)=>{res.json({ok:true});});

 const api=express.Router();
 api.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store, max-age=0').set('Pragma','no-cache').set('Referrer-Policy','no-referrer').set('X-Content-Type-Options','nosniff');
  const origin=req.get('origin');const allowed=(process.env.WEB_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
  if(origin&&(allowed.includes(origin)||(dev&&/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?$/.test(origin))))res.set('Access-Control-Allow-Origin',origin).set('Vary','Origin');
  res.set('Access-Control-Allow-Headers','Content-Type, Authorization').set('Access-Control-Allow-Methods','POST, OPTIONS');
  if(req.method==='OPTIONS'){res.status(204).send('');return;}
  next();
 });
 api.use(express.json({limit:'4400000b',type:'application/json',strict:true}));
 api.use(async(req:Request,res:Response,next:NextFunction)=>{
  try{
   ensure(req.method==='POST','POST is required.',405);ensure(req.is('application/json'),'JSON is required.',415);
   service.rateLimit(`ip:${req.ip||req.socket.remoteAddress}`,180);
   const ip=String(req.ip||req.socket.remoteAddress||'');const p=req.path;let result:any;const body=req.body??{};
   if(p==='/track'){const d=tracking.parse(body);service.rateLimit(`token:${digest(d.token)}`,60);result=service.track(d.token);}
   else if(p==='/decision'){const d=webDecision.parse(body);service.rateLimit(`decision:${digest(d.token)}`,10);result=service.customerDecision(d);}
   else if(p==='/auth/register'){const d=credentials.parse(body);result=auth.register(d.email,d.password,ip);}
   else if(p==='/auth/login'){const d=credentials.parse(body);result=auth.login(d.email,d.password,ip);}
   else if(p==='/auth/reset-request'){const d=resetRequest.parse(body);result=auth.requestReset(d.email,ip);}
   else if(p==='/auth/reset'){const d=resetConfirm.parse(body);result=auth.confirmReset(d.token,d.password,ip);}
   else if(p==='/auth/logout-all'){const header=req.get('authorization')||'';ensure(header.startsWith('Bearer '),'Please sign in.',401);result=auth.signOutEverywhere(auth.verifyToken(header.slice(7)).uid);}
   else if(p.startsWith('/owner/')){
    const header=req.get('authorization')||'';ensure(header.startsWith('Bearer '),'Please sign in.',401);
    const user=auth.verifyToken(header.slice(7));service.rateLimit(`owner:${user.uid}`,120);
    const op=p.replace(/^\/owner\//,'') as keyof typeof schemas;ensure(Object.hasOwn(schemas,op),'Unknown operation.',404);const d=schemas[op].parse(body);
    if(op==='getShop')result={...service.getShop(user.uid),email:user.email};
    else if(op==='list')result=service.listTickets(user.uid,d);
    else if(op==='dashboard')result=service.dashboard(user.uid,d);
    else if(op==='detail')result=service.detail(user.uid,(d as any).ticketId);
    else if(op==='photo')result=service.photo(user.uid,d);
    else if(op==='upload')result=await service.upload(user.uid,d);
    else if(op==='deleteAccount'){auth.verifyPassword(user.uid,(d as any).password);result=service.deleteAccount(user.uid);}
    else result=service.ownerCommand(user.uid,op,d);
   }else throw new AppError(404,'Unknown operation.');
   res.json(result);
  }catch(e){next(e);}
 });
 api.use((e:any,_req:Request,res:Response,_next:NextFunction)=>{
  if(e instanceof ZodError){res.status(400).json({error:e.issues.map(i=>i.message).slice(0,3).join(' ')});return;}
  if(e instanceof AppError){res.status(e.status).json({error:e.message});return;}
  if(e?.type==='entity.too.large'){res.status(413).json({error:'Request too large.'});return;}
  if(e?.type==='entity.parse.failed'){res.status(400).json({error:'Invalid JSON.'});return;}
  // Never log request bodies, bearer credentials, private tokens or customer data.
  console.error('RepairProof operation failed',e instanceof Error?e.name:'UnknownError');
  res.status(500).json({error:'Save could not be confirmed. Check your connection and retry the same action.'});
 });
 app.use('/api',api);

 // Customer website (built by `npm --prefix customer_web run build`).
 const web=path.resolve(process.env.WEB_DIR||path.join(__dirname,'../../customer_web/dist'));
 if(existsSync(web)){
  app.use((_req,res,next)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':csp});next();});
  app.use(express.static(web,{index:false}));
  app.get(/.*/,(_req,res)=>{res.sendFile(path.join(web,'index.html'));});
 }
 return app;
}
