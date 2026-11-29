import {get} from 'node:http';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {healthChecks} from './health-probe.mjs';

function probe(port,name){
  return new Promise(resolve=>{
    const unreachable=()=>resolve({check:name,ok:false,code:'PROBE_UNREACHABLE'});
    const invalid=()=>resolve({check:name,ok:false,code:'PROBE_RESPONSE_INVALID'});
    const req=get(`http://localhost:${port}/health/${name}`,{agent:false,signal:AbortSignal.timeout(5000)},res=>{
      let raw='',bytes=0;
      res.on('data',chunk=>{
        bytes+=chunk.length;
        if(bytes>2048){invalid();res.destroy();return;}
        raw+=chunk.toString('utf8');
      });
      res.on('error',unreachable);
      res.on('end',()=>{
        try{
          const {check,ok,code}=JSON.parse(raw);
          if(check!==name||typeof ok!=='boolean'||typeof code!=='string'||!/^[A-Z_]{2,48}$/.test(code)||
            ok!==(code==='OK')||res.statusCode!==(ok?200:503)){invalid();return;}
          resolve({check,ok,code});
        }catch{invalid();}
      });
    });
    req.on('error',unreachable);
  });
}

export async function probeHealth(port,selected='all'){
  if(!Number.isInteger(port)||port<1||port>65535||!['all',...healthChecks].includes(selected)){
    return {ok:false,code:'PROBE_CONFIG_INVALID'};
  }
  const checks=await Promise.all((selected==='all'?healthChecks:[selected]).map(name=>probe(port,name)));
  return {ok:checks.every(check=>check.ok),checks};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  const selected=args.length===0?'all':args.length===2&&args[0]==='--check'?args[1]:'';
  const result=await probeHealth(Number(process.env.READX_EXAM_PORT||5186),selected);
  console.log(JSON.stringify(result));
  if(!result.ok)process.exitCode=1;
}
