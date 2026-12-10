import React, { useState } from "react";
import { ArrowRight, Check, Eye, RotateCcw } from "lucide-react";
import { modelSteps, getSentence, JOURNEY_GOAL } from "../../data/learningJourney";
import { useThinkingScript } from "../../store/useThinkingScript";
import { useReadingStorageStatus } from "../../store/useReadingWorkspace";
import { Button, Card, Chip, Dialog, Field, Notice, TextArea } from "../../ui";
import { MarkedSentence } from "../student/ReadingAnnotations";
import "../../next/admin.css";

/** 생각 시범 편집: 대표 수업의 시범 대본 세 장을 고쳐 이 기기의 학생 화면에 반영한다. */
export function ThinkingLessonWorkbench() {
  const script=useThinkingScript();
  const [selected,setSelected]=useState(0);
  const [saved,setSaved]=useState(false);
  const [preview,setPreview]=useState(false);
  const failed=useReadingStorageStatus(s=>s.failed);
  const model=modelSteps[selected];
  const sentence=getSentence(model.anchor);
  return <>
    <Card className="am-script" title="사고 시범 편집실" aside={<Chip>대표 수업 · 기기 내 초안</Chip>}>
      <p className="am-script__goal"><small>본문과 생각을 함께 설계하는 수업</small>{JOURNEY_GOAL}</p>
      <div className="am-script__grid">
        <nav className="am-script__steps" aria-label="편집할 사고 시범">
          {modelSteps.map((m,i)=><button type="button" key={m.anchor+i} aria-pressed={selected===i} onClick={()=>setSelected(i)}>
            <span className="num" aria-hidden="true">{i+1}</span>
            <span><b>{m.label}</b><small>{m.marking.label}</small></span>
          </button>)}
        </nav>
        <div className="am-script__editor">
          <p className="am-h">시범이 짚는 본문 · {model.marking.label}</p>
          <blockquote className="am-quote">{sentence&&<MarkedSentence text={sentence.text} marks={[model.marking]}/>}</blockquote>
          <Field label="어디를 왜 읽는지 보여주는 사고구술"
            hint="단서 → 연결한 까닭 → 자기점검이 드러나도록 적어 주세요. 현재는 시범 대본만 편집하며 본문과 근거 위치는 고정합니다.">
            <TextArea rows={5} value={script.draft[selected]??model.thought} onChange={e=>{script.edit(selected,e.target.value);setSaved(false);}}/>
          </Field>
        </div>
      </div>
      <ul className="am-script__checks">
        <li><Check size={16} aria-hidden="true"/>본문에 연결된 시범 3장</li>
        <li><Check size={16} aria-hidden="true"/>함께·도움 줄이기·독립·전이 과제</li>
        <li data-todo="">교육·사실 검수 전 초안</li>
      </ul>
      {saved&&<Notice tone={failed?"danger":"ok"} role={failed?"alert":"status"}>{failed?"기기에 저장하지 못했습니다. 대본을 복사해 주세요.":"이 기기의 다음 시범에 반영했습니다. 정식 게시 승인을 대신하지 않습니다."}</Notice>}
      <div className="ui-form__actions am-script__actions">
        <Button variant="ghost" onClick={()=>{script.reset();setSaved(false);}}><RotateCcw size={18} aria-hidden="true"/>기본 대본으로</Button>
        <Button variant="secondary" onClick={()=>setPreview(true)}><Eye size={18} aria-hidden="true"/>학생 화면 미리보기</Button>
        <Button disabled={script.draft.some(t=>!t.trim())} onClick={()=>{script.apply();setSaved(true);}}>이 기기의 생각 시범에 반영<ArrowRight size={18} aria-hidden="true"/></Button>
      </div>
    </Card>
    <Dialog open={preview} title="학생에게 보이는 생각 시범" onClose={()=>setPreview(false)}
      footer={<Button variant="secondary" onClick={()=>setPreview(false)}>닫기</Button>}>
      <p className="am-h">시범 {selected+1} / 3 · {model.label}</p>
      <blockquote className="am-quote">{sentence&&<MarkedSentence text={sentence.text} marks={[model.marking]}/>}</blockquote>
      <aside className="am-script__model"><b>선생님의 생각 · {model.marking.label}</b><p>“{script.draft[selected]??model.thought}”</p></aside>
      <p className="am-fine">작성 중인 초안의 미리보기입니다. 학생의 진행 위치와 응답은 바꾸지 않습니다.</p>
    </Dialog>
  </>;
}
