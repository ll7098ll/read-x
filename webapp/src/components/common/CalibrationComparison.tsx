import React from 'react';
import { Disclosure, Notice, TableWrap } from '../../ui';
import '../../next/learning.css';
const branches={support:'지원형',extend:'확장형'};
const levels={supported:'도움글',standard:'기준글',challenge:'도전글'};
const reasons={not_approved:'미승인',review_required:'교사 재검수 필요',insufficient_sample:'독립 표본 부족',stale_data:'관찰 자료 변경',unsupported_policy:'이전 보정 방식',invalid_calibration:'보정 정보 불일치'};
const percent=n=>`${Math.round(n*1000)/10}%`;
export function CalibrationContextSummary({context:c,snapshot=false}:any){
 if(!c)return null;
 const counts:any={};for(const f of c.fallback)counts[f.reason]=(counts[f.reason]||0)+1;
 const fallbackText=Object.entries(counts).map(([key,n])=>`${reasons[key]||key} ${n}개`).join(' · ');
 return <div className="ln-stack">
  {c.suspended&&<Notice tone="warn">이 학생은 이후 새 계획의 보정 적용을 중지했습니다. 기존 기준으로 선정합니다.</Notice>}
  <Notice title={<>{snapshot?(c.active?'이 응시 시작 시 고정한 승인 보정':'이 응시의 기존 기준 유지'):(c.active?'현재 유효한 승인 보정 사용':'기존 기준 유지')} · 적용 가능한 문항 {Object.keys(c.items).length}개</>}>
   {fallbackText&&<>{fallbackText}<br/></>}독립 표본 20명 이상·같은 학년과 문항 버전·관찰 자료 일치·교사 검수 승인을 모두 확인합니다.
  </Notice>
  {c.fallback.some(f=>f.reason!=='not_approved')&&<Disclosure summary="기존 기준 유지 사유">{c.fallback.filter(f=>f.reason!=='not_approved').map(f=><p key={f.key}>{f.label||f.key} · {reasons[f.reason]||f.reason}{f.n!=null?` · 현재 독립 ${f.n}명`:null}</p>)}</Disclosure>}
 </div>;
}
export function RecommendationComparison({comparison:c}:any){
 if(!c)return null;
 return <Disclosure summary="난도 적용 전후 비교" open>
  {c.common&&<p>추가 진단 선정: 기존 {branches[c.common.baselineBranch]} → 적용 {branches[c.common.appliedBranch]}</p>}
  {c.result&&<><p>기존 기준 추천: {c.result.baseline.courseName} · {levels[c.result.baseline.level]}<br/>보정 기준 추천: {c.result.applied.courseName} · {levels[c.result.applied.level]}</p><p className="ln-quiet">실제로 응시한 동일 문항·응답의 계산 비교입니다. 다른 분기를 풀었을 때의 응답을 예측한 결과는 아닙니다.</p></>}
  <p className="ln-quiet">원래 정답률은 유지합니다. 선정용 점수에는 문항별 최대 ±15%p의 보정값을 평균해 반영하며, 교사가 최종 배치를 확인합니다.</p>
  <TableWrap label="기능별 난도 적용 전후"><table className="ui-table"><thead><tr><th scope="col">기능</th><th scope="col">원점수</th><th scope="col">기존 비율</th><th scope="col">선정용 보정 점수</th><th scope="col">적용 문항</th></tr></thead>
   <tbody>{(c.result?.profiles||c.common?.profiles||[]).map(p=><tr key={p.skill}><th scope="row">{p.label}</th><td className="num">{p.correct}/{p.total}</td><td className="num">{percent(p.rawAccuracy)}</td><td className="num">{percent(p.adjustedAccuracy)}</td><td className="num">{p.appliedCount}개</td></tr>)}</tbody></table></TableWrap>
 </Disclosure>;
}
export function CheckSelectionComparison({comparisons}:any){
 if(!comparisons)return null;
 const names={independent:'새 글 독립 확인',transfer:'새 상황 적용',maintenance:'유지 확인'};
 return <Disclosure summary="성취 확인 자료 선정 전후 비교">
  {Object.entries(comparisons).map(([purpose,c]:any)=><section key={purpose} className="ln-stack">
   <h5 className="ln-h">{names[purpose]}</h5>
   <div className="ln-compare">{[['기존 순서',c.baseline],['보정 적용 순서',c.applied]].map(([label,ids]:any)=><div key={label}><b>{label}</b><ol>{ids.map(id=><li key={id}>{c.items.find(i=>i.id===id)?.title||id}{id===c.backupId?' (대체)':''}</li>)}</ol></div>)}</div>
   <p className="ln-quiet">변경된 난도가 현재 글 수준에 더 가까운 문항을 우선합니다. 미보정 문항끼리의 기존 순서와 자료 용도는 유지합니다. 대체 자료는 주 후보가 없을 때 사용합니다.</p>
  </section>)}
 </Disclosure>;
}
