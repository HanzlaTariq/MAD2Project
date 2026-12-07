const base=import.meta.env.VITE_API_BASE||'/api';
export async function post<T>(path:string,data:unknown,bearer?:string):Promise<T>{
 const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(bearer?{Authorization:`Bearer ${bearer}`}:{})},body:JSON.stringify(data),cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 let json;try{json=await r.json();}catch{throw Error('Cannot reach the repair service. Please try again.');}
 if(!r.ok)throw Error(json.error||'This request could not be completed.');return json as T;
}
export function takeToken(){const hash=new URLSearchParams(location.hash.slice(1));const token=hash.get('t')||'';if(location.hash)history.replaceState(null,'',location.pathname+location.search);return token;}

// crypto.randomUUID() only exists on HTTPS/localhost; the LAN demo uses plain http, so fall back to getRandomValues.
export function uuid():string{const c=globalThis.crypto;if(typeof c.randomUUID==='function')return c.randomUUID();const b=c.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;}
