export async function readRelayJson(response,maxBytes=4096){
 if(!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')||'')||!response.body){
  await response.body?.cancel().catch(()=>{});
  return null;
 }
 const reader=response.body.getReader(),chunks=[];
 try{
  let size=0;
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maxBytes){await reader.cancel();return null;}
   chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }catch{return null;}finally{reader.releaseLock();}
}
