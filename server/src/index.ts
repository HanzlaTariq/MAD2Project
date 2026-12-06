import {createApp} from './app';
import {maintenance} from './store';

const port=Number(process.env.PORT||8787),host=process.env.HOST||'0.0.0.0';
const app=createApp();
app.listen(port,host,()=>console.log(`RepairProof server listening on http://${host}:${port}`));
const daily=()=>{try{maintenance();}catch(e){console.error('RepairProof maintenance failed',e instanceof Error?e.message:'unknown');}};
setTimeout(daily,30000).unref();
setInterval(daily,24*3600*1000).unref();
