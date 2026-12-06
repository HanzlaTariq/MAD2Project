import {randomBytes,randomUUID,scryptSync,createHmac,timingSafeEqual} from 'node:crypto';
import {AppError,ensure,digest} from './domain';
import {db,one,run,jwtSecret} from './db';
import {rateLimit} from './store';

const TOKEN_DAYS=30;
const now=()=>new Date().toISOString();
const b64=(v:Buffer|string)=>Buffer.from(v).toString('base64url');

function hashPassword(password:string,salt=randomBytes(16)){return `scrypt$${salt.toString('base64url')}$${scryptSync(password.normalize('NFKC'),salt,64,{N:16384,r:8,p:1}).toString('base64url')}`;}
function checkPassword(password:string,stored:string){
 const [kind,salt,hash]=stored.split('$');if(kind!=='scrypt'||!salt||!hash)return false;
 const a=Buffer.from(hash,'base64url'),b=scryptSync(password.normalize('NFKC'),Buffer.from(salt,'base64url'),64,{N:16384,r:8,p:1});
 return a.length===b.length&&timingSafeEqual(a,b);
}
// Used so unknown e-mail addresses take as long as wrong passwords.
const dummyHash=hashPassword('not-a-real-password');

function sign(uid:string,ver:number){
 const header=b64(JSON.stringify({alg:'HS256',typ:'JWT'})),iat=Math.floor(Date.now()/1000);
 const payload=b64(JSON.stringify({sub:uid,ver,iat,exp:iat+TOKEN_DAYS*86400}));
 return `${header}.${payload}.${createHmac('sha256',jwtSecret()).update(`${header}.${payload}`).digest('base64url')}`;
}
export function verifyToken(token:string):{uid:string;email:string}{
 const fail=()=>new AppError(401,'Session expired. Please sign in again.');
 const parts=token.split('.');if(parts.length!==3)throw fail();
 const expected=createHmac('sha256',jwtSecret()).update(`${parts[0]}.${parts[1]}`).digest();const given=Buffer.from(parts[2],'base64url');
 if(given.length!==expected.length||!timingSafeEqual(given,expected))throw fail();
 let p:any;try{p=JSON.parse(Buffer.from(parts[1],'base64url').toString());}catch{throw fail();}
 if(typeof p.sub!=='string'||typeof p.exp!=='number'||p.exp<Date.now()/1000)throw fail();
 const user=one<{id:string;email:string;ver:number}>('SELECT id,email,ver FROM users WHERE id=?',p.sub);
 if(!user||user.ver!==p.ver)throw fail();
 return {uid:user.id,email:user.email};
}

const emailOk=(e:string)=>e.length<=160&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const clean=(e:unknown)=>String(e||'').trim().toLowerCase();

export function register(email:string,password:string,ip:string){
 rateLimit(`register:${ip}`,20);
 email=clean(email);ensure(emailOk(email),'Enter a valid email address.',400);
 ensure(typeof password==='string'&&password.length>=8&&password.length<=128,'Use a password of 8 to 128 characters.',400);
 ensure(!one('SELECT 1 FROM users WHERE email=?',email),'An account with this email already exists.',409);
 const id=randomUUID();run('INSERT INTO users(id,email,pass_hash,ver,created_at) VALUES(?,?,?,0,?)',id,email,hashPassword(password),now());
 return {token:sign(id,0),email,uid:id};
}
export function login(email:string,password:string,ip:string){
 email=clean(email);rateLimit(`login-ip:${ip}`,40);rateLimit(`login:${digest(email)}`,10);
 const user=one<{id:string;pass_hash:string;ver:number}>('SELECT id,pass_hash,ver FROM users WHERE email=?',email);
 const good=checkPassword(String(password||''),user?.pass_hash||dummyHash);
 if(!user||!good)throw new AppError(401,'Email or password is incorrect.');
 return {token:sign(user.id,user.ver),email,uid:user.id};
}
export function verifyPassword(uid:string,password:string){
 const user=one<{pass_hash:string}>('SELECT pass_hash FROM users WHERE id=?',uid);
 ensure(user&&checkPassword(String(password||''),user.pass_hash),'Password is incorrect.',401);
}

// Password reset: no e-mail service is built in. The link is printed in the server log and can be created with `npm run reset-link`.
export function createResetLink(email:string):string|null{
 const user=one<{id:string}>('SELECT id FROM users WHERE email=?',clean(email));if(!user)return null;
 const token=randomBytes(32).toString('base64url');
 run('INSERT INTO reset_tokens(hash,uid,expires_at) VALUES(?,?,?)',digest(token),user.id,new Date(Date.now()+3600000).toISOString());
 return `${(process.env.PUBLIC_URL||'http://127.0.0.1:8787').replace(/\/$/,'')}/reset-password#t=${token}`;
}
export function requestReset(email:string,ip:string){
 rateLimit(`reset-ip:${ip}`,10);rateLimit(`reset:${digest(clean(email))}`,3);
 const link=createResetLink(email);if(link)console.log(`[RepairProof] Password reset link for ${clean(email)} (valid 1 hour): ${link}`);
 return {ok:true,message:'If this account exists, a password-reset link has been issued. Ask the system administrator for the link.'};
}
export function confirmReset(token:string,password:string,ip:string){
 rateLimit(`reset-confirm:${ip}`,20);
 ensure(typeof password==='string'&&password.length>=8&&password.length<=128,'Use a password of 8 to 128 characters.',400);
 const row=one<{uid:string;expires_at:string}>('SELECT uid,expires_at FROM reset_tokens WHERE hash=?',digest(token));
 ensure(row&&row.expires_at>now(),'This reset link is invalid or expired.',400);
 db.transaction(()=>{run('UPDATE users SET pass_hash=?,ver=ver+1 WHERE id=?',hashPassword(password),row!.uid);run('DELETE FROM reset_tokens WHERE uid=?',row!.uid);})();
 return {ok:true};
}
export function signOutEverywhere(uid:string){run('UPDATE users SET ver=ver+1 WHERE id=?',uid);return {ok:true};}
