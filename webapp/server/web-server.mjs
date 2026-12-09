import {createServer} from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import {extname,relative,resolve,sep} from 'node:path';
import {sha256} from './production-binding.mjs';
import {handleLocalHealth} from './health-probe.mjs';
import {readPublicAssets} from './public-assets.mjs';

const contentTypes={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2',
  '.wav':'audio/wav','.mp3':'audio/mpeg'
};

function audioRange(value,length){
  if(typeof value!=='string')return null;
  const match=/^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if(!match||!match[1]&&!match[2])return null;
  const [,first,last]=match;
  if(!first){
    const suffix=Number(last);
    return !suffix||!length?{unsatisfied:true}:{start:Math.max(0,length-suffix),end:length-1};
  }
  const start=Number(first),end=last?Math.min(Number(last),length-1):length-1;
  return start>end?{unsatisfied:true}:{start,end};
}

function assetNotFound(res){
  res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
  res.end('파일을 찾을 수 없습니다.');
}

export async function createReadxServer({service,dist,allowRequest=()=>true,cacheControl='no-cache',approvedIndexSha256,approvedAssets,checkHealth,assetCheckIntervalMs=5*60_000}) {
  const root=await realpath(dist);
  const indexPath=resolve(root,'index.html');
  if(!(await stat(indexPath)).isFile())throw Error('먼저 npm run build를 실행해 주세요.');
  let approvedIndex;
  if(approvedIndexSha256){
    if(await realpath(indexPath)!==indexPath)throw Error('승인된 운영 번들은 실제 파일이어야 합니다.');
    approvedIndex=await readFile(indexPath);
    if(sha256(approvedIndex)!==approvedIndexSha256||
      approvedAssets&&approvedAssets.get('index.html')!==approvedIndexSha256){
      throw Error('승인된 운영 번들과 시작할 파일이 일치하지 않습니다.');
    }
  }
  let assetsChanged=false;
  const localHealth=name=>{
    const result=checkHealth(name);
    return name==='ready'&&assetsChanged&&result==='OK'?'BUNDLE_ASSETS_CHANGED':result;
  };
  const server=createServer(async(req,res)=>{
    let path;
    try{path=new URL(req.url,'http://localhost').pathname;}catch{res.writeHead(400);res.end();return;}
    if(checkHealth&&handleLocalHealth(req,res,path,localHealth))return;
    if(!allowRequest(req,res))return;
    if(path.startsWith('/api/exam/'))return service.handler(req,res);
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    let requested;
    try{requested=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));}
    catch{assetNotFound(res);return;}
    if(!requested.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    const expectedHash=approvedAssets?.get(relative(root,requested).split(sep).join('/'));
    if(approvedAssets&&!expectedHash){assetNotFound(res);return;}
    try{
      const isApprovedIndex=approvedIndex&&requested===indexPath;
      const file=isApprovedIndex?indexPath:await realpath(requested);
      if(expectedHash&&!isApprovedIndex&&(file!==requested||!(await stat(file)).isFile())){
        throw Error('배포 자산 경로가 변경되었습니다.');
      }
      if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
      const data=approvedIndex&&file===indexPath?approvedIndex:await readFile(file);
      if(expectedHash&&!isApprovedIndex&&sha256(data)!==expectedHash)throw Error('배포 자산 내용이 변경되었습니다.');
      const contentType=contentTypes[extname(file).toLowerCase()]??'application/octet-stream';
      const headers={'Content-Type':contentType,'Content-Length':data.length,
        'X-Content-Type-Options':'nosniff','Cache-Control':cacheControl};
      if(contentType.startsWith('audio/')){
        headers['Accept-Ranges']='bytes';
        // No validator is attached to this response, so If-Range falls back to the full representation.
        const range=req.method==='GET'&&req.headers['if-range']===undefined?audioRange(req.headers.range,data.length):null;
        if(range?.unsatisfied){
          res.writeHead(416,{...headers,'Content-Length':0,'Content-Range':'bytes */'+data.length});
          res.end();return;
        }
        if(range){
          const part=data.subarray(range.start,range.end+1);
          res.writeHead(206,{...headers,'Content-Length':part.length,'Content-Range':`bytes ${range.start}-${range.end}/${data.length}`});
          res.end(part);return;
        }
      }
      res.writeHead(200,headers);
      res.end(req.method==='HEAD'?undefined:data);
    }catch{
      if(!expectedHash){assetNotFound(res);return;}
      assetsChanged=true;
      res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
      res.end('운영 파일을 확인하는 동안 이 자료를 제공할 수 없습니다.');
    }
  });
  if(approvedAssets&&checkHealth){
    let timer,closed=false;
    const scheduleCheck=()=>{
      timer=setTimeout(checkAssets,assetCheckIntervalMs);
      timer.unref();
    };
    async function checkAssets(){
      if(closed||assetsChanged)return;
      try{
        if(await realpath(root)!==root)throw Error();
        const {files}=await readPublicAssets(root);
        if(files.size!==approvedAssets.size||[...approvedAssets].some(([name,hash])=>files.get(name)!==hash)){
          assetsChanged=true;
        }
      }catch{assetsChanged=true;}
      if(!closed&&!assetsChanged)scheduleCheck();
    }
    server.once('listening',scheduleCheck);
    server.once('close',()=>{closed=true;clearTimeout(timer);});
  }
  return server;
}
