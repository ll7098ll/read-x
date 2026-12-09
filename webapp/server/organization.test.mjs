import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import { createExamService } from './exam-service.mjs';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createTossTuitionLookup,createTuitionPaymentRelay,readTuitionPaymentRelay} from './tuition-payment-relay.mjs';
import {maintainDatabase} from './recovery-maintenance.mjs';
import {verifyPersonalStore} from './verify-personal-store.mjs';
const password='Organization-Integration-2026';
async function fixture(t, options={}) {
  let at=Date.now();const service=createExamService({privacyMode: 'synthetic',dbPath:':memory:',timer:false,now:()=>at,...options});
  const server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let closed=false;const close=async()=>{if(closed)return;closed=true;await new Promise(r=>server.close(r));service.close();};t.after(close);
  const origin=`http://127.0.0.1:${server.address().port}`;
  const client=()=>{let cookie='';return async(path,body,expected=200)=>{const res=await fetch(origin+'/api/exam'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();assert.equal(res.status,expected,JSON.stringify(data));return data;};};
  const owner=client();const setup=await owner('/setup',{name:'원장',username:'owner',password,className:'A반'});
  const a=(await owner('/org/dashboard')).classes[0];const b=(await owner('/org/classes',{name:'B반'})).class;
  const ta=(await owner('/org/teachers',{name:'A교사',username:'teacher_a',password,classIds:[a.id]})).user;
  const tb=(await owner('/org/teachers',{name:'B교사',username:'teacher_b',password,classIds:[b.id]})).user;
  const one=await owner('/roster',{classId:a.id,student:{name:'학생1',username:'student1',password},parent:{name:'보호자1',username:'parent1',password}});
  const two=await owner('/roster',{classId:b.id,student:{name:'학생2',username:'student2',password}});
  const teacherA=client(),teacherB=client(),student=client(),parent=client();
  for(const [c,name] of [[teacherA,'teacher_a'],[teacherB,'teacher_b'],[student,'student1'],[parent,'parent1']])await c('/login',{username:name,password});
  const exam=async(ids=[one.student.id])=>(await owner('/assignments',{studentIds:ids,opensAt:at-1000,closesAt:at+3600000})).assignment;
  return {owner,teacherA,teacherB,student,parent,client,a,b,one,two,ta,tb,setup,exam,close,
    paymentCheck:service.runTuitionPaymentCheck,checkout:service.runTuitionCheckout,refund:service.runTuitionRefund,
    settlement:service.runTuitionSettlement,
    setTime:value=>{at=value;},now:()=>at};
}

test('provider settlement compares only complete consistent statement pages without changing the tuition ledger',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-settlement-')),dbPath=join(dir,'academy.sqlite'),requests=[],provider=new Map();
 const merchantId='synthetic-settlement',token='synthetic-settlement-token',external='external-settlement-fixture';
 let f,mode='pending',statement=[];
 const receiver=createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=JSON.parse(raw);
  let result;
  if(body.kind==='readx-tuition-order-lookup'){
   result={kind:'readx-tuition-order-status',merchantId,orderId:body.orderId,currency:'KRW',status:'paid',method:'card',...provider.get(body.orderId)};
  }else{
   requests.push({body,auth:req.headers.authorization});
   if(mode==='pending'){res.writeHead(202).end();return;}
   const second=body.page===2,complete=second||mode==='checkout';
   result={kind:'readx-tuition-settlement-page',merchantId,queryId:body.queryId,currency:'KRW',basis:'transaction_day',from:body.from,
    through:body.through,page:body.page,snapshot:'snapshot-fixture-01',total:statement.length,complete,next:complete?null:'page-fixture-02',
    rows:second?(mode==='duplicate'?[statement[0]]:statement.slice(2)):statement.slice(0,2)};
  }
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result));
 });
 t.after(async()=>{
  await f?.close();receiver.closeAllConnections();await new Promise(r=>receiver.close(r));await rm(dir,{recursive:true,force:true});
 });
 await new Promise(r=>receiver.listen(0,'127.0.0.1',r));
 const relay=createTuitionPaymentRelay({url:`http://127.0.0.1:${receiver.address().port}/`,merchantId,token,settlementEnabled:true});
 const ring=()=>({activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}});
 const keys={auditKeyring:ring(),dataKeyring:ring(),recoveryKeyring:ring(),mfaKeyring:ring()};
 f=await fixture(t,{dbPath,tuitionPaymentRelay:relay,...keys});
 const proof={confirmed:true,currentPassword:password},from=new Date(f.now()+9*3600000).toISOString().slice(0,10);
 const issue=async(student,period,amount,n,retentionUntil=f.now()+3600000)=>{
  const invoice=(await f.owner('/tuition',{studentId:student.id,period,amount,retentionUntil,reference:'SETTLE-CHARGE',
   retentionReference:'SETTLE-RETENTION',requestId:randomUUID(),...proof})).invoice;
  provider.set(invoice.paymentOrderId,{amount,paidAt:f.now(),transactionId:'internal-provider-fixture-'+n});
  await f.owner('/tuition/'+invoice.id+'/payment-check',{reference:'SETTLE-RECEIPT-'+n,requestId:randomUUID(),revision:invoice.revision,...proof});
  await f.paymentCheck();
  return invoice;
 };
 const one=await issue(f.one.student,'2026-10',100000,1);
 const two=await issue(f.two.student,'2026-10',150000,2);
 await issue(f.one.student,'2026-11',75000,3);
 const expired=await issue(f.two.student,'2026-11',40000,4,f.now()+5);
 const row=(invoice,amount,fee)=>{
  const {paidAt,transactionId}=provider.get(invoice.paymentOrderId);
  return {kind:'receive',orderId:invoice.paymentOrderId,transactionId,occurredAt:paidAt,amount,fee,payoutAmount:amount-fee,payoutDay:from};
 };
 statement=[row(one,100000,3000),row(two,151000,4500),
  {kind:'refund',orderId:'RXC-'+'c'.repeat(32),transactionId:external,occurredAt:f.now(),amount:50000,fee:-600,payoutAmount:-49400,
   payoutDay:null,cardNumber:'discard-this-provider-field'},row(expired,40000,1200)];
 f.setTime(f.now()+10);
 const path='/tuition/settlement';
 const make=()=>({from,through:from,reference:'REVIEW-SETTLEMENT',requestId:randomUUID(),...proof});
 await f.parent(path,undefined,403);await f.teacherA(path,make(),403);await f.owner(path,{...make(),from:'2026-02-30'},400);
 await f.owner(path,{...make(),currentPassword:'wrong'},400);
 const request=make();
 const job=await f.owner(path,request);
 assert.deepEqual(await f.owner(path,request),job);assert.equal((await f.owner(path)).report,undefined);
 await f.settlement();assert.equal((await f.owner(path)).job.status,'waiting');
 f.setTime(f.now()+15000);mode='duplicate';
 await f.settlement();
 assert.equal((await f.owner(path)).job.status,'invalid');assert.equal((await f.owner(path)).report,undefined);
 assert.deepEqual(requests[0],{auth:'Bearer '+token,body:{kind:'readx-tuition-settlement-query',queryId:job.id,currency:'KRW',
  basis:'transaction_day',from,through:from,page:1,limit:50}});
 assert.deepEqual(requests[1],requests[0]);

 const before=new DatabaseSync(dbPath,{readOnly:true});
 const data=db=>JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);
 const ledger=data(before).tuitionInvoices;before.close();
 mode='good';const final=await f.owner(path,make());await f.settlement();
 const result=await f.owner(path);
 assert.equal(result.job.id,final.id);assert.equal(result.job.status,'ready');
 assert.deepEqual(result.report.counts,{matched:1,amount_mismatch:1,details_mismatch:0,provider_only:1,ledger_only:1});
 assert.deepEqual(result.report.providerTotals,{receive:251000,refund:50000,fees:6900,payout:194100});
 assert.equal(result.report.withheld,1);
 assert.equal(result.report.items.find(row=>row.status==='matched').invoiceId,one.id);
 assert.equal(result.report.items.find(row=>row.status==='amount_mismatch').ledgerAmount,150000);
 assert.ok(!JSON.stringify(result).includes(external)&&!JSON.stringify(result).includes(expired.id)&&!JSON.stringify(result).includes('discard-this-provider-field'));
 assert.equal(requests.at(-1).body.snapshot,'snapshot-fixture-01');assert.equal(requests.at(-1).body.cursor,'page-fixture-02');
 await f.owner(path+'?job='+job.id+'&offset=0',undefined,409);
 const copy=join(dir,'settlement-backup.sqlite'),db=new DatabaseSync(dbPath);
 try{
  const state=data(db);
  assert.deepEqual(state.tuitionInvoices,ledger);
  assert.ok(state.tuitionSettlementJobs[0].results.ciphertext);
  assert.ok(!JSON.stringify(state).includes(external)&&!JSON.stringify(state).includes('page-fixture-02'));
  assert.equal(verifyPersonalStore({db,dbPath,dataKeyring:keys.dataKeyring}).tuitionSettlementStatements,1);
  await backup(db,copy);
 }finally{db.close();}
 maintainDatabase({dbPath:copy,journalPath:dbPath+'.recovery.ndjson',...keys,action:'replay',reviewReference:'SETTLEMENT-RESTORE',confirmed:true,now:f.now()});
 const restored=new DatabaseSync(copy,{readOnly:true});try{assert.equal(data(restored).tuitionSettlementJobs,undefined);}finally{restored.close();}
 const audit=(await f.owner('/audit/query',{})).entries;
 assert.ok(audit.some(row=>row.route==='/tuition/settlement'&&row.category==='read'&&row.records===4));
 f.setTime(f.now()+31*60000);
 assert.deepEqual(await f.owner(path),{configured:true,job:null});
 const hosted=createTuitionPaymentRelay({url:`http://127.0.0.1:${receiver.address().port}/`,merchantId,token,
  settlementEnabled:true,checkoutOnly:true});
 Object.assign(relay.settlement,hosted.settlement);
 assert.notEqual(relay.binding,relay.settlement.binding);
 mode='checkout';
 statement=statement.slice(2,3);
 await f.owner(path,make());await f.settlement();
 const restricted=await f.owner(path);
 assert.equal(restricted.scope,'checkout');
 assert.deepEqual(restricted.report.counts,{matched:0,amount_mismatch:0,details_mismatch:0,provider_only:1,ledger_only:0});
});

test('issued tuition originals are bound to one receipt, exposed only to the current guardian, and replayed including withdrawal',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-tuition-receipt-')),dbPath=join(dir,'academy.sqlite');
 const ring=()=>({activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}});
 const keys={auditKeyring:ring(),dataKeyring:ring(),recoveryKeyring:ring(),mfaKeyring:ring()};
 const portal='https://originals.example.test/academy-receipts/',locator='external_fixture_opaque_01';
 const f=await fixture(t,{dbPath,tuitionReceiptPortal:portal,...keys});
 t.after(async()=>{await f.close();await rm(dir,{recursive:true,force:true});});
 const proof={confirmed:true,currentPassword:password},day=new Date(f.now()+9*3600000).toISOString().slice(0,10);
 const issue=async(student,period)=>{
  const invoice=(await f.owner('/tuition',{studentId:student.id,period,amount:80000,retentionUntil:f.now()+3600000,
   reference:'CHARGE-RECEIPT',retentionReference:'HOLD-RECEIPT',requestId:randomUUID(),...proof})).invoice;
  return (await f.owner('/tuition/'+invoice.id+'/entry',{kind:'receive',reference:'SAVED-PAYMENT',amount:80000,method:'bank',
   occurredAt:f.now(),revision:invoice.revision,requestId:randomUUID(),...proof})).invoice;
 };
 const current=await issue(f.one.student,'2026-11'),other=await issue(f.two.student,'2026-11');
 const path='/tuition/'+current.id,doc='/tuition/guardian/'+current.id+'/receipts';
 const register={...proof,reference:'INTERNAL-FORMS-001',requestId:randomUUID(),paymentId:current.entries[0].id,
  revision:current.revision,serial:'RECEIPT-2026-PRIVATE',subject:'가상 국어 독해',format:'academy_form',
  issueDate:day,periodStart:'2026-11-01',periodEnd:'2026-11-30',originalLocator:locator,birthDate:'ignored-fake-birth'};
 await f.parent(doc,undefined,404);await f.student(doc,undefined,403);
 await f.teacherA(path+'/receipt-register',register,403);
 await f.owner(path+'/receipt-register',{...register,originalLocator:'../../outside'},400);
 await f.owner(path+'/receipt-register',{...register,issueDate:'2026-02-30'},400);
 await f.owner(path+'/receipt-register',{...register,format:'card_slip'},409);
 await f.owner(path+'/receipt-register',{...register,currentPassword:'wrong'},400);
 const copy=join(dir,'before-registration.sqlite'),db=new DatabaseSync(dbPath);
 try{await backup(db,copy);}finally{db.close();}
 let invoice=(await f.owner(path+'/receipt-register',register)).invoice;
 const id=invoice.receipts[0].id;
 assert.equal(invoice.receipts[0].amount,80000);assert.equal(invoice.receipts[0].originalUrl,portal+locator);
 assert.equal((await f.owner(path+'/receipt-register',register)).invoice.receipts[0].id,id);
 await f.owner(path+'/receipt-register',{...register,subject:'변경 과목'},409);
 await f.owner(path+'/receipt-register',{...register,serial:'OTHER-SERIAL',revision:invoice.revision,requestId:randomUUID()},409);
 await f.owner('/tuition/'+other.id+'/receipt-register',{...register,paymentId:other.entries[0].id,
  revision:other.revision,requestId:randomUUID()},409);
 await f.owner(path+'/entry',{...proof,kind:'reverse',targetId:register.paymentId,reference:'REVERSE-RECEIPT',
  revision:invoice.revision,requestId:randomUUID()},409);
 const sharing={...proof,reference:'RELEASE-ORIGINALS',revision:invoice.revision,requestId:randomUUID(),
  publish:true,recipientKey:invoice.guardianSharing.recipientKey};
 invoice=(await f.owner(path+'/guardian-release',sharing)).invoice;
 assert.equal((await f.parent('/tuition/guardian')).invoices[0].receiptCount,1);
 const receipt=(await f.parent(doc)).receipts[0];
 assert.equal(receipt.originalUrl,portal+locator);
 assert.equal(receipt.issueReference,undefined);assert.equal(receipt.paymentId,undefined);
 const journalPath=dbPath+'.recovery.ndjson';
 const restore=()=>maintainDatabase({dbPath:copy,journalPath,...keys,action:'replay',
  reviewReference:'RECEIPT-RESTORE',confirmed:true,now:f.now()});
 restore();
 const inspect=(source,map=value=>value)=>{
  const stored=new DatabaseSync(source,{readOnly:true});
  try{return map(stored.prepare('SELECT body FROM exam_state WHERE id=1').get().body,stored);}finally{stored.close();}
 };
 assert.equal(inspect(copy,raw=>JSON.parse(raw).tuitionInvoices[0].receipts[0].id),id);
 assert.equal(inspect(dbPath,(raw,live)=>verifyPersonalStore({db:live,dbPath,dataKeyring:keys.dataKeyring}).tuitionReceiptRecords),1);
 const voided={...proof,reference:'WITHDRAW-EXTERNAL-ORIGINAL',requestId:randomUUID(),receiptId:id,revision:invoice.revision};
 invoice=(await f.owner(path+'/receipt-void',voided)).invoice;
 assert.equal((await f.owner(path+'/receipt-void',voided)).invoice.revision,invoice.revision);
 assert.deepEqual(await f.parent(doc),{receipts:[]});
 assert.equal(invoice.receipts[0].originalUrl,undefined);assert.ok(invoice.receipts[0].voidedAt);
 restore();restore();
 const restored=inspect(copy,raw=>JSON.parse(raw).tuitionInvoices[0]);
 assert.equal(restored.guardianRelease,undefined);assert.ok(restored.receipts[0].voidedAt);
 await f.owner(path+'/entry',{...proof,kind:'reverse',targetId:register.paymentId,reference:'REVERSE-AFTER-WITHDRAWAL',
  revision:invoice.revision,requestId:randomUUID()});
 const journal=await readFile(journalPath,'utf8'),raw=inspect(dbPath);
 for(const secret of [locator,register.serial,register.birthDate,register.subject]){
  assert.ok(!journal.includes(secret)&&!raw.includes(secret));
 }
 const audit=(await f.owner('/audit/query',{})).entries;
 assert.ok(audit.some(row=>row.route==='/tuition/guardian/:id/receipts'&&row.records===1&&row.subjects.includes(f.one.student.id)));
});

test('provider refunds retain one intent across ambiguous outcomes and restore only confirmed returns',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-provider-refund-')),dbPath=join(dir,'academy.sqlite'),calls=[];
 const merchantId='synthetic-refund-shop',token='synthetic-refund-token',purchase='private-purchase-transaction',returnId='private-return-transaction';
 let f,phase='retry';
 const receiver=createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  const {kind,orderId,refundId,amount,...extra}=JSON.parse(raw);
  const base={merchantId,orderId,currency:'KRW'};
  let reply;
  if(kind==='readx-tuition-order-lookup'){
   reply={...base,kind:'readx-tuition-order-status',status:'paid',amount:150000,paidAt:f.now(),method:'card',transactionId:purchase};
  }else{
   calls.push({kind,orderId,refundId,amount,...extra,authorization:req.headers.authorization});
   if(phase==='retry'){res.writeHead(503).end();return;}
   const status=phase==='closed'?'closed':phase==='pending'?'pending':'refunded';
   reply={...base,kind:'readx-tuition-refund-status',status,refundId,amount,
    paymentTransactionId:phase==='wrong'?returnId:purchase,
    ...(status==='refunded'?{destination:'original',refundedAt:f.now(),refundTransactionId:returnId}:{})};
  }
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(reply));
 });
 t.after(async()=>{
  await f?.close();receiver.closeAllConnections();await new Promise(r=>receiver.close(r));await rm(dir,{recursive:true,force:true});
 });
 await new Promise(r=>receiver.listen(0,'127.0.0.1',r));
 const relay=createTuitionPaymentRelay({url:`http://127.0.0.1:${receiver.address().port}/`,merchantId,token,refundEnabled:true});
 const ring=()=>({activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}});
 const keys={auditKeyring:ring(),dataKeyring:ring(),recoveryKeyring:ring(),mfaKeyring:ring()};
 f=await fixture(t,{dbPath,tuitionPaymentRelay:relay,...keys});
 const proof={confirmed:true,currentPassword:password};
 let current=(await f.owner('/tuition',{studentId:f.one.student.id,period:'2026-11',amount:150000,retentionUntil:f.now()+3600000,
  reference:'REFUND-CHARGE',retentionReference:'REFUND-RETENTION',requestId:randomUUID(),...proof})).invoice;
 const base='/tuition/'+current.id,path=base+'/refund-request';
 const approve=(reference,extra={})=>({reference,revision:current.revision,requestId:randomUUID(),...proof,...extra});
 await f.owner(base+'/payment-check',approve('REFUND-ORIGINAL'));
 await f.paymentCheck();
 current=(await f.owner(base)).invoice;
 const target=current.entries[0].id;
 current=(await f.owner(base+'/entry',approve('OLD-TRANSFER',{kind:'refund',method:'bank',amount:20000,occurredAt:f.now()}))).invoice;
 assert.deepEqual(current.refundOptions,[{id:target,reference:'REFUND-ORIGINAL',amount:130000}]);
 const snapshot=async name=>{
  const out=join(dir,name),db=new DatabaseSync(dbPath);
  try{await backup(db,out);return out;}finally{db.close();}
 };
 const old=await snapshot('before-refund.sqlite'),restoreCandidate=await snapshot('unconfirmed.sqlite');
 const request=approve('PROTECTED-REFUND-REFERENCE',{targetId:target,amount:40000});
 await f.parent(path,request,403);await f.teacherA(path,request,403);
 await f.owner(path,{...request,currentPassword:'wrong'},400);
 await f.owner(path,{...request,amount:130001},409);
 const approved=(await f.owner(path,request)).invoice;
 assert.equal(approved.providerRefund.status,'requested');assert.equal(approved.refunded,20000);
 assert.equal((await f.owner(path,request)).invoice.revision,approved.revision);
 await f.owner(path,{...request,amount:39000},409);
 await f.owner(base+'/entry',approve('DOUBLE-TRANSFER',{revision:approved.revision,kind:'refund',method:'bank',amount:40000,occurredAt:f.now()}),409);
 const journalPath=dbPath+'.recovery.ndjson';
 const restore=out=>maintainDatabase({dbPath:out,journalPath,...keys,action:'replay',reviewReference:'REFUND-RESTORE',confirmed:true,now:f.now()});
 const read=out=>{
  const db=new DatabaseSync(out,{readOnly:true});
  try{return db.prepare('SELECT body FROM exam_state WHERE id=1').get().body;}finally{db.close();}
 };
 const opened=JSON.parse(read(dbPath)).tuitionInvoices[0].refund;
 assert.ok((await readFile(journalPath,'utf8')).includes('tuition_refund_opened'));
 assert.equal(calls.length,0);
 restore(restoreCandidate);
 assert.equal(JSON.parse(read(restoreCandidate)).tuitionInvoices[0].refund.phase,'closing');
 assert.equal(JSON.parse(read(restoreCandidate)).tuitionInvoices[0].refund.id,opened.id);
 await f.refund();
 assert.deepEqual(calls[0],{kind:'readx-tuition-refund-apply',orderId:current.paymentOrderId,refundId:approved.providerRefund.refundId,
  amount:40000,paymentHash:opened.paymentHash,currency:'KRW',expectedRefundable:150000,expiresAt:opened.expiresAt,authorization:'Bearer '+token});
 phase='pending';f.setTime(f.now()+15000);await f.refund();
 assert.deepEqual(calls[1],calls[0]);
 assert.equal((await f.owner(base)).invoice.providerRefund.status,'poll');
 phase='wrong';f.setTime(f.now()+15000);await f.refund();
 assert.equal(calls[2].kind,'readx-tuition-refund-status');
 assert.equal((await f.owner(base)).invoice.providerRefund.status,'review');
 assert.equal((await f.owner(base)).invoice.refunded,20000);
 phase='confirmed';f.setTime(f.now()+60000);await f.refund();await f.refund();
 assert.equal(calls[3].kind,'readx-tuition-refund-close');
 current=(await f.owner(base)).invoice;
 assert.equal(current.providerRefund.status,'refunded');assert.equal(current.refunded,60000);assert.equal(current.net,90000);
 assert.equal(current.entries.filter(row=>row.kind==='refund'&&row.source==='payment_relay').length,1);
 assert.equal(current.refundOptions[0].amount,90000);
 assert.equal(current.entries.at(-1).providerRefundHash,undefined);
 assert.equal((await f.owner(path,request)).invoice.revision,current.revision);
 await f.owner(base+'/entry',approve('REVERSE-WIRE',{kind:'reverse',targetId:current.entries.at(-1).id}),409);
 const stopped=(await f.owner(path,approve('NEXT-REFUND',{targetId:target,amount:10000}))).invoice;
 await f.owner(base+'/refund-stop',approve('STOP-REFUND',{revision:stopped.revision}));
 phase='closed';await f.refund();
 assert.equal(calls.at(-1).kind,'readx-tuition-refund-close');
 assert.notEqual(calls.at(-1).refundId,approved.providerRefund.refundId);
 assert.equal((await f.owner(base)).invoice.refunded,60000);
 const journal=await readFile(journalPath,'utf8');
 assert.ok(journal.includes('tuition_refund_posted')&&journal.includes('tuition_refund_closed'));
 assert.ok(!journal.includes(purchase)&&!journal.includes(returnId)&&!journal.includes('PROTECTED-REFUND-REFERENCE'));
 assert.ok(!read(dbPath).includes(purchase)&&!read(dbPath).includes(returnId));
 restore(old);restore(old);
 const recovered=JSON.parse(read(old)).tuitionInvoices[0];
 assert.equal(recovered.entries.at(-1).targetId,target);assert.equal(recovered.entries.at(-1).amount,40000);
 assert.equal(recovered.entries.length,3);assert.equal(recovered.refund,undefined);
});

for(const late of [false,true])test(late?
 'hosted tuition orders record a verified approval after expiry once and restore the review marker':
 'hosted tuition orders are reserved durably, fenced after cancellation, and settled only from a verified provider receipt',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-tuition-checkout-')),dbPath=join(dir,'academy.sqlite'),calls=[];
 const merchantId='synthetic-checkout',token='synthetic-checkout-token',checkoutOrigin='https://synthetic-checkout.example.invalid';
 const returnUrl='https://academy.example.invalid/#/parent/account',link=checkoutOrigin+'/pay/private-fixture-link';
 let f,phase='delay',permitOpen,lateApproval;
 const receiver=createServer(async(req,res)=>{
  try{
   let raw='';for await(const chunk of req)raw+=chunk;
   const body=JSON.parse(raw);
   calls.push({body,authorization:req.headers.authorization});
   const {kind,orderId,amount,expiresAt}=body;
   const status={kind:'readx-tuition-order-status',orderId,merchantId};
   let data={...status,status:'unpaid'};
   if(kind==='readx-tuition-checkout-open'){
    if(phase==='delay'){res.writeHead(503).end();return;}
    if(permitOpen)await permitOpen();
    data={...status,kind:'readx-tuition-checkout-session',currency:'KRW',amount,expiresAt,
      checkoutUrl:phase==='bad-host'?'https://outside.example.invalid/pay':link};
   }else if(kind==='readx-tuition-checkout-close'&&phase==='closed')data={...status,status:'closed'};
   else if(kind==='readx-tuition-order-lookup'&&phase==='paid'||kind==='readx-tuition-checkout-close'&&phase==='late-paid'){
    data={...status,status:'paid',currency:'KRW',amount:150000,paidAt:lateApproval??f.now(),
     method:'card',transactionId:'private-checkout-provider-payment'};
   }
   res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data));
  }catch{res.writeHead(500).end();}
 });
 t.after(async()=>{
  await f?.close();receiver.closeAllConnections();await new Promise(r=>receiver.close(r));
  await rm(dir,{recursive:true,force:true});
 });
 await new Promise(r=>receiver.listen(0,'127.0.0.1',r));
 const relay=createTuitionPaymentRelay({url:`http://127.0.0.1:${receiver.address().port}/`,merchantId,token,checkoutOrigin,returnUrl});
 const ring=()=>({activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}});
 const keys={auditKeyring:ring(),dataKeyring:ring(),recoveryKeyring:ring(),mfaKeyring:ring()};
 f=await fixture(t,{dbPath,tuitionPaymentRelay:relay,...keys});
 const proof={confirmed:true,currentPassword:password};
 const receipt=(await f.owner('/tuition',{studentId:f.one.student.id,period:'2026-11',amount:150000,retentionUntil:f.now()+3600000,
  reference:'HOSTED-CHARGE',retentionReference:'HOSTED-RETENTION',requestId:randomUUID(),...proof})).invoice;
 const base='/tuition/'+receipt.id,begin='/tuition/guardian/'+receipt.id+'/checkout';
 const share=(invoice,publish=true)=>f.owner(base+'/guardian-release',{publish,revision:invoice.revision,
  recipientKey:invoice.guardianSharing.recipientKey,reference:'HOSTED-SHARE',requestId:randomUUID(),...proof});
 const guardianRow=async()=>(await f.parent('/tuition/guardian')).invoices.find(row=>row.id===receipt.id);
 const startBody=revision=>({revision,amount:150000,confirmed:true});
 await f.parent(begin,startBody(0),404);
 await share(receipt);
 const old=join(dir,'before-order.sqlite'),source=new DatabaseSync(dbPath);
 try{await backup(source,old);}finally{source.close();}
 const start=startBody((await guardianRow()).onlinePayment.revision);
 await f.student(begin,start,403);await f.teacherA(begin,start,403);
 await f.parent('/tuition/guardian/'+randomUUID()+'/checkout',start,404);
 await f.parent(begin,{...start,amount:1},409);
 const attempts=await Promise.all([f.parent(begin,start),f.parent(begin,start)]);
 assert.deepEqual(attempts[0],attempts[1]);assert.equal(attempts[0].onlinePayment.status,'preparing');
 const reserved=(await f.owner(base)).invoice;
 const signed=()=>readFile(dbPath+'.recovery.ndjson','utf8');
 let journal=await signed();assert.ok(journal.includes('tuition_checkout_opened'));assert.equal(calls.length,0);
 await f.owner(base+'/adjust',{...proof,revision:reserved.revision,amount:160000,reference:'HOSTED-ADJUST',requestId:randomUUID()},409);
 await f.owner(base+'/entry',{...proof,revision:reserved.revision,kind:'receive',amount:150000,
  occurredAt:f.now(),method:'cash',reference:'HOSTED-CASH',requestId:randomUUID()},409);
 await f.checkout();
 assert.deepEqual(calls[0],{authorization:'Bearer '+token,body:{kind:'readx-tuition-checkout-open',
  orderId:reserved.onlineCheckout.orderId,amount:150000,currency:'KRW',expiresAt:f.now()+600000,returnUrl}});
 phase='good';f.setTime(f.now()+15000);
 await f.checkout();assert.deepEqual(calls[1],calls[0]);assert.equal((await guardianRow()).onlinePayment.url,link);
 const readDb=path=>{
  const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT body FROM exam_state WHERE id=1').get().body;}finally{db.close();}
 };
 const raw=readDb(dbPath);assert.ok(!raw.includes(link)&&!raw.includes(token));
 assert.ok(JSON.parse(raw).tuitionInvoices[0].checkout.link.ciphertext);
 const pendingBackup=join(dir,'unresolved.sqlite');
 const db=new DatabaseSync(old);
 try{await backup(db,pendingBackup);}finally{db.close();}
 const restore=(path,at=f.now())=>maintainDatabase({dbPath:path,journalPath:dbPath+'.recovery.ndjson',...keys,
  action:'replay',reviewReference:'HOSTED-RESTORE',confirmed:true,now:at});
 restore(pendingBackup);
 const pending=JSON.parse(readDb(pendingBackup)).tuitionInvoices[0];
 assert.equal(pending.checkout.phase,'closing');assert.equal(pending.checkout.link,undefined);
 assert.equal(pending.checkout.id.replaceAll('-',''),reserved.onlineCheckout.orderId.slice(4));
 await f.parent(begin+'/cancel',{revision:reserved.revision});
 assert.equal((await guardianRow()).onlinePayment.url,undefined);
 await f.checkout();
 assert.equal(calls.at(-1).body.kind,'readx-tuition-checkout-close');
 assert.equal((await guardianRow()).onlinePayment.canStart,false);
 assert.equal((await f.owner(base)).invoice.paid,0);
 phase='closed';f.setTime(f.now()+15000);
 await f.checkout();assert.equal((await guardianRow()).onlinePayment.canStart,true);
 await f.parent(begin,start,409);
 assert.ok((await signed()).includes('tuition_checkout_closed'));

 phase='bad-host';
 await f.parent(begin,startBody((await guardianRow()).onlinePayment.revision));
 await f.checkout();
 assert.equal((await guardianRow()).onlinePayment.status,'review');
 assert.equal((await guardianRow()).onlinePayment.url,undefined);
 phase='closed';f.setTime(f.now()+60000);
 await f.checkout();
 phase='good';
 let enter,release;
 const received=new Promise(resolve=>{enter=resolve;});
 const pause=new Promise(resolve=>{release=resolve;});
 permitOpen=async()=>{enter();await pause;};
 await f.parent(begin,startBody((await guardianRow()).onlinePayment.revision));
 const inFlight=f.checkout();
 await received;
 try{await share((await f.owner(base)).invoice,false);}finally{release();}
 await inFlight;
 permitOpen=null;
 assert.equal(await guardianRow(),undefined);
 assert.equal((await f.owner(base)).invoice.onlineCheckout.status,'closing');
 phase='closed';
 await f.checkout();
 await share((await f.owner(base)).invoice);
 phase='good';
 await f.parent(begin,startBody((await guardianRow()).onlinePayment.revision));
 await f.checkout();
 assert.notEqual(calls.at(-1).body.orderId,reserved.onlineCheckout.orderId);
 const finalExpiry=calls.at(-1).body.expiresAt;
 assert.equal((await guardianRow()).balance,150000);
 f.setTime(f.now()+15000);
 await f.checkout();
 assert.equal((await guardianRow()).balance,150000);
 if(late){
  phase='late-paid';lateApproval=finalExpiry+5000;
  f.setTime(finalExpiry+1000);
  await f.checkout();
  assert.equal(calls.at(-1).body.kind,'readx-tuition-checkout-close');
  const pendingLate=(await f.owner(base)).invoice;
  assert.equal(pendingLate.onlineCheckout.status,'review');assert.equal(pendingLate.paid,0);
  assert.equal((await guardianRow()).onlinePayment.url,undefined);
  f.setTime(f.now()+60000);
 }else{
  phase='paid';
  f.setTime(f.now()+15000);
 }
 await f.checkout();await f.checkout();
 const paid=(await f.owner(base)).invoice;
 assert.equal(paid.paid,150000);assert.equal(paid.balance,0);assert.equal(paid.entries.length,1);
 assert.equal(paid.entries[0].checkoutApprovedAfterExpiry,late?true:undefined);
 assert.equal(paid.entries[0].occurredAt,lateApproval??f.now());
 assert.equal(paid.onlineCheckout,undefined);assert.equal((await guardianRow()).balance,0);
 await f.parent(begin,startBody((await guardianRow()).onlinePayment.revision),409);
 journal=await signed();
 assert.ok(journal.includes('tuition_payment_posted'));
 assert.ok(!journal.includes(link)&&!journal.includes(token)&&!journal.includes('private-checkout-provider-payment'));
 restore(old);restore(old);
 const recovered=JSON.parse(readDb(old)).tuitionInvoices[0];
 assert.equal(recovered.entries.length,1);assert.equal(recovered.entries[0].amount,150000);
 assert.equal(recovered.entries[0].checkoutApprovedAfterExpiry,late?true:undefined);
 assert.equal(recovered.checkout,undefined);assert.equal(recovered.guardianRelease,undefined);
});

test('tuition provider lookup checks the exact order and balance, reconciles once, and reapplies the signed payment after restore',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-tuition-wire-')),dbPath=join(dir,'academy.sqlite'),calls=[];
 const token='synthetic-tuition-token',merchantId='synthetic-school',externalId='synthetic-payment-transaction-01';
 let f,restarted,respond,waitForCall;
 const receiver=createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  const sent=JSON.parse(raw);calls.push({sent,auth:req.headers.authorization});
  waitForCall?.();waitForCall=null;
  const reply=await respond(sent.orderId);
  res.writeHead(reply.http??200,{'Content-Type':'application/json'});
  res.end(JSON.stringify(reply.body??reply));
 });
 t.after(async()=>{
  restarted?.close();await f?.close();
  receiver.closeAllConnections();await new Promise(r=>receiver.close(r));
  await rm(dir,{recursive:true,force:true});
 });
 await new Promise(r=>receiver.listen(0,'127.0.0.1',r));
 const relay=createTuitionPaymentRelay({url:`http://127.0.0.1:${receiver.address().port}/lookup`,token,merchantId});
 const ring=()=>({activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}});
 const keys={auditKeyring:ring(),dataKeyring:ring(),recoveryKeyring:ring(),mfaKeyring:ring()};
 f=await fixture(t,{dbPath,...keys,tuitionPaymentRelay:relay});
 const proof={confirmed:true,currentPassword:password};
 const issue=async(studentId,period)=>(await f.owner('/tuition',{studentId,period,amount:150000,retentionUntil:f.now()+3600000,
  reference:'WIRE-CHARGE',retentionReference:'WIRE-RETENTION',requestId:randomUUID(),...proof})).invoice;
 const unpublished=await issue(f.one.student.id,'2026-11'),other=await issue(f.two.student.id,'2026-11');
 const base='/tuition/'+unpublished.id;
 const invoice=(await f.owner(base+'/guardian-release',{publish:true,revision:unpublished.revision,requestId:randomUUID(),
  recipientKey:unpublished.guardianSharing.recipientKey,reference:'WIRE-SHARE',...proof})).invoice;
 const ask=async(current,reference='WIRE-VERIFY')=>
   ({revision:current.revision,requestId:randomUUID(),reference,...proof});
 const paid=(orderId,changes={})=>({kind:'readx-tuition-order-status',status:'paid',orderId,merchantId,currency:'KRW',
  amount:150000,method:'card',paidAt:f.now(),transactionId:externalId,...changes});
 const old=join(dir,'before-payment.sqlite'),source=new DatabaseSync(dbPath);
 try{await backup(source,old);}finally{source.close();}

 await f.parent(base+'/payment-check',await ask(invoice),403);
 await f.teacherA(base+'/payment-check',await ask(invoice),403);
 await f.owner(base+'/payment-check',{...await ask(invoice),currentPassword:'wrong'},400);
 let current=(await f.owner(base+'/payment-check',{...await ask(invoice),amount:1,currency:'USD'})).invoice;
 assert.equal(current.paymentCheck.status,'waiting');
 assert.equal(current.paymentOrderId,'RX-'+invoice.id.replaceAll('-',''));
 respond=orderId=>paid(orderId,{merchantId:'other-merchant'});
 await f.paymentCheck();current=(await f.owner(base)).invoice;
 assert.equal(current.paymentCheck.status,'mismatch');assert.equal(current.paid,0);
 current=(await f.owner(base+'/payment-check',await ask(current))).invoice;
 respond=orderId=>paid(orderId,{amount:149999});
 await f.paymentCheck();current=(await f.owner(base)).invoice;
 assert.equal(current.paymentCheck.status,'mismatch');assert.equal(current.paid,0);

 const untrusted='/tuition/'+other.id,otherRequest=await ask(other,'WIRE-CONCURRENT');
 const waitingOther=(await f.owner(untrusted+'/payment-check',otherRequest)).invoice;
 let release;
 const suspended=new Promise(r=>{release=r;});
 respond=async orderId=>{await suspended;return paid(orderId);};
 const received=new Promise(r=>{waitForCall=r;});
 const inFlight=f.paymentCheck();
 await received;
 try{
  await f.owner(untrusted+'/adjust',{requestId:randomUUID(),revision:waitingOther.revision,amount:155000,reference:'WIRE-ADJUST',...proof});
 }finally{release();}
 await inFlight;
 const changed=(await f.owner(untrusted)).invoice;
 assert.equal(changed.paymentCheck.status,'review_required');assert.equal(changed.paid,0);assert.equal(changed.amount,155000);

 const request=await ask(current);
 current=(await f.owner(base+'/payment-check',request)).invoice;
 assert.equal((await f.owner(base+'/payment-check',request)).invoice.revision,current.revision);
 respond=()=>({http:503});
 await f.paymentCheck();assert.equal((await f.owner(base)).invoice.paymentCheck.status,'waiting');
 await f.close();
 f.setTime(f.now()+15000);
 respond=orderId=>paid(orderId);
 restarted=createExamService({dbPath,...keys,privacyMode:'synthetic',timer:false,now:f.now,tuitionPaymentRelay:relay});
 await restarted.runTuitionPaymentCheck();await restarted.runTuitionPaymentCheck();
 const db=new DatabaseSync(dbPath,{readOnly:true});
 let posted;
 try{
  const raw=db.prepare('SELECT body FROM exam_state WHERE id=1').get().body,live=JSON.parse(raw).tuitionInvoices.find(row=>row.id===invoice.id);
  assert.equal(live.paymentCheck.status,'posted');assert.equal(live.entries.length,1);
  posted=live.entries[0];assert.equal(posted.amount,150000);assert.equal(posted.source,'payment_relay');
  assert.ok(!raw.includes(externalId)&&!raw.includes(token));
  const audits=db.prepare("SELECT body FROM access_log WHERE json_extract(body,'$.route')='local/tuition.payment-result'").all();
  assert.ok(audits.some(({body})=>JSON.parse(body).status===200));
  assert.ok(!JSON.stringify(audits).includes(externalId));
 }finally{db.close();}
 assert.equal(calls.length,5);
 assert.deepEqual(calls[0],{sent:{kind:'readx-tuition-order-lookup',orderId:current.paymentOrderId},auth:'Bearer '+token});
 assert.deepEqual(calls.at(-1).sent,calls.at(-2).sent);
 const journalPath=dbPath+'.recovery.ndjson',journal=await readFile(journalPath,'utf8');
 const payment=journal.trim().split('\n').map(JSON.parse).find(frame=>frame.event.type==='tuition_payment_posted').event;
 assert.ok(payment.payload.ciphertext);assert.equal(payment.entry,undefined);
 assert.ok(!journal.includes(externalId)&&!journal.includes('WIRE-VERIFY'));
 const restore={dbPath:old,journalPath,...keys,action:'replay',reviewReference:'WIRE-RESTORE',confirmed:true,now:f.now()};
 maintainDatabase(restore);maintainDatabase(restore);
 const recovered=new DatabaseSync(old,{readOnly:true});
 try{
  const recoveredInvoice=JSON.parse(recovered.prepare('SELECT body FROM exam_state WHERE id=1').get().body).tuitionInvoices.find(row=>row.id===invoice.id);
  assert.deepEqual(recoveredInvoice.entries,[posted]);
  assert.equal(recoveredInvoice.guardianRelease,undefined);
 }
 finally{recovered.close();}
});

test('tuition relay requires a reviewed HTTPS origin and validates paid responses without retaining provider identifiers',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-tuition-config-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=join(dir,'tuition-payment-relay.json'),settings={kind:'readx-tuition-payment-relay',
  url:'https://relay.example.test/lookup',token:'synthetic-tuition-token',merchantId:'test-merchant'};
 await writeFile(file,JSON.stringify(settings));
 const env={READX_TUITION_PAYMENT_FILE:file},binding={tuitionPaymentRelayOrigin:'https://relay.example.test'};
 assert.ok(readTuitionPaymentRelay(binding,env));
 assert.throws(()=>readTuitionPaymentRelay({tuitionPaymentRelayOrigin:'https://other.example.test'},env),/HTTPS/);
 await writeFile(file,JSON.stringify({...settings,url:'http://relay.example.test/lookup'}));
 assert.throws(()=>readTuitionPaymentRelay(binding,env),/HTTPS/);
});

const tossOrigin='https://api.tosspayments.com',tossMerchant='synthetic-toss-merchant';
const tossTestSecret='test_sk_fixture_ZqkreSU9nJEA4a';
const tossConfig={kind:'readx-tuition-payment-relay',transport:'toss-payments-lookup',merchantId:tossMerchant,
 secretKey:'live_sk_SYNTHETICfixture00notakey'};
const tossApproval=(orderId,at,changes={})=>({mId:tossMerchant,orderId,currency:'KRW',method:'카드',status:'DONE',
 totalAmount:150000,balanceAmount:150000,cancels:null,approvedAt:new Date(at).toISOString(),
 lastTransactionKey:'synthetic-approval-transaction-01',
 card:{number:'SYNTHETIC-NUMBER-DO-NOT-STORE'},receipt:{url:'https://example.invalid/private-receipt'},...changes});

test('Toss direct order lookup requires a reviewed provider origin and a live core key in production',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-toss-config-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=join(dir,'tuition-payment-relay.json'),env={READX_TUITION_PAYMENT_FILE:file},
  binding={tuitionPaymentRelayOrigin:tossOrigin};
 await writeFile(file,JSON.stringify(tossConfig));
 const client=readTuitionPaymentRelay(binding,env);
 assert.equal(client.provider,'toss-payments');assert.equal(client.checkout,undefined);
 assert.equal(client.binding,createTossTuitionLookup({merchantId:tossMerchant,secretKey:tossTestSecret}).binding);
 for(const bad of [{tuitionPaymentRelayOrigin:'https://other.example.test'},{tuitionCheckoutOrigin:'https://checkout.example.test'},
  {tuitionProviderRefundEnabled:true},{tuitionSettlementEnabled:true}]){
  assert.throws(()=>readTuitionPaymentRelay({...binding,...bad},env),/HTTPS/);
 }
 for(const bad of [{secretKey:tossTestSecret},{secretKey:'live_gsk_SYNTHETICfixture00notakey'},
  {url:'https://other.example.test/'},{token:'unexpected-relay-token'}]){
  await writeFile(file,JSON.stringify({...tossConfig,...bad}));
  assert.throws(()=>readTuitionPaymentRelay(binding,env),/HTTPS/);
 }
 await writeFile(file,JSON.stringify({kind:tossConfig.kind,merchantId:tossMerchant,url:tossOrigin+'/v1/payments/confirm',
  token:'synthetic-toss-relay-token'}));
 assert.throws(()=>readTuitionPaymentRelay(binding,env),/HTTPS/);
});

test('Toss order lookup returns only verified uncanceled domestic approvals and distinguishes operator-facing failures',async ()=>{
 const calls=[],id='RX-ORDER_01=',at=Date.UTC(2026,10,14,0,0,0);
 let reply;
 const client=createTossTuitionLookup({merchantId:tossMerchant,secretKey:tossTestSecret,request:async(url,options)=>{
  calls.push({url,options});return reply;
 }});
 const approve=changes=>Response.json(tossApproval(id,at,changes));
 reply=approve({approvedAt:'2026-11-14T09:00:00+09:00'});
 const approved=await client.lookup(id);
 assert.deepEqual(approved,{status:'paid',method:'card',amount:150000,occurredAt:at,
  providerPaymentHash:createHash('sha256').update(JSON.stringify([tossMerchant,'synthetic-approval-transaction-01'])).digest('hex')});
 assert.equal(calls[0].url,tossOrigin+'/v1/payments/orders/RX-ORDER_01%3D');
 assert.equal(calls[0].options.method,'GET');assert.equal(calls[0].options.redirect,'error');
 assert.equal(calls[0].options.body,undefined);
 assert.equal(calls[0].options.headers.Authorization,'Basic '+Buffer.from(tossTestSecret+':').toString('base64'));
 reply=approve({method:'계좌이체',lastTransactionKey:null,transactionKey:'synthetic-old-transaction-02'});
 assert.equal((await client.lookup(id)).method,'bank');
 for(const changes of [{mId:'other'},{orderId:'incorrect'},{currency:'USD'},{method:'가상계좌'},{approvedAt:'now'},
  {approvedAt:'2026-02-30T09:00:00+09:00'},
  {lastTransactionKey:''},{balanceAmount:100000},{status:'PARTIAL_CANCELED'},{cancels:[{cancelAmount:1}]}]){
  reply=approve(changes);assert.equal((await client.lookup(id)).status,'mismatch');
 }
 reply=approve({status:'WAITING_FOR_DEPOSIT'});assert.equal((await client.lookup(id)).status,'unpaid');
 reply=approve({status:'CANCELED'});assert.equal((await client.lookup(id)).status,'canceled');
 const expectations=[
  [404,'NOT_FOUND_PAYMENT','not_found'],[404,'NOT_FOUND','failed'],[401,'UNAUTHORIZED_KEY','failed'],
  [403,'FORBIDDEN_CONSECUTIVE_REQUEST','retry'],[429,'OVER_LIMIT','retry'],[503,'TEMPORARY','retry'],
 ];
 for(const [status,code,want]of expectations){
  reply=Response.json({code},{status});assert.equal((await client.lookup(id)).status,want);
 }
 const count=calls.length;
 assert.equal((await client.lookup('../etc/')).status,'mismatch');assert.equal(calls.length,count);
});

test('Toss direct payment lookup runs from the authenticated tuition workspace and records just one receipt',async t=>{
 let f,sent=0,found=false,incidentCode='OK';
 const relay=createTossTuitionLookup({merchantId:tossMerchant,secretKey:tossTestSecret,request:async url=>{
  sent++;
  const orderId=decodeURIComponent(url.split('/').at(-1));
  return found?Response.json(tossApproval(orderId,f.now())):Response.json({code:'NOT_FOUND_PAYMENT'},{status:404});
 }});
 f=await fixture(t,{tuitionPaymentRelay:relay,incidentCheck:()=>incidentCode});
 const proof={confirmed:true,currentPassword:password};
 const issue=async()=> (await f.owner('/tuition',{studentId:f.one.student.id,period:'2026-11',amount:150000,
  retentionUntil:f.now()+3600000,reference:'TOSS-CHARGE',retentionReference:'TOSS-HOLD',requestId:randomUUID(),...proof})).invoice;
 const invoice=await issue(),path='/tuition/'+invoice.id;
 const check=current=>({revision:current.revision,reference:'TOSS-RECEIPT',requestId:randomUUID(),...proof});
 assert.equal((await f.owner(path)).invoice.paymentLookupProvider,'toss-payments');
 await f.parent(path+'/payment-check',check(invoice),403);
 await f.owner(path+'/payment-check',check(invoice));
 incidentCode='INCIDENT_ISOLATED';
 await f.paymentCheck();
 assert.equal(sent,0);
 assert.equal((await f.owner(path,undefined,503)).code,'INCIDENT_ISOLATED');
 incidentCode='OK';
 await f.paymentCheck();
 const missing=(await f.owner(path)).invoice;
 assert.equal(missing.paymentCheck.status,'not_found');assert.equal(missing.paid,0);
 found=true;
 const accepted=check(missing);
 await f.owner(path+'/payment-check',accepted);
 await f.paymentCheck();await f.paymentCheck();
 const posted=(await f.owner(path)).invoice;
 assert.equal(posted.paymentCheck.status,'posted');
 assert.deepEqual([posted.paid,posted.balance,posted.entries.length],[150000,0,1]);
 assert.equal(posted.entries[0].providerPaymentHash,undefined);
 assert.ok(!JSON.stringify(posted).includes('SYNTHETIC-NUMBER-DO-NOT-STORE'));
 await f.owner(path+'/payment-check',accepted);
 await f.paymentCheck();
 assert.equal((await f.owner(path)).invoice.entries.length,1);assert.equal(sent,2);
});

test('owner-only tuition records reconcile manual payments, refunds and reviewed corrections',async t=>{
 const f=await fixture(t),at=f.now(),period='2026-11';
 const create={studentId:f.one.student.id,period,amount:200000,retentionUntil:at+3600000,
  reference:'TUITION-ISSUE-1',retentionReference:'TUITION-HOLD-1',confirmed:true,requestId:randomUUID(),currentPassword:password};
 await f.teacherA('/tuition?period='+period,undefined,403);
 await f.student('/tuition',create,403);
 await f.parent('/tuition',create,403);
 await f.owner('/tuition',{...create,amount:1.1},400);
 await f.owner('/tuition',{...create,studentId:randomUUID()},404);
 await f.owner('/tuition',{...create,currentPassword:'incorrect'},400);
 const {invoice}=await f.owner('/tuition',{...create,ignoredAccountNumber:'NOT-STORED-123456789'});
 assert.equal(invoice.balance,200000);
 assert.equal((await f.owner('/tuition',create)).invoice.id,invoice.id);
 await f.owner('/tuition',{...create,requestId:randomUUID()},409);
 const base='/tuition/'+invoice.id;
 await f.teacherA(base,undefined,403);
 await f.parent(base,undefined,403);
 const make=(kind,revision,amount,reference)=>({kind,revision,amount,reference,method:'bank',occurredAt:at,
  confirmed:true,currentPassword:password,requestId:randomUUID()});
 const receive=make('receive',0,100000,'TUITION-IN-001');
 const partial=(await f.owner(base+'/entry',receive)).invoice;
 assert.deepEqual([partial.paid,partial.refunded,partial.balance,partial.revision],[100000,0,100000,1]);
 assert.equal((await f.owner(base+'/entry',receive)).invoice.revision,1);
 await f.owner(base+'/entry',{...receive,requestId:randomUUID(),revision:1},409);
 await f.owner(base+'/entry',{...receive,amount:70000},409);
 await f.owner(base+'/entry',make('receive',0,100000,'STALE-001'),409);
 await f.owner(base+'/entry',make('refund',1,100001,'OVER-REFUND'),409);
 await f.owner(base+'/entry',make('receive',1,100001,'OVER-CHARGE'),409);
 const refund=make('refund',1,30000,'TUITION-OUT-001');
 assert.equal((await f.owner(base+'/entry',refund)).invoice.net,70000);
 const waive=make('waive',2,60000,'TUITION-WAIVE-001');
 assert.equal((await f.owner(base+'/entry',waive)).invoice.balance,40000);
 const reverse={...make('reverse',3,0,'TUITION-FIX-001'),targetId:receive.requestId};
 await f.owner(base+'/entry',reverse,409);
 const fixed=(await f.owner(base+'/entry',{...reverse,targetId:refund.requestId})).invoice;
 assert.deepEqual([fixed.paid,fixed.refunded,fixed.net,fixed.balance],[100000,0,100000,40000]);
 await f.owner(base+'/entry',{...reverse,requestId:randomUUID(),revision:4,targetId:refund.requestId},409);
 const adjust={...make('adjust',4,180000,'TUITION-ADJUST-001')};
 const adjusted=(await f.owner(base+'/adjust',adjust)).invoice;
 assert.equal(adjusted.chargeHistory[0].before,200000);
 assert.equal(adjusted.balance,20000);
 assert.equal(adjusted.entries.length,4);
 const page=await f.owner('/tuition?period='+period);
 assert.deepEqual(page.invoices.map(row=>row.id),[invoice.id]);
 assert.equal(page.invoices[0].entries,undefined);
 assert.equal(JSON.stringify(await f.owner(base)).includes('NOT-STORED'),false);
 const audit=(await f.owner('/audit/query',{})).entries.find(e=>e.review?.operation==='tuition.adjust');
 assert.equal(audit.resourceId,invoice.id);
 assert.deepEqual(audit.subjects,[f.one.student.id]);
 assert.equal(audit.review.reference,adjust.reference);
 await f.owner(base+'/purge',{...adjust,revision:5},409);
 f.setTime(at+3600001);
 const expired=(await f.owner(base)).invoice;
 assert.deepEqual([expired.expired,expired.amount,expired.entries,expired.studentName],[true,undefined,undefined,undefined]);
 assert.deepEqual((await f.owner('/tuition?expired=1')).invoices,[expired]);
 assert.equal((await f.owner(base+'/purge',{...adjust,revision:5})).purged,true);
 await f.owner(base,undefined,404);
 assert.deepEqual((await f.owner('/tuition?period='+period)).invoices,[]);
});

test('class permissions cover exams and reading; a transfer preserves the original class history',async t=>{
  const f=await fixture(t);
  assert.equal(f.setup.user.isOwner,true);
  assert.equal((await f.teacherA('/dashboard')).users.some(u=>u.id===f.two.student.id),false);
  await f.teacherA('/org/classes',{name:'권한 없음'},403);
  await f.teacherA('/roster',{classId:f.b.id,student:{name:'침입',username:'intruder',password}},403);
  const a=await f.exam(),attempt=(await f.student(`/assignments/${a.id}/start`,{})).attempt;
  const activity={kind:'exam',recordId:attempt.id};
  const help=(await f.student('/assistance/request',{...activity,topic:'screen',requestId:randomUUID()})).request;
  assert.equal((await f.teacherA('/review-queue',{})).items[0].help.id,help.id);
  assert.deepEqual((await f.teacherB('/review-queue',{})).items,[]);
  await f.teacherB('/assistance/activity',activity,404);
  await f.teacherB('/assistance/reply',{id:help.id,revision:0,reply:'continue'},404);
  await f.teacherA('/assistance/reply',{id:help.id,revision:0,reply:'continue'});
  await f.teacherB(`/attempts/${attempt.id}`,undefined,404);
  await f.teacherB(`/assignments/${a.id}/statistics`,undefined,404);
  const p=(await f.teacherA('/learning/catalog')).lessons[0];const preview=await f.teacherA('/learning/catalog/'+p.id);
  await f.teacherA('/learning/approvals',{lessonId:p.id,contentHash:preview.contentHash,note:'반 권한 확인용 시범 승인',pilot:true});
  const la=(await f.teacherA('/learning/assignments',{lessonId:p.id,studentIds:[f.one.student.id],level:'standard',dueAt:f.now()+3600000})).assignment;
  const lr=await f.student(`/learning/assignments/${la.id}/start`,{});
  const pending=(await f.teacherA('/assignments',{title:'가상 미시작 시험 재원 검증',studentIds:[f.one.student.id],opensAt:f.now()-1000,closesAt:f.now()+3600000})).assignment;
  const readingBody={lessonId:p.id,studentIds:[f.one.student.id],level:'standard',dueAt:f.now()+3600000};
  const pendingReading=(await f.teacherA('/learning/assignments',readingBody)).assignment;
  const startExam='/assignments/'+pending.id+'/start',startReading='/learning/assignments/'+pendingReading.id+'/start';
  const expectOldWorkEnded=async()=>{
    assert.ok(!(await f.student('/dashboard')).assignments.some(entry=>entry.id===pending.id));
    assert.ok(!(await f.student('/learning/dashboard')).assignments.some(entry=>entry.id===pendingReading.id));
    assert.ok(!(await f.parent('/dashboard')).assignments.some(entry=>entry.id===pending.id));
    assert.ok(!(await f.parent('/learning/dashboard')).assignments.some(entry=>entry.id===pendingReading.id));
    assert.ok(!(await f.student('/overview')).records.some(entry=>[pending.id,pendingReading.id].includes(entry.assignmentId)));
    assert.ok(!(await f.student('/notifications')).items.some(entry=>entry.target.includes(pendingReading.id)||entry.title==='가상 미시작 시험 재원 검증'));
    assert.equal((await f.student(startExam,{},403)).code,'EXAM_ASSIGNMENT_REMOVED');
    await f.student(startReading,{},409);
  };
  await f.teacherB(`/learning/runs/${lr.id}`,undefined,404);
  const before=(await f.owner('/org/dashboard')).users.find(u=>u.id===f.one.student.id);
  await f.owner('/org/accounts/'+before.id,{...before,name:before.name,active:true,classId:f.b.id,studentStatus:'enrolled',reason:'B반으로 이동',revision:before.revision});
  await f.student('/dashboard',undefined,401);
  await f.student('/login',{username:'student1',password});
  await expectOldWorkEnded();
  assert.deepEqual((await f.teacherA('/dashboard')).assignments.find(entry=>entry.id===pending.id).endedEnrollmentStudentIds,[before.id]);
  assert.equal((await f.student(`/learning/assignments/${la.id}/start`,{})).id,lr.id);
  assert.equal((await f.student(`/attempts/${attempt.id}`)).attempt.id,attempt.id);
  assert.equal((await f.teacherA(`/learning/runs/${lr.id}`)).id,lr.id);
  await f.teacherB(`/learning/runs/${lr.id}`,undefined,404);
  await f.teacherA('/assignments',{studentIds:[before.id],opensAt:f.now()-1000,closesAt:f.now()+3600000},400);
  await f.teacherA('/learning/assignments',readingBody,400);
  const next=await f.teacherB('/assignments',{studentIds:[before.id],opensAt:f.now()-1000,closesAt:f.now()+3600000});assert.ok(next.assignment.id);
  await f.student(`/attempts/${attempt.id}/submit`,{});
  assert.equal((await f.teacherA('/review-queue',{classId:f.a.id})).items[0].assignmentId,a.id);
  assert.deepEqual((await f.teacherB('/review-queue',{})).items,[]);
  await f.teacherB('/review-queue',{classId:f.a.id},404);

  const changeEnrollment=async(classId,studentStatus,reason)=>{
    const user=(await f.owner('/org/dashboard')).users.find(entry=>entry.id===before.id);
    await f.owner('/org/accounts/'+before.id,{name:user.name,active:true,classId,studentStatus,reason,revision:user.revision});
  };
  await changeEnrollment(f.a.id,'enrolled','가상 학생 원래 반 복귀');
  await f.student('/login',{username:'student1',password});
  await expectOldWorkEnded();
  const changed=await f.teacherA('/assignments/'+pending.id+'/reschedule',{title:pending.title,opensAt:pending.opensAt,
    closesAt:pending.closesAt,classId:f.a.id,studentIds:[before.id],revision:0,confirmed:true,requestId:randomUUID()});
  assert.equal(changed.assignment.scheduleRevision,1);
  assert.ok((await f.student(startExam,{scheduleRevision:1})).attempt.id);

  const beforeLeaving=await f.exam(),beforeLeavingReading=(await f.teacherA('/learning/assignments',readingBody)).assignment;
  await changeEnrollment(f.a.id,'withdrawn','가상 학생 퇴원');
  await f.student('/login',{username:'student1',password},401);
  await changeEnrollment(f.a.id,'enrolled','가상 학생 재등록');
  await f.student('/login',{username:'student1',password});
  await f.student('/assignments/'+beforeLeaving.id+'/start',{},403);
  await f.student('/learning/assignments/'+beforeLeavingReading.id+'/start',{},409);
  assert.equal((await f.student(`/attempts/${attempt.id}`)).attempt.status,'submitted');
  const currentReading=(await f.teacherA('/learning/assignments',readingBody)).assignment;
  assert.ok((await f.student('/learning/assignments/'+currentReading.id+'/start',{})).id);
});
test('single-use recovery, old-session revocation and self password change',async t=>{
  const f=await fixture(t),anonymous=f.client();
  const code=await f.owner(`/org/accounts/${f.one.student.id}/reset`,{reason:'본인 확인 후 비밀번호 복구'});
  await anonymous('/recover',{username:'student1',code:'wrong',newPassword:'New-Password-2026'},400);
  await anonymous('/recover',{username:'student1',code:code.code,newPassword:'New-Password-2026'});
  await f.student('/dashboard',undefined,401);
  await f.student('/login',{username:'student1',password},401);
  await anonymous('/recover',{username:'student1',code:code.code,newPassword:'Other-Password-2026'},400);
  await f.student('/login',{username:'student1',password:'New-Password-2026'});
  await f.student('/account/password',{currentPassword:'wrong',newPassword:'Another-Password-2026'},400);
  await f.student('/account/password',{currentPassword:'New-Password-2026',newPassword:'Another-Password-2026'});
  assert.ok((await f.student('/dashboard')).user);
  const expired=await f.owner(`/org/accounts/${f.one.student.id}/reset`,{reason:'코드 만료 검사'});
  f.setTime(f.now()+16*60000);
  await anonymous('/recover',{username:'student1',code:expired.code,newPassword:'Expired-Password-2026'},400);
});
test('guardian reconnection revokes access; leave and disabled accounts retain stored history',async t=>{
  const f=await fixture(t),a=await f.exam(),r=(await f.student(`/assignments/${a.id}/start`,{})).attempt;
  await f.student(`/attempts/${r.id}/submit`,{});await f.owner(`/assignments/${a.id}/release`,{});await f.owner(`/attempts/${r.id}/review`,{note:'공개 의견',publish:true});
  assert.ok((await f.parent(`/attempts/${r.id}`)).report);
  const p=(await f.owner('/org/dashboard')).users.find(u=>u.id===f.one.parent.id);
  await f.owner('/org/guardian-links',{parentId:p.id,studentIds:[],revision:p.revision,reason:'보호자 연결 해제 확인'});
  await f.parent('/dashboard',undefined,401);await f.parent('/login',{username:'parent1',password});await f.parent(`/attempts/${r.id}`,undefined,404);
  const st=(await f.owner('/org/dashboard')).users.find(u=>u.id===f.one.student.id);
  await f.owner('/org/accounts/'+st.id,{...st,active:true,studentStatus:'leave',reason:'휴원 처리'});
  await f.student('/login',{username:'student1',password},401);
  assert.equal((await f.owner(`/attempts/${r.id}`)).attempt.id,r.id);
  const owner=(await f.owner('/org/dashboard')).users.find(u=>u.isOwner);
  await f.owner('/org/accounts/'+owner.id,{...owner,active:false,reason:'마지막 운영자 비활성 시도'},409);
});
test('attendance, private consultation and class closure obey membership and revision rules',async t=>{
  const f=await fixture(t);
  const date='2026-11-14';
  await f.teacherB('/org/attendance',{studentId:f.one.student.id,date,status:'present',revision:0},404);
  await f.teacherA('/org/attendance',{studentId:f.one.student.id,date:'2026-02-30',status:'present',revision:0},400);
  const record=await f.teacherA('/org/attendance',{studentId:f.one.student.id,date,status:'present',revision:0});assert.equal(record.record.revision,1);
  await f.teacherA('/org/attendance',{studentId:f.one.student.id,date,status:'absent',revision:0},409);
  await f.teacherA('/org/consultations',{studentId:f.one.student.id,note:'담당 반 비공개 상담',revision:0});
  assert.equal((await f.teacherB('/org/dashboard')).consultations.length,0);
  await f.parent('/org/dashboard',undefined,403);
  await f.owner('/org/classes/'+f.a.id,{name:f.a.name,active:false,revision:f.a.revision},409);
  assert.equal((await f.owner('/org/dashboard')).consultations.length,1);
});

test('same-day transfer keeps attendance distinct by class and versions corrections independently',async t=>{
  const f=await fixture(t),studentId=f.one.student.id;
  const koreanDay=at=>new Date(at+9*3600000).toISOString().slice(0,10);
  const previousDay=koreanDay(f.now());
  f.setTime(Date.parse(previousDay+'T00:00:00+09:00')+86400000+60000);
  for(const [who,username] of [[f.owner,'owner'],[f.teacherA,'teacher_a'],[f.teacherB,'teacher_b']])await who('/login',{username,password});
  const date=koreanDay(f.now());
  const attendance=(who,body,expected)=>who('/org/attendance',{studentId,date,status:'present',revision:0,...body},expected);
  const original=(await attendance(f.teacherA,{classId:f.a.id,status:'late',note:'이전 반 기록'})).record;
  const profile=(await f.owner('/org/dashboard')).users.find(user=>user.id===studentId);
  await f.owner('/org/accounts/'+studentId,{...profile,classId:f.b.id,reason:'가상 당일 전반'});
  await attendance(f.owner,{revision:original.revision},409);
  await attendance(f.teacherB,{classId:f.b.id,date:previousDay},409);
  await attendance(f.teacherA,{classId:f.a.id,date:previousDay},409);
  const next=(await attendance(f.teacherB,{classId:f.b.id,status:'absent',note:'새 반 기록'})).record;
  assert.equal(next.classId,f.b.id);
  assert.notEqual(next.id,original.id);
  await attendance(f.teacherB,{classId:f.a.id,recordId:original.id,revision:original.revision},404);
  await attendance(f.owner,{classId:f.b.id,recordId:original.id,revision:next.revision},409);
  await attendance(f.teacherA,{classId:f.a.id,revision:original.revision},409);
  const corrected=(await attendance(f.teacherA,{classId:f.a.id,recordId:original.id,revision:original.revision,
    status:'excused',note:'이전 반 수정'})).record;
  await attendance(f.teacherA,{classId:f.a.id,recordId:original.id,revision:original.revision},409);

  const history=async who=>(await who('/org/dashboard')).attendance.filter(row=>row.studentId===studentId);
  const a=await history(f.teacherA),b=await history(f.teacherB),all=await history(f.owner);
  assert.deepEqual(a.map(r=>[r.id,r.studentName,r.note,r.revision]),[[corrected.id,profile.name,'이전 반 수정',2]]);
  assert.deepEqual(b.map(r=>[r.id,r.note,r.revision]),[[next.id,'새 반 기록',1]]);
  assert.deepEqual(all.map(r=>r.classId).sort(),[f.a.id,f.b.id].sort());
});

test('independent institutions keep separate approvals and local recovery cannot create an owner',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises'),{join,resolve}=await import('node:path'),{tmpdir}=await import('node:os');
  const {DatabaseSync}=await import('node:sqlite'),{randomUUID}=await import('node:crypto'),{spawnSync}=await import('node:child_process');
  const dir=await mkdtemp(join(tmpdir(),'readx-org-test-'));if(!resolve(dir).startsWith(resolve(tmpdir())))throw Error('Unexpected temp path');
  const dbPath=join(dir,'org.sqlite'),f=await fixture(t,{dbPath});t.after(async()=>{await f.close();await rm(dir,{recursive:true,force:true});});
  const db=new DatabaseSync(dbPath),state=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);
  const original=state.users.find(u=>u.username==='owner'),tenantId=randomUUID(),classId=randomUUID();
  state.organizations.push({id:tenantId,name:'다른 기관',revision:0});state.classes.push({id:classId,tenantId,name:'독립 반',active:true,revision:0});
  state.users.push({...original,id:randomUUID(),username:'other_owner',tenantId,classIds:[classId],className:'독립 반'});
  const otherStudent={...state.users.find(u=>u.username==='student1'),id:randomUUID(),username:'other_student',tenantId,classId,className:'독립 반'};state.users.push(otherStudent);
  db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(state));db.close();
  const other=f.client();await other('/login',{username:'other_owner',password});
  const first=(await f.owner('/learning/catalog')).lessons[0],preview=await f.owner('/learning/catalog/'+first.id);
  await f.owner('/learning/approvals',{lessonId:first.id,contentHash:preview.contentHash,note:'첫 기관 시범 검토',pilot:true});
  await other('/learning/approvals',{lessonId:first.id,contentHash:preview.contentHash,note:'다른 기관의 독립 검토',pilot:true});
  assert.equal((await f.owner('/learning/catalog')).lessons.find(l=>l.id===first.id).approved,true);
  assert.equal((await other('/learning/catalog')).lessons.find(l=>l.id===first.id).approved,true);
  await f.owner('/org/classes/'+classId,{name:'다른 기관 수정',active:true,revision:0},404);
  await f.owner('/assignments',{studentIds:[otherStudent.id],opensAt:Date.now()-1000,closesAt:Date.now()+3600000},400);
  const denied=spawnSync(process.execPath,['server/recover-owner.mjs','--db',dbPath,'--username','student1'],{encoding:'utf8'});assert.equal(denied.status,1);
  const recovery=spawnSync(process.execPath,['server/recover-owner.mjs','--db',dbPath,'--username','owner'],{encoding:'utf8'});assert.equal(recovery.status,0,recovery.stderr);
  const code=recovery.stdout.trim().split(/\r?\n/).at(-1);assert.match(code,/^[a-f0-9]{64}$/);
  const anonymous=f.client();await anonymous('/recover',{username:'owner',code,newPassword:'Recovered-Owner-2026'});
  await f.owner('/dashboard',undefined,401);
  await f.owner('/login',{username:'owner',password:'Recovered-Owner-2026'});assert.equal((await f.owner('/session')).user.isOwner,true);
});
