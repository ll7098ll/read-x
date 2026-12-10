import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../../services/firebase';
import type { SubscriptionDoc } from '../../types/cloud';
import { Button, Card, Checkbox, Chip, KeyValues, Notice, PageHeader } from '../../ui';
import { CloudShell } from '../../next/shell';
import '../../next/account.css';
import '../../next/cloud.css';

type PlanId = SubscriptionDoc['plan'];
/** Sample plans. Names, prices and features are placeholders until real pricing is decided. */
const plans: { id: PlanId; name: string; price: number; unit: string; summary: string; features: string[] }[] = [
  { id: 'free', name: '무료', price: 0, unit: '', summary: '혼자 읽기 연습을 시작해요.', features: ['읽기 수업과 학습 기록', '기기 간 기록 이어 보기'] },
  { id: 'basic', name: '베이직', price: 9900, unit: '월', summary: '가정에서 꾸준히 학습해요.', features: ['무료 요금제의 모든 기능', '보호자 결과 확인', '시험 결과와 해설'] },
  { id: 'academy', name: '학원', price: 49000, unit: '월 · 반 1개', summary: '반을 운영하는 선생님께.', features: ['반·학생 관리와 초대 코드', '시험 배정과 응시 현황', '문항별 정답률'] },
];
const methods = ['신용·체크카드', '간편결제', '계좌이체'];
const moment = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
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
  return <CloudShell current="billing">
    <PageHeader title="요금제"/>
    <Notice tone="sample" role="note" title="샘플 화면">실제 결제가 이루어지지 않으며 카드 정보를 받지 않습니다. 요금제 이름과 가격은 예시입니다.</Notice>
    {error && <Notice tone="danger">{error}</Notice>}
    {paid && <Card title="샘플 결제가 완료되었습니다" role="status">
      <KeyValues items={[
        { k: '요금제', v: plans.find(p => p.id === paid.plan)?.name },
        { k: '금액', v: `${won(plans.find(p => p.id === paid.plan)?.price ?? 0)} (청구되지 않음)` },
        { k: '일시', v: moment.format(paid.at) },
      ]}/>
      <div className="ui-form__actions"><Button variant="secondary" onClick={() => setPaid(null)}>확인</Button></div>
    </Card>}
    {plan ? <Card title="결제하기" aside={<Chip tone="sample">샘플</Chip>}>
      <KeyValues items={[{ k: '요금제', v: plan.name }, { k: '금액', v: `${won(plan.price)}${plan.unit ? ` / ${plan.unit}` : ''}` }]}/>
      <form className="ui-form" onSubmit={e => { e.preventDefault(); void pay(plan.id); }}>
        <fieldset className="ac-group" disabled={busy}>
          <legend>결제 수단</legend>
          <div className="cl-methods">{methods.map((method, i) => <label className="cl-option" key={method}><input type="radio" name="method" defaultChecked={i === 0}/><span>{method}</span></label>)}</div>
          <p className="ac-quiet">샘플이므로 결제 수단 정보를 입력하지 않습니다.</p>
          <Checkbox required label="샘플 결제이며 실제로 청구되지 않는다는 것을 확인했습니다."/>
          <div className="ui-form__actions"><Button type="submit">{busy ? '처리 중…' : `${won(plan.price)} 샘플 결제하기`}</Button><Button variant="ghost" onClick={() => setChosen(null)}>취소</Button></div>
        </fieldset>
      </form>
    </Card> : <div className="cl-plans">{plans.map(p => <Card key={p.id} className="cl-plan" data-current={current === p.id} title={p.name} aside={current === p.id && <Chip tone="action">이용 중</Chip>}>
      <p className="cl-price"><strong className="num">{p.price ? won(p.price) : '0원'}</strong>{p.unit && <span> / {p.unit}</span>}</p>
      <p className="ac-quiet">{p.summary}</p>
      <ul className="cl-features">{p.features.map(f => <li key={f}>{f}</li>)}</ul>
      <Button variant={current === p.id || (current === null && p.id === 'free') ? 'soft' : 'secondary'} block disabled={busy || current === undefined || current === p.id || (current === null && p.id === 'free')}
        onClick={() => { setPaid(null); if (p.price) setChosen(p.id); else void pay(p.id); }}>
        {current === p.id || (current === null && p.id === 'free') ? '현재 요금제' : p.price ? '선택하기' : '무료로 바꾸기'}</Button>
    </Card>)}</div>}
  </CloudShell>;
}
