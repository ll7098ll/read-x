import {peerAddress} from './access-context.mjs';

export const healthChecks=['live','ready','operations'];

export function handleLocalHealth(req,res,path,checkStatus){
  const name=healthChecks.find(check=>path==='/health/'+check);
  if(!name)return false;
  const localHost=new URL(`http://localhost:${req.socket.localPort}`).host;
  const peer=peerAddress(req);
  const forwarded=Object.keys(req.headers).some(key=>key==='forwarded'||key.startsWith('x-forwarded-'));
  const local=(peer==='127.0.0.1'||peer==='::1')&&req.headers.host===localHost&&!forwarded&&
    req.headers.origin===undefined&&req.headers['sec-fetch-site']===undefined;
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!local){res.writeHead(404);res.end();return true;}
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return true;}
  let code;
  try{code=checkStatus(name);}catch{code='PROBE_CHECK_FAILED';}
  const ok=code==='OK';
  res.writeHead(ok?200:503,{'Content-Type':'application/json; charset=utf-8'});
  res.end(req.method==='HEAD'?undefined:JSON.stringify({check:name,ok,code}));
  return true;
}
