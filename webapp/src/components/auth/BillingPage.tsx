import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../../services/firebase';
import type { SubscriptionDoc } from '../../types/cloud';

type PlanId = SubscriptionDoc['plan'];
/** Sample plans. Names, prices and features are placeholders until real pricing is decided. */
const plans: { id: PlanId; name: string; price: number; unit: string; summary: string; features: string[] }[] = [
  { id: 'free', name: '무료', price: 0, unit: '', summary: '혼자 읽기 연습을 시작해요.', features: ['읽기 수업과 학습 기록', '기기 간 기록 이어 보기'] },
  { id: 'basic', name: '베이직', price: 9900, unit: '월', summary: '가정에서 꾸준히 학습해요.', features: ['무료 요금제의 모든 기능', '보호자 결과 확인', '시험 결과와 해설'] },
  { id: 'academy', name: '학원', price: 49000, unit: '월 · 반 1개', summary: '반을 운영하는 선생님께.', features: ['반·학생 관리와 초대 코드', '시험 배정과 응시 현황', '문항별 정답률'] },
];
const methods = ['신용·체크카드', '간편결제', '계좌이체'];
const won = (amount: number) => `${new Intl.NumberFormat('ko-KR').format(amount)}원`;
const subscription = () => doc(db, 'subscriptions', auth.currentUser?.uid || '-');

/** #/billing — plan chooser and a sample checkout. No payment provider is called and no card details are collected. */
export function BillingPage() {
  const [current, setCurrent] = useState<PlanId | null | undefined>(undefined);
  const [chosen, setChosen] = useState<PlanId | null>(null), [paid, setPaid] = useState<{ plan: PlanId; at: Date } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { getDoc(subscription()).then(s => setCurrent((s.data() as SubscriptionDoc | undefined)?.plan ?? null), () => { setCurrent(null); setError('현재 요금제를 불러오지 못했습니다.'); }); }, []);
  const plan = plans.find(p => p.id === chosen);
  const pay = async (id: PlanId) => {
    setBusy(true); setError('');
    try {
      // Stands in for the provider's approval step; nothing is charged.
      await new Promise(resolve => setTimeout(resolve, 800));
      await setDoc(subscription(), { plan: id, status: 'sample', updatedAt: serverTimestamp() });
      setCurrent(id); setChosen(null); setPaid({ plan: id, at: new Date() });
    } catch { setError('요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); } finally { setBusy(false); }
  };
  return <div className="rx-app" data-brand="read-x-v3"><main id="main-content" className="rx-workspace ex-app fa-academy">
    <a className="ex-back" href="#/">학습 화면으로 돌아가기</a>
    <h1>요금제</h1>
    <p className="fa-sample-note" role="note"><strong>샘플 화면</strong> 실제 결제가 이루어지지 않으며 카드 정보를 받지 않습니다. 요금제 이름과 가격은 예시입니다.</p>
    {error && <p role="alert" className="ex-error">{error}</p>}
    {paid && <section className="ex-card" role="status">
      <h2>샘플 결제가 완료되었습니다</h2>
      <dl className="fa-facts">
        <dt>요금제</dt><dd>{plans.find(p => p.id === paid.plan)?.name}</dd>
        <dt>금액</dt><dd>{won(plans.find(p => p.id === paid.plan)?.price ?? 0)} (청구되지 않음)</dd>
        <dt>일시</dt><dd>{new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(paid.at)}</dd>
      </dl>
      <div className="ex-actions"><button type="button" onClick={() => setPaid(null)}>확인</button></div>
    </section>}
    {plan ? <section className="ex-card">
      <h2>결제하기 <span className="fa-badge">샘플</span></h2>
      <dl className="fa-facts"><dt>요금제</dt><dd>{plan.name}</dd><dt>금액</dt><dd>{won(plan.price)}{plan.unit && ` / ${plan.unit}`}</dd></dl>
      <form onSubmit={e => { e.preventDefault(); void pay(plan.id); }}>
        <fieldset disabled={busy}>
          <legend>결제 수단</legend>
          {methods.map((method, i) => <label className="ex-check" key={method}><input type="radio" name="method" defaultChecked={i === 0}/>{method}</label>)}
          <p className="ex-muted">샘플이므로 결제 수단 정보를 입력하지 않습니다.</p>
          <label className="ex-check"><input type="checkbox" required/>샘플 결제이며 실제로 청구되지 않는다는 것을 확인했습니다.</label>
          <div className="ex-actions"><button className="ex-primary" type="submit">{busy ? '처리 중…' : `${won(plan.price)} 샘플 결제하기`}</button><button type="button" onClick={() => setChosen(null)}>취소</button></div>
        </fieldset>
      </form>
    </section> : <div className="fa-plans">{plans.map(p => <section className="ex-card" key={p.id} data-current={current === p.id}>
      <h2>{p.name}{current === p.id && <span className="fa-badge">이용 중</span>}</h2>
      <p className="fa-price"><strong>{p.price ? won(p.price) : '0원'}</strong>{p.unit && <span> / {p.unit}</span>}</p>
      <p className="ex-muted">{p.summary}</p>
      <ul>{p.features.map(f => <li key={f}>{f}</li>)}</ul>
      <button type="button" className={current === p.id ? '' : 'ex-primary'} disabled={busy || current === undefined || current === p.id || (current === null && p.id === 'free')}
        onClick={() => { setPaid(null); if (p.price) setChosen(p.id); else void pay(p.id); }}>
        {current === p.id || (current === null && p.id === 'free') ? '현재 요금제' : p.price ? '선택하기' : '무료로 바꾸기'}</button>
    </section>)}</div>}
  </main></div>;
}
