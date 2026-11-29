import {randomBytes,timingSafeEqual} from 'node:crypto';
import {isCheckoutOrderId,isCheckoutPaymentKey,isCheckoutToken} from './toss-checkout.mjs';

const sdk='https://js.tosspayments.com/v2/standard';
const orderName='ReadX 수강료';
const formatter=new Intl.NumberFormat('ko-KR');
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const publicJson=value=>JSON.stringify(value).replace(/</g,'\\u003c');
const same=(value,expected)=>typeof value==='string'&&Buffer.byteLength(value)===Buffer.byteLength(expected)&&
 timingSafeEqual(Buffer.from(value),Buffer.from(expected));
const loopback=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
const maxBody=4096;

async function smallBody(req){
 let size=0;const chunks=[];
 for await(const chunk of req){
  size+=chunk.length;
  if(size>maxBody)throw Error();
  chunks.push(chunk);
 }
 return Buffer.concat(chunks).toString('utf8');
}

const pageStyle=':root{font:16px/1.6 system-ui,sans-serif;color:#163346;background:#f3f7f6}'+
 'body{margin:0;padding:24px}main{max-width:30rem;margin:6vh auto;background:white;padding:clamp(20px,5vw,36px);'+
 'border:1px solid #c7d7d5;border-radius:16px}h1{margin:0;font-size:1.6rem}p{margin:0.7rem 0}'+
 'strong{display:block;font-size:1.6rem;margin:1rem 0}button{font:inherit;color:white;background:#14564e;border:0;'+
 'padding:0.65rem 1rem;border-radius:8px;margin:0.5rem 0}button[disabled]{opacity:0.6}a{color:#14564e;display:block;margin-top:12px}';

const render=(title,body)=>'<!doctype html><html lang="ko"><meta charset="utf-8">'+
 '<meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html(title)+'</title>'+
 '<style>'+pageStyle+'</style><main><h1>'+html(title)+'</h1>'+body+'</main></html>';

function paymentPage({settings,amount,id,token,nonce}){
 const endpoint=settings.checkoutOrigin+'/auth/'+id+'/'+token;
 const model={clientKey:settings.clientKey,amount,orderId:id,orderName,successUrl:endpoint,
  failUrl:settings.checkoutOrigin+'/fail/'+id+'/'+token,paymentVariant:settings.paymentVariant,
  agreementVariant:settings.agreementVariant,taxFreeAmount:settings.taxMode==='full'?amount:0};
 return render('ReadX 수강료 납부','<strong>'+formatter.format(amount)+'원</strong>'+
  '<p>결제 수단 인증을 마친 뒤 승인 요청을 제출하면 학원에서 결제 결과를 확인합니다.</p>'+
  '<button id="open-payment" type="button">결제 수단 선택</button><p id="pay-status" role="status"></p>'+
  '<a href="'+html(settings.returnUrl)+'">학원 계정으로 돌아가기</a>'+
  '<script nonce="'+nonce+'" src="'+sdk+'"></script><script nonce="'+nonce+'">(()=>{'+
  'const config='+publicJson(model)+';'+
  'const open=document.getElementById("open-payment"), status=document.getElementById("pay-status");'+
  'open.addEventListener("click", async () => {'+
  '  open.disabled=true; status.textContent="결제창을 여는 중입니다.";' +
  '  try {'+
  '    const sdk=window.TossPayments(config.clientKey);'+
  '    const widgets=sdk.widgets({customerKey:window.TossPayments.ANONYMOUS});'+
  '    await widgets.setAmount({currency:"KRW",value:config.amount});'+
  '    const windowHandle=await widgets.renderPaymentWindow({orderName:config.orderName,'+
  '      variantKey:{paymentMethod:config.paymentVariant,agreement:config.agreementVariant}});'+
  '    status.textContent="";'+
  '    let started=false;'+
  '    windowHandle.on("cancel", () => { windowHandle.destroy(); open.disabled=false; });'+
  '    windowHandle.on("paymentRequest", async ({paymentMethod}) => {'+
  '      if(started) return;'+
  '      if(!["CARD","TRANSFER"].includes(paymentMethod?.method)||paymentMethod?.card?.easyPay) {'+
  '        status.textContent="카드 또는 계좌이체를 선택해 주세요."; return;'+
  '      }'+
  '      started=true;'+
  '      try {'+
  '        await widgets.requestPayment({orderId:config.orderId,orderName:config.orderName,windowTarget:"self",'+
  '          successUrl:config.successUrl,failUrl:config.failUrl,taxFreeAmount:config.taxFreeAmount});'+
  '      } catch {started=false; status.textContent="인증 창을 열지 못했습니다. 결제 수단을 다시 확인해 주세요.";}'+
  '    });'+
  '  } catch {open.disabled=false; status.textContent="결제창에 연결하지 못했습니다. 다시 시도해 주세요.";}'+
  '});})();</script>');
}

function receiptParams(params){
 if(['paymentKey','orderId','amount'].some(key=>params.getAll(key).length!==1))return null;
 const paymentKey=params.get('paymentKey'),orderId=params.get('orderId'),amount=params.get('amount');
 return isCheckoutPaymentKey(paymentKey)&&isCheckoutOrderId(orderId)&&/^[1-9][0-9]{0,9}$/.test(amount)?
  {paymentKey,orderId,amount}:null;
}

export function createTossCheckoutHandler({settings,store,onError=()=>{},incidentCheck=()=> 'OK'}){
 const origin=new URL(settings.checkoutOrigin);
 const returnLink='<a href="'+html(settings.returnUrl)+'">학원 계정으로 돌아가기</a>';
 const resultPage=(title,message)=>render(title,'<p>'+html(message)+'</p>'+returnLink);
 const baseHeaders={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'X-Robots-Tag':'noindex, nofollow'};
 const csp="default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'";
 const providerHosts='https://*.tosspayments.com https://*.toss.im';
 const send=(res,code,type,body,policy=csp,referrer='no-referrer')=>res.writeHead(code,{...baseHeaders,'Content-Type':type,
  'Content-Security-Policy':policy,'Referrer-Policy':referrer}).end(body);
 const json=(res,status,value)=>send(res,status,'application/json; charset=utf-8',JSON.stringify(value));
 const webpage=(res,status,markup,policy,referrer)=>send(res,status,'text/html; charset=utf-8',markup,policy,referrer);
 const redirect=(res,location)=>res.writeHead(303,{...baseHeaders,'Content-Security-Policy':csp,Location:location}).end();
 const missing=res=>webpage(res,404,resultPage('결제창을 열 수 없습니다','학원 계정에서 현재 청구 상태를 확인하세요.'));
 const paused=res=>webpage(res,503,resultPage('결제창 점검 중','점검이 끝난 뒤 학원 계정에서 주문 상태를 확인하세요.'));
 const deferred=res=>json(res,503,{error:'checkout_unavailable'});
 const relay=async(req,res)=>{
  if(req.method!=='POST'||!same(req.headers.authorization,'Bearer '+settings.relayToken)||
     !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,403,{error:'relay_denied'});
  if(incidentCheck()!=='OK')return deferred(res);
  let body;
  try{body=JSON.parse(await smallBody(req));}catch{return json(res,400,{error:'invalid_request'});}
  if(incidentCheck()!=='OK')return deferred(res);
  if(body?.kind==='readx-tuition-settlement-query'){
   const page=store.settlement(body);
   if(page?.pending)return json(res,202,{status:'pending'});
   return page?json(res,200,page):json(res,400,{error:'invalid_settlement_request'});
  }
  if(!isCheckoutOrderId(body?.orderId))return json(res,400,{error:'invalid_order'});
  let result;
  switch(body.kind){
   case 'readx-tuition-checkout-open':result=store.open(body);break;
   case 'readx-tuition-order-lookup':result=await store.lookup(body.orderId);break;
   case 'readx-tuition-checkout-close':result=await store.close(body.orderId);break;
   case 'readx-tuition-refund-apply':result=await store.refund(body,'apply');break;
   case 'readx-tuition-refund-status':result=await store.refund(body,'status');break;
   case 'readx-tuition-refund-close':result=await store.refund(body,'close');break;
  }
  if(incidentCheck()!=='OK')return deferred(res);
  if(result?.retry)return json(res,503,{error:'pending_verification'});
  return result?json(res,200,result):json(res,400,{error:'invalid_request'});
 };
 return async(req,res)=>{
  try{
   if(!loopback.has(req.socket.remoteAddress)||req.headers.host!==origin.host||settings.mode==='live'&&
      (req.headers['x-forwarded-proto']!=='https'||!same(req.headers['x-readx-checkout-proxy'],settings.proxyToken)))return missing(res);
   if(typeof req.url!=='string'||req.url.length>3200||!req.url.startsWith('/')||req.url.startsWith('//'))return missing(res);
   const path=new URL(req.url,origin);
   if(path.hash)return missing(res);
   if(path.pathname==='/relay'&&!path.search)return await relay(req,res);
   if(incidentCheck()!=='OK')return paused(res);
   const [,route,id,token]=path.pathname.split('/');
   if(!id||!token||path.pathname!=='/'+route+'/'+id+'/'+token)return missing(res);
   const order=store.view(id,token);
   if(!order)return missing(res);
   if(route==='fail'&&req.method==='GET')return webpage(res,200,resultPage('결제 인증을 완료하지 못했습니다','학원 계정에서 상태를 확인하고 다시 시도하세요.'));
   if(route==='result'&&req.method==='GET'&&!path.search){
    const message=order.state==='paid'?'결제사 승인이 확인되었습니다. 학원 계정에서 수납 상태를 확인하세요.':
      '학원 서버가 결제 결과를 확인 중입니다. 계정에서 상태를 확인하세요.';
    return webpage(res,200,resultPage('결제 처리 상태',message));
   }
   if(route==='approve'&&req.method==='POST'&&!path.search){
    if(req.headers.origin!==settings.checkoutOrigin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']||''))return missing(res);
    let params;
    try{params=new URLSearchParams(await smallBody(req));}catch{return missing(res);}
    if(incidentCheck()!=='OK')return paused(res);
    const receipt=receiptParams(params);
    if(!receipt||!store.arm(id,token,receipt))return missing(res);
    return redirect(res,'/result/'+id+'/'+token);
   }
   if(route==='auth'&&req.method==='GET'){
    const receipt=receiptParams(path.searchParams);
    if(!receipt||receipt.orderId!==id||receipt.amount!==String(order.amount))return missing(res);
    if(order.state!=='ready')return redirect(res,'/result/'+id+'/'+token);
    const fields=Object.entries(receipt).map(([key,value])=>'<input type="hidden" name="'+key+'" value="'+html(value)+'">').join('');
    return webpage(res,200,render('결제 승인 요청','<strong>'+formatter.format(order.amount)+'원</strong>'+
     '<form method="post" action="/approve/'+id+'/'+token+'">'+fields+'<button>결제 승인 요청 보내기</button></form>'+returnLink),
     csp,'same-origin');
   }
   if(route==='pay'&&req.method==='GET'&&!path.search){
    if(order.state!=='ready')return redirect(res,'/result/'+id+'/'+token);
    const nonce=randomBytes(16).toString('base64');
    return webpage(res,200,paymentPage({settings,amount:order.amount,id,token,nonce}),
     csp+"; script-src 'nonce-"+nonce+"' 'strict-dynamic' https://js.tosspayments.com; frame-src "+providerHosts+
     '; connect-src '+providerHosts+'; img-src data: '+providerHosts);
   }
   return missing(res);
  }catch{
   onError();
   if(!res.headersSent)return json(res,503,{error:'checkout_unavailable'});
   res.end();
  }
 };
}
