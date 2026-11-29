import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createServer,request as httpRequest} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createExamService} from './exam-service.mjs';
import {createTossCheckoutStore,initializeTossCheckoutDatabase} from './toss-checkout.mjs';
import {createTossCheckoutHandler} from './toss-checkout-http.mjs';
import {createTuitionPaymentRelay} from './tuition-payment-relay.mjs';
import {createTuitionRefunds} from './tuition-refunds.mjs';
import {createPrivacyVault} from './privacy-vault.mjs';
import {changeIncidentControl,incidentStatusReader} from './incident-control.mjs';

const syntheticPassword='Checkout-Fixture-2026-Synthetic';
const checkoutOrigin='https://pay.example.test',returnUrl='https://academy.example.test/#/parent/account';
const orderId=()=> 'RXC-'+randomUUID().replaceAll('-','');
const paymentKey='synthetic-toss-payment-key-01';
const refundId=()=> 'RXF-'+randomUUID().replaceAll('-','');
const wire=(kind,id,extra={})=>({kind:'readx-tuition-'+kind,orderId:id,...extra});
const orderData=(at,amount=140000)=>({amount,currency:'KRW',expiresAt:at+600_000,returnUrl});
const receipt=(id,amount=140000,key=paymentKey)=>({orderId:id,amount:String(amount),paymentKey:key});
const refundBody=(f,id,providerReceipt,amount,remaining,idForRefund=refundId())=>({
 refundId:idForRefund,amount,currency:'KRW',expectedRefundable:remaining,expiresAt:f.now()+900_000,
 paymentHash:createHash('sha256').update(JSON.stringify([f.settings.merchantId,providerReceipt.transactionId])).digest('hex'),
});
const listen=async(handler)=>{
 const server=createServer(handler);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {origin:'http://127.0.0.1:'+server.address().port,
  async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
};

async function fixture(t,mock,{live=false,refundEnabled=false,settlementCycle,incidentCheck}={}){
 const dir=await mkdtemp(join(tmpdir(),'readx-toss-checkout-')),dbPath=join(dir,'orders.sqlite');
 const settings={mode:live?'live':'test',checkoutOrigin,returnUrl,merchantId:'toss-checkout-fixture',relayToken:'7'.repeat(64),proxyToken:'6'.repeat(64),
  secretKey:'test_gsk_fixture_not_a_real_key',clientKey:'test_gck_fixture_not_a_real_key',
  vaultKeys:{activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}},
  paymentVariant:'CARD-TRANSFER',agreementVariant:'AGREEMENTS',taxMode:'full',refundEnabled,settlementCycle};
 let at=Date.UTC(2026,10,27,0),store,server;
 const now=()=>at,advance=ms=>{at+=ms;};
 const config={dbPath,settings,now,request:mock,incidentCheck};
 initializeTossCheckoutDatabase(config);
 const service=()=>createTossCheckoutStore(config);
 store=service();
 const start=async()=>listen(createTossCheckoutHandler({settings,store,incidentCheck}));
 server=await start();
 t.after(async()=>{await server.close();store.stop();await rm(dir,{recursive:true,force:true});});
 const proxy=(url,options={})=>request(new URL(url).pathname+new URL(url).search,options);
 const request=(path,{headers,method,body,signal}={})=>new Promise((resolve,reject)=>{
  const req=httpRequest(server.origin+path,{method,signal,headers:{Host:new URL(checkoutOrigin).host,...headers}},res=>{
   const chunks=[];
   res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);
   res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})));
  });
  req.on('error',reject);
  req.end(body?.toString());
 });
 const relay=async(body,token=settings.relayToken,expected=200)=>{
  const res=await request('/relay',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal(res.status,expected);
  return res.json();
 };
 const form=(location,fields,origin=checkoutOrigin)=>request(location.replace('/pay/','/approve/'),{method:'POST',
  headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields)});
 const restart=async()=>{await server.close();store.stop();store=service();server=await start();};
 const approved=(id,amount,at,key=paymentKey,changes={})=>({orderId:id,totalAmount:amount,balanceAmount:amount,
  mId:settings.merchantId,currency:'KRW',status:'DONE',method:'카드',approvedAt:new Date(at).toISOString(),
  lastTransactionKey:'toss-fixture-approval-123',paymentKey:key,cancels:null,card:{number:'DO-NOT-SAVE-PROVIDER-CARD'},...changes});
 return {now,advance,settings,dbPath,config,request,relay,form,approved,proxy,restart,link:(id,key)=>store.linkPaymentKey(id,key)};
}

test('incident isolation stops checkout and the authenticated relay across restart and keeps a previously armed order',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'readx-pay-incident-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const path=join(folder,'checkout.incident-control.ndjson');
 const change=(action,opts)=>changeIncidentControl({path,action,...opts});
 change('initialize');
 const calls=[];
 let recheckIsolation,interpose=false,failFirst=true;
 const f=await fixture(t,async(url,options)=>{
  calls.push(options.method);
  if(options.method==='GET'){
   if(interpose)recheckIsolation=change('isolate',{reference:'PAYMENT-RECHECK-01',confirmed:true});
   return Response.json({}, {status:503});
  }
  if(failFirst){failFirst=false;return Response.json({}, {status:503});}
  const body=JSON.parse(options.body);
  return Response.json(f.approved(body.orderId,body.amount,f.now()));
 },{incidentCheck:incidentStatusReader(path)});
 const id=orderId();
 const session=await f.relay(wire('checkout-open',id,orderData(f.now())));
 const pay=new URL(session.checkoutUrl).pathname;
 assert.equal((await f.form(pay,receipt(id))).status,303);
 const isolated=change('isolate',{reference:'PAYMENT-DRILL-01',confirmed:true});
 await f.restart();
 const page=await f.request(pay);
 assert.equal(page.status,503);
 assert.match(await page.text(),/결제창 점검 중/);
 assert.equal((await f.form(pay,receipt(id))).status,503);
 await f.relay(wire('order-lookup',id),'invalid',403);
 await f.relay(wire('order-lookup',id),undefined,503);
 assert.deepEqual(calls,[]);
 change('resume',{reference:'PAYMENT-REVIEW-01',incidentId:isolated.incidentId,confirmed:true});
 assert.equal((await f.relay(wire('order-lookup',id))).status,'unpaid');
 f.advance(11000);
 interpose=true;
 await f.relay(wire('order-lookup',id),undefined,503);
 assert.deepEqual(calls,['POST','GET']);
 const ledger=new DatabaseSync(f.dbPath,{readOnly:true});
 try{assert.equal(ledger.prepare('SELECT attempts FROM checkout_orders WHERE id=?').get(id).attempts,1);}
 finally{ledger.close();}
 interpose=false;
 change('resume',{reference:'PAYMENT-REVIEW-02',incidentId:recheckIsolation.incidentId,confirmed:true});
 assert.equal((await f.relay(wire('order-lookup',id))).status,'paid');
 assert.equal((await f.relay(wire('order-lookup',id))).status,'paid');
 assert.deepEqual(calls,['POST','GET','GET','POST']);
});

test('the hosted checkout requires the approved Host and TLS proxy header even for authenticated relay requests',async t=>{
 const f=await fixture(t,()=>{throw Error('No provider calls expected');},{live:true});
 const data=wire('checkout-open',orderId(),orderData(f.now()));
 const headers={Authorization:'Bearer '+f.settings.relayToken,'Content-Type':'application/json'};
 const post=extra=>f.request('/relay',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)});
 assert.equal((await post({})).status,404);
 assert.equal((await post({'X-Forwarded-Proto':'http','X-ReadX-Checkout-Proxy':f.settings.proxyToken})).status,404);
 const trusted={'X-Forwarded-Proto':'https','X-ReadX-Checkout-Proxy':f.settings.proxyToken};
 assert.equal((await post({...trusted,Host:'outside.example.test'})).status,404);
 assert.equal((await post({...trusted,Authorization:'Bearer '+f.settings.proxyToken})).status,403);
 assert.match((await (await post(trusted)).json()).checkoutUrl,/^https:\/\/pay\.example\.test\/pay\//);
});

test('Toss hosted checkout validates callback and buyer confirmation before the academy lookup submits anything',async t=>{
 const calls=[];
 const f=await fixture(t,async(url,options)=>{
  calls.push({url,options});
  const {orderId:id,amount}=JSON.parse(options.body);
  return Response.json(f.approved(id,amount,f.now()));
 });
 const id=orderId(),data=orderData(f.now());
 await f.relay(wire('checkout-open',id,data),'invalid',403);
 await f.relay(wire('checkout-open',id,{...data,returnUrl:'https://other.example.test/'}),undefined,400);
 const session=await f.relay(wire('checkout-open',id,data));
 assert.deepEqual(await f.relay(wire('checkout-open',id,data)),session);
 assert.equal((await f.relay(wire('checkout-open',id,{...data,amount:1}))).status,'mismatch');
 assert.equal(session.expiresAt,data.expiresAt);assert.equal(session.amount,data.amount);
 const page=new URL(session.checkoutUrl).pathname;
 assert.equal((await f.request(page.replace(/.$/,'z'))).status,404);
 const checkout=await f.request(page);
 const markup=await checkout.text();
 assert.equal(checkout.status,200);assert.equal(checkout.headers.get('cache-control'),'no-store');
 assert.equal(checkout.headers.get('referrer-policy'),'no-referrer');
 assert.match(checkout.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.match(markup,/https:\/\/js\.tosspayments\.com\/v2\/standard/);
 assert.match(markup,/결제 수단 선택/);
 assert.ok(!markup.includes(f.settings.secretKey)&&!markup.includes(f.settings.relayToken));
 const authorization=page.replace('/pay/','/auth/');
 assert.equal((await f.request(authorization+'?'+new URLSearchParams(receipt(id,130000)))).status,404);
 const duplicate=new URLSearchParams(receipt(id));duplicate.append('amount','140000');
 assert.equal((await f.request(authorization+'?'+duplicate)).status,404);
 const approval=await f.request(authorization+'?'+new URLSearchParams(receipt(id)));
 assert.equal(approval.status,200);assert.equal(approval.headers.get('referrer-policy'),'same-origin');
 assert.match(await approval.text(),/결제 승인 요청 보내기/);
 assert.equal((await f.form(page,receipt(id),'https://other.example.test')).status,404);
 assert.equal((await f.relay(wire('order-lookup',id))).status,'unpaid');
 const armed=await f.form(page,receipt(id));
 assert.equal(armed.status,303);assert.equal(armed.headers.get('location'),page.replace('/pay/','/result/'));
 assert.equal((await f.form(page,receipt(id,140000,'another-fixture-payment-key'))).status,404);
 assert.equal(calls.length,0);
 f.advance(2000);
 const paid=await f.relay(wire('order-lookup',id));
 assert.deepEqual(paid,{kind:'readx-tuition-order-status',orderId:id,merchantId:f.settings.merchantId,
  status:'paid',currency:'KRW',amount:140000,paidAt:f.now(),method:'card',transactionId:'toss-fixture-approval-123'});
 assert.deepEqual(await f.relay(wire('checkout-close',id)),paid);
 assert.deepEqual(await f.relay(wire('order-lookup',id)),paid);
 assert.equal(calls.length,1);
 const [{url,options}]=calls;
 assert.equal(url,'https://api.tosspayments.com/v1/payments/confirm');
 assert.equal(options.method,'POST');
 assert.equal(options.headers.Authorization,'Basic '+Buffer.from(f.settings.secretKey+':').toString('base64'));
 assert.equal(options.headers['Idempotency-Key'],'readx-confirm-'+id);
 assert.deepEqual(JSON.parse(options.body),{orderId:id,paymentKey,amount:140000});
 assert.match(await (await f.request(armed.headers.get('location'))).text(),/결제사 승인이 확인되었습니다/);
 const inspection=new DatabaseSync(f.dbPath,{readOnly:true});
 try{
  const text=JSON.stringify(inspection.prepare('SELECT * FROM checkout_orders').all());
  for(const sensitive of [paymentKey,'toss-fixture-approval-123','DO-NOT-SAVE-PROVIDER-CARD',page.split('/').at(-1)])assert.ok(!text.includes(sensitive));
 }finally{inspection.close();}
});

test('Toss checkout closure and restart retain pending approvals and never resubmit after the close fence',async t=>{
 const calls=[];
 let mode='lost',authorize,resume;
 const held=new Promise(resolve=>{resume=resolve;});
 const arrived=new Promise(resolve=>{authorize=resolve;});
 const f=await fixture(t,async(url,options)=>{
  calls.push({url,options});
  if(options.method==='POST'){authorize();await held;throw Error('synthetic lost approval response');}
  if(mode==='lost')return Response.json({code:'NOT_FOUND_PAYMENT'},{status:404});
  const extra=mode==='mismatch'?{mId:'wrong-merchant'}:{};
  return Response.json(f.approved(id,140000,approvedAt,paymentKey,extra));
 });
 const unopened=orderId(),data=orderData(f.now());
 assert.equal((await f.relay(wire('checkout-close',unopened))).status,'closed');
 assert.equal((await f.relay(wire('checkout-open',unopened,data))).status,'closed');
 const unattempted=orderId(),first=await f.relay(wire('checkout-open',unattempted,data));
 const firstPage=new URL(first.checkoutUrl).pathname;
 assert.equal((await f.form(firstPage,receipt(unattempted))).status,303);
 assert.equal((await f.relay(wire('checkout-close',unattempted))).status,'closed');
 assert.equal((await f.form(firstPage,receipt(unattempted))).status,404);
 assert.equal(calls.length,0);
 const id=orderId(),order=await f.relay(wire('checkout-open',id,data));
 assert.equal((await f.form(new URL(order.checkoutUrl).pathname,receipt(id))).status,303);
 f.advance(1000);
 const approvedAt=f.now(),pending=f.relay(wire('order-lookup',id));
 await arrived;
 try{assert.equal((await f.relay(wire('checkout-close',id))).status,'unpaid');}
 finally{resume();}
 assert.equal((await pending).status,'unpaid');
 assert.deepEqual(calls.map(call=>call.options.method),['POST']);
 await f.restart();
 assert.throws(()=>createTossCheckoutStore(f.config),/잠금/);
 assert.throws(()=>initializeTossCheckoutDatabase(f.config),/exists/i);
 f.advance(610_000);
 assert.equal((await f.relay(wire('checkout-close',id))).status,'unpaid');
 mode='mismatch';
 assert.equal((await f.relay(wire('order-lookup',id))).status,'mismatch');
 mode='confirmed';
 const paid=await f.relay(wire('checkout-close',id));
 assert.equal(paid.status,'paid');assert.equal(paid.paidAt,approvedAt);
 assert.deepEqual(calls.map(call=>call.options.method),['POST','GET','GET','GET']);
 assert.ok(calls.slice(1).every(call=>call.url==='https://api.tosspayments.com/v1/payments/'+paymentKey));
 assert.deepEqual(await f.relay(wire('order-lookup',id)),paid);
});

test('the academy worker connects Toss approval, part and full refunds, and settlement without rewriting tuition',async t=>{
 const calls=[],refundCalls=[],settlementCalls=[];
 let providerPayment;
 const f=await fixture(t,async(url,options)=>{
  if(new URL(url).pathname==='/v1/settlements'){
   assert.equal(options.method,'GET');
   settlementCalls.push(url);
   const {mId,orderId,currency,method,approvedAt,totalAmount,cancels}=providerPayment;
   const base={mId,orderId,currency,method,approvedAt,soldDate:'2026-11-27',paidOutDate:'2026-12-01',paymentKey,
    card:{number:'SYNTHETIC-SETTLEMENT-CARD'}};
   return Response.json([{...base,transactionKey:'toss-fixture-approval-123',amount:totalAmount,payOutAmount:136800,cancel:null},
    ...cancels.map((cancel,index)=>({...base,transactionKey:cancel.transactionKey,amount:-cancel.cancelAmount,
     payOutAmount:index===0?-39000:-98000,cancel}))]);
  }else if(url.endsWith('/confirm')){
   const data=JSON.parse(options.body);calls.push(data);
   providerPayment={...f.approved(data.orderId,data.amount,Math.floor(f.now()/1000)*1000,data.paymentKey),
    taxFreeAmount:data.amount,isPartialCancelable:true};
  }else if(options.method==='POST'){
   assert.ok(url.endsWith('/'+paymentKey+'/cancel'));
   const data=JSON.parse(options.body);
   assert.equal(data.refundableAmount,providerPayment.balanceAmount);
   assert.equal(data.taxFreeAmount,data.cancelAmount);
   assert.equal(data.currency,'KRW');
   refundCalls.push({data,key:options.headers['Idempotency-Key']});
   const transactionKey='synthetic-refund-transaction-'+refundCalls.length;
   const balance=providerPayment.balanceAmount-data.cancelAmount;
   providerPayment={...providerPayment,balanceAmount:balance,taxFreeAmount:balance,status:balance?'PARTIAL_CANCELED':'CANCELED',
    lastTransactionKey:transactionKey,cancels:[...(providerPayment.cancels??[]),{
     cancelAmount:data.cancelAmount,taxFreeAmount:data.taxFreeAmount,cancelReason:data.cancelReason,transactionKey,
     cancelStatus:'DONE',cancelRequestId:null,canceledAt:new Date(Math.floor(f.now()/1000)*1000).toISOString(),
    }]};
  }
  return Response.json(providerPayment);
 },{refundEnabled:true,settlementCycle:'daily'});
 const relay=createTuitionPaymentRelay({url:checkoutOrigin+'/relay',token:f.settings.relayToken,merchantId:f.settings.merchantId,
  checkoutOrigin,returnUrl,checkoutOnly:true,refundEnabled:true,settlementEnabled:true,request:f.proxy});
 const service=createExamService({dbPath:':memory:',privacyMode:'synthetic',timer:false,tuitionPaymentRelay:relay,now:f.now});
 const academy=await listen(service.handler);
 t.after(async()=>{await academy.close();service.close();});
 function client(){
  let cookie='';
  return async(path,body,expected=200)=>{
   const res=await fetch(academy.origin+'/api/exam'+path,{method:body===undefined?'GET':'POST',
    headers:{Origin:academy.origin,Cookie:cookie,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
   cookie=res.headers.get('set-cookie')?.split(';')[0]??cookie;
   const result=await res.json();
   assert.equal(res.status,expected,JSON.stringify(result));
   return result;
  };
 }
 const owner=client(),parent=client();
 await owner('/setup',{username:'checkout_owner',name:'가상 원장',password:syntheticPassword});
 const record=await owner('/roster',{student:{name:'가상 학생',username:'checkout_student',password:syntheticPassword},
  parent:{name:'가상 보호자',username:'checkout_parent',password:syntheticPassword}});
 await parent('/login',{username:'checkout_parent',password:syntheticPassword});
 const proof={confirmed:true,currentPassword:syntheticPassword};
 const issue=async period=>{
  const {invoice}=await owner('/tuition',{studentId:record.student.id,period,amount:140000,
   reference:'CHECKOUT-CHARGE',retentionReference:'CHECKOUT-RETENTION',retentionUntil:f.now()+3600000,requestId:randomUUID(),...proof});
  const path='/tuition/'+invoice.id;
  const share=(row,publish)=>owner(path+'/guardian-release',{revision:row.revision,publish,
   recipientKey:row.guardianSharing.recipientKey,reference:'CHECKOUT-SHARE',requestId:randomUUID(),...proof});
  await share(invoice,true);
  const current=(await owner(path)).invoice;
  assert.equal(current.paymentLookupConfigured,undefined);
  const guardian=async()=> (await parent('/tuition/guardian')).invoices.find(row=>row.id===invoice.id);
  await parent('/tuition/guardian/'+invoice.id+'/checkout',{revision:(await guardian()).onlinePayment.revision,amount:140000,confirmed:true});
  await service.runTuitionCheckout();
  const online=(await guardian()).onlinePayment;
  assert.equal(online.status,'open');
  const payPath=new URL(online.url).pathname;
  const id=payPath.split('/')[2];
  assert.equal((await f.form(payPath,receipt(id))).status,303);
  return {path,share,guardian,id};
 };
 const withdrawn=await issue('2026-11');
 await withdrawn.share((await owner(withdrawn.path)).invoice,false);
 await service.runTuitionCheckout();
 assert.equal(await withdrawn.guardian(),undefined);
 assert.equal((await owner(withdrawn.path)).invoice.onlineCheckout,undefined);
 assert.equal((await owner(withdrawn.path)).invoice.paid,0);assert.equal(calls.length,0);
 const paid=await issue('2026-12');
 assert.equal(calls.length,0);f.advance(15001);
 await service.runTuitionCheckout();await service.runTuitionCheckout();
 assert.deepEqual(calls,[{paymentKey,orderId:paid.id,amount:140000}]);
 assert.equal((await paid.guardian()).balance,0);
 const complete=(await owner(paid.path)).invoice;
 assert.deepEqual([complete.paid,complete.balance,complete.entries.length],[140000,0,1]);
 assert.equal(complete.onlineCheckout,undefined);
 f.advance(700);
 const refund=async(invoice,amount,label)=>{
  const input={revision:invoice.revision,targetId:invoice.entries[0].id,amount,requestId:randomUUID(),reference:label,...proof};
  await parent(paid.path+'/refund-request',input,403);
  const pending=(await owner(paid.path+'/refund-request',input)).invoice;
  assert.equal(pending.providerRefund.status,'requested');
  await service.runTuitionRefund();await service.runTuitionRefund();
  const result=(await owner(paid.path)).invoice;
  await owner(paid.path+'/refund-request',input);
  await service.runTuitionRefund();
  assert.equal(result.providerRefund.status,'refunded');
  assert.equal(refundCalls.at(-1).data.cancelReason,'ReadX refund '+pending.providerRefund.refundId);
  assert.equal(refundCalls.at(-1).key,'readx-refund-'+pending.providerRefund.refundId);
  return result;
 };
 const partial=await refund(complete,40000,'CHECKOUT-REFUND-1');
 assert.deepEqual([partial.paid,partial.refunded,partial.balance,partial.entries.length],[140000,40000,0,2]);
 assert.equal((await paid.guardian()).refunded,40000);
 const full=await refund(partial,100000,'CHECKOUT-REFUND-2');
 assert.deepEqual([full.paid,full.refunded,full.balance,full.entries.length],[140000,140000,0,3]);
 assert.equal((await paid.guardian()).refunded,140000);
 assert.equal(refundCalls.length,2);
 const query={from:'2026-11-27',through:'2026-11-27',reference:'CHECKOUT-SETTLEMENT',requestId:randomUUID(),...proof};
 const settlementPath='/tuition/settlement';
 await parent(settlementPath,query,403);
 const job=await owner(settlementPath,query);
 await service.runTuitionSettlement();
 assert.equal((await owner(settlementPath)).job.status,'waiting');
 f.advance(15001);
 await service.runTuitionSettlement();
 const result=await owner(settlementPath);
 assert.equal(result.job.id,job.id);
 assert.equal(result.job.status,'ready');
 assert.equal(result.scope,'checkout');
 assert.deepEqual(result.report.counts,{matched:3,amount_mismatch:0,details_mismatch:0,provider_only:0,ledger_only:0});
 assert.deepEqual(result.report.providerTotals,{receive:140000,refund:140000,fees:200,payout:-200});
 assert.equal(settlementCalls.length,1);
 assert.ok(!JSON.stringify(result).includes(paymentKey)&&!JSON.stringify(result).includes('SYNTHETIC-SETTLEMENT-CARD'));
 assert.deepEqual((await owner(paid.path)).invoice.entries,full.entries);
});

test('Toss settlement binds weekly sales to the requested Korean transaction dates and returns one consistent snapshot',async t=>{
 let release,providerCalls=0,malformed=false;
 const providerReply=new Promise(resolve=>{release=resolve;});
 const f=await fixture(t,async(url,options)=>{
  providerCalls++;
  const target=new URL(url);
  assert.equal(target.origin,'https://api.tosspayments.com');
  assert.equal(target.pathname,'/v1/settlements');
  assert.deepEqual(Object.fromEntries(target.searchParams),{startDate:'2026-11-16',endDate:'2026-11-22',dateType:'soldDate',page:'1',size:'501'});
  assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Basic '+Buffer.from(f.settings.secretKey+':').toString('base64'));
  await providerReply;
  const approvedAt='2026-11-17T15:00:00Z';
  const base={mId:f.settings.merchantId,currency:'KRW',method:'계좌이체',approvedAt,soldDate:'2026-11-22',
   paidOutDate:'2026-11-25',amount:20000,payOutAmount:19500,paymentKey,card:{number:'DO-NOT-SEND-MASKED-CARD'}};
  const rows=Array.from({length:51},(_,i)=>({...base,orderId:orderId(),transactionKey:'toss-fixture-'+i}));
  if(malformed)return Response.json([...rows,rows[0]]);
  return Response.json([...rows,{...base,orderId:'unrelated-merchant-order',transactionKey:'foreign-id'},
   {...base,orderId:orderId(),transactionKey:'next-day-receive',approvedAt:'2026-11-18T15:00:00Z'}]);
 },{settlementCycle:'weekly'});
 const query={kind:'readx-tuition-settlement-query',queryId:randomUUID(),currency:'KRW',basis:'transaction_day',
  from:'2026-11-16',through:'2026-11-18',page:1,limit:50};
 await f.relay(query,'invalid',403);
 await f.relay({...query,through:'2026-12-22'},undefined,400);
 await f.relay(query,undefined,202);
 await f.relay(query,undefined,202);
 await f.relay({...query,through:'2026-11-17'},undefined,400);
 assert.equal(providerCalls,1);
 release();
 const first=await f.relay(query);
 assert.equal(first.total,51);assert.equal(first.rows.length,50);assert.equal(first.complete,false);
 assert.deepEqual(await f.relay(query),first);
 const secondQuery={...query,page:2,snapshot:first.snapshot,cursor:first.next};
 await f.relay({...secondQuery,cursor:first.next+'x'},undefined,400);
 const last=await f.relay(secondQuery);
 assert.equal(last.rows[0].transactionId,'toss-fixture-50');
 assert.equal(last.complete,true);assert.equal(last.next,null);
 assert.ok(!JSON.stringify([first,last]).includes(paymentKey)&&!JSON.stringify([first,last]).includes('DO-NOT-SEND-MASKED-CARD'));
 assert.equal(providerCalls,1);
 await f.restart();
 await f.relay(secondQuery,undefined,202);
 malformed=true;
 await f.relay(query,undefined,202);
 await f.relay(query,undefined,400);
 assert.equal(providerCalls,2);
});

test('Toss monthly settlement splits sales windows and reports no partial statement after a failed second window',async t=>{
 const calls=[];
 let mode='retry';
 const f=await fixture(t,async url=>{
  const query=new URL(url).searchParams;
  const start=query.get('startDate'),end=query.get('endDate');
  calls.push([start,end]);
  if(start==='2026-10-20')return Response.json([]);
  if(mode==='retry')return Response.json({code:'TOO_MANY_REQUESTS'},{status:429});
  return Response.json([{mId:f.settings.merchantId,currency:'KRW',orderId:orderId(),transactionKey:'late-sale-confirmed',
   method:'카드',approvedAt:'2026-11-15T00:30:00+09:00',soldDate:'2026-11-30',paidOutDate:null,
   amount:25000,payOutAmount:24750,cancel:null}]);
 },{settlementCycle:'monthly'});
 f.advance(5*86_400_000);
 const query={kind:'readx-tuition-settlement-query',queryId:randomUUID(),currency:'KRW',basis:'transaction_day',
  from:'2026-10-20',through:'2026-11-15',page:1,limit:50};
 await f.relay(query,undefined,202);
 assert.deepEqual(calls,[['2026-10-20','2026-11-19'],['2026-11-20','2026-11-30']]);
 mode='ready';
 await f.relay(query,undefined,202);
 const result=await f.relay(query);
 assert.equal(result.total,1);
 assert.deepEqual(result.rows.map(({amount,fee,payoutAmount,payoutDay})=>[amount,fee,payoutAmount,payoutDay]),[[25000,250,24750,null]]);
 assert.deepEqual(calls.slice(2),calls.slice(0,2));
});

test('a lost Toss refund reply is found by cancellation reason after restart and cannot trigger a second write after closure',async t=>{
 const writes=[];
 let state,started,unblock,checkMissing=false;
 const sent=new Promise(resolve=>{started=resolve;});
 const pause=new Promise(resolve=>{unblock=resolve;});
 const f=await fixture(t,async(url,options)=>{
  if(url.endsWith('/confirm')){
   const {orderId:id,amount:total}=JSON.parse(options.body);
   state={...f.approved(id,total,f.now()),taxFreeAmount:total,isPartialCancelable:true};
   return Response.json(state);
  }
  if(options.method==='GET')return Response.json(checkMissing?{...state,balanceAmount:140000,taxFreeAmount:140000,
   status:'DONE',cancels:null,lastTransactionKey:'toss-fixture-approval-123'}:state);
  const data=JSON.parse(options.body);
  writes.push(data);
  const canceledAt=new Date(f.now()).toISOString();
  state={...state,balanceAmount:110000,taxFreeAmount:110000,status:'PARTIAL_CANCELED',
   lastTransactionKey:'refund-verified-at-provider',cancels:[{cancelReason:data.cancelReason,cancelAmount:30000,taxFreeAmount:30000,
    cancelStatus:'DONE',transactionKey:'refund-verified-at-provider',canceledAt,cancelRequestId:null}]};
  started();await pause;
  throw Error('synthetic refund response loss');
 },{refundEnabled:true});
 const id=orderId(),session=await f.relay(wire('checkout-open',id,orderData(f.now())));
 await f.form(new URL(session.checkoutUrl).pathname,receipt(id));
 const paid=await f.relay(wire('order-lookup',id));
 f.advance(10000);
 const body=refundBody(f,id,paid,30000,140000);
 await f.relay(wire('refund-apply',id,{...body,paymentHash:'a'.repeat(64)}),undefined,400);
 const canceled=refundBody(f,id,paid,30000,140000);
 assert.equal((await f.relay(wire('refund-close',id,canceled))).status,'closed');
 assert.equal((await f.relay(wire('refund-apply',id,canceled))).status,'closed');
 const request=f.relay(wire('refund-apply',id,body),undefined,503);
 await sent;
 try{assert.equal((await f.relay(wire('refund-close',id,body))).status,'pending');}
 finally{unblock();}
 await request;
 await f.restart();
 f.advance(60000);
 checkMissing=true;
 assert.equal((await f.relay(wire('refund-apply',id,body))).status,'pending');
 checkMissing=false;
 const result=await f.relay(wire('refund-close',id,body));
 assert.equal(result.status,'refunded');assert.equal(result.refundTransactionId,'refund-verified-at-provider');
 assert.deepEqual(await f.relay(wire('refund-status',id,body)),result);
 assert.equal(writes.length,1);
 const db=new DatabaseSync(f.dbPath,{readOnly:true});
 try{
  const text=JSON.stringify([db.prepare('SELECT * FROM checkout_orders').all(),db.prepare('SELECT * FROM checkout_refunds').all()]);
  for(const secret of [paymentKey,'refund-verified-at-provider'])assert.ok(!text.includes(secret));
 }finally{db.close();}
});

test('Toss refund rejects a changed provider balance and older receipts link a verified payment key without writing to the provider',async t=>{
 let state,changed=false;
 const calls=[];
 const f=await fixture(t,async(url,options)=>{
  calls.push(options.method);
  if(url.endsWith('/confirm')){
   const {orderId:id,amount:total}=JSON.parse(options.body);
   state={...f.approved(id,total,f.now()),taxFreeAmount:total,isPartialCancelable:true};
  }else if(url.endsWith('/cancel'))throw Error('A mismatched refund must never be submitted');
  else if(!url.endsWith('/'+paymentKey))return Response.json({...state,orderId:orderId()});
  if(!changed)return Response.json(state);
  return Response.json({...state,balanceAmount:110000,taxFreeAmount:110000,status:'PARTIAL_CANCELED',
   lastTransactionKey:'someone-elses-refund',cancels:[{cancelReason:'Different refund requested from provider',
    cancelAmount:30000,taxFreeAmount:30000,cancelStatus:'DONE',transactionKey:'someone-elses-refund'}]});
 });
 const id=orderId(),session=await f.relay(wire('checkout-open',id,orderData(f.now())));
 await f.form(new URL(session.checkoutUrl).pathname,receipt(id));
 const paid=await f.relay(wire('order-lookup',id));
 f.settings.refundEnabled=true;
 const db=new DatabaseSync(f.dbPath),context={tenantId:'toss-checkout:'+f.settings.merchantId,id};
 try{
  const vault=createPrivacyVault({keyring:f.settings.vaultKeys,production:true});
  const saved=db.prepare('SELECT secret FROM checkout_orders WHERE id=?').get(id);
  const legacy=vault.open(JSON.parse(saved.secret),context).receipt;
  db.prepare('UPDATE checkout_orders SET secret=? WHERE id=?').run(JSON.stringify(vault.seal(legacy,context)),id);
 }finally{db.close();}
 await f.restart();
 const body=refundBody(f,id,paid,30000,140000);
 await f.relay(wire('refund-apply',id,body),undefined,400);
 assert.equal((await f.relay(wire('refund-close',id,body))).status,'closed');
 assert.equal(await f.link(id,'different-payment-key'),false);
 assert.equal(await f.link(id,paymentKey),true);
 assert.deepEqual(await f.relay(wire('order-lookup',id)),paid);
 const second=refundBody(f,id,paid,30000,140000);
 changed=true;
 assert.equal((await f.relay(wire('refund-apply',id,second))).status,'mismatch');
 assert.equal((await f.relay(wire('refund-close',id,second))).status,'closed');
 assert.deepEqual(calls,['POST','GET','GET','GET']);
});

test('the hosted refund configuration limits refund options to orders created through its own checkout path',()=>{
 const relay=createTuitionPaymentRelay({url:checkoutOrigin+'/relay',token:'synthetic-relay-key',merchantId:'fixture',
  checkoutOrigin,returnUrl,refundEnabled:true,checkoutOnly:true});
 const refunds=createTuitionRefunds({client:relay.refund});
 const base={kind:'receive',source:'payment_relay',method:'card',amount:100000,providerPaymentHash:'d'.repeat(64)};
 const external={...base,id:randomUUID(),providerOrderId:'RX-'+'1'.repeat(32),reference:'EXTERNAL-RECEIPT'};
 const hosted={...base,id:randomUUID(),providerOrderId:'RXC-'+'2'.repeat(32),reference:'HOSTED-RECEIPT'};
 const invoice={id:randomUUID(),amount:200000,retentionUntil:30000,revision:0,entries:[external,hosted]};
 assert.deepEqual(refunds.view(invoice).refundOptions,[{id:hosted.id,reference:hosted.reference,amount:100000}]);
 assert.throws(()=>refunds.validateRequest(invoice,{targetId:external.id,amount:100000,revision:0,
  requestId:randomUUID(),reference:'EXTERNAL-REFUND-TEST'},20000),/환불 가능한 금액/);
});
