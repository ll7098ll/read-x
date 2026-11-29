import React from 'react';

export type TuitionReceipt={
  id:string;paymentId?:string;serial:string;format:'academy_form'|'card_slip'|'cash_receipt';
  issuerName:string;subject:string;periodStart:string;periodEnd:string;issueDate:string;amount:number;
  originalUrl?:string;voidedAt:number|null;issueReference?:string;voidReference?:string;
};
export const receiptFormats={academy_form:'교습비등 영수증',card_slip:'카드 매출전표',cash_receipt:'현금영수증'};
const won=new Intl.NumberFormat('ko-KR');

export function TuitionReceiptList({items,owner=false}:{items:TuitionReceipt[];owner?:boolean}){
  if(!items.length)return <p>현재 확인할 수 있는 영수증이 없습니다.</p>;
  return <ul aria-label="영수증 발급 내역">
    {items.map(item=><li key={item.id}>
      <strong>{receiptFormats[item.format]} · {item.serial}</strong> · {item.voidedAt?'회수됨':item.issueDate+' 발급'}
      <p>{item.issuerName} · {item.subject} · {item.periodStart} ~ {item.periodEnd} · {won.format(item.amount)}원</p>
      {owner&&<p>발급 확인 {item.issueReference}{item.voidReference?' · 회수 확인 '+item.voidReference:''}</p>}
      {!item.voidedAt&&(
        item.originalUrl?<a href={item.originalUrl} target="_blank" rel="noopener noreferrer">원본 보관처에서 보기</a>:
        <span>영수증 원본은 학원에 문의해 주세요.</span>
      )}
    </li>)}
  </ul>;
}
