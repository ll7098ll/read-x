import React, { useState } from "react";
import { ArrowRight, Check, Eye, RotateCcw } from "lucide-react";
import { methodLessonById, methodLessons, methodLessonsForGrade } from "../../data/methodLessons";
import { progressivePassage } from "../../data/progressiveReading";
import { scriptFits, scriptOf, useThinkingScript, type ScriptEdit } from "../../store/useThinkingScript";
import { useReadingStorageStatus } from "../../store/useReadingWorkspace";
import { Button, Card, Chip, Dialog, Field, Notice, Select, TextArea } from "../../ui";
import { MarkedSentence } from "../student/ReadingAnnotations";
import { annotationKinds } from "../../services/annotations";
import "../../next/admin.css";
import { moveLabel, thinkingLessonName } from "../../../shared/thinking-process.mjs";
import { thinkingModel } from "../../../shared/thinking-model.mjs";

/**
 * 생각 시범 편집: 방법 수업(생각 과정 수업) 첫 글의 시범 대본을 고쳐 이 기기의 학생 화면에 반영한다.
 * 고치는 것은 장마다의 생각 문장과 '이렇게 읽기 쉬워요'의 두 문장이다. 질문·읽는 방법·본문 표시·예상하기는 원고에서 고친다.
 */
export function ThinkingLessonWorkbench() {
  const script=useThinkingScript();
  // 처음에는 학생에게 먼저 열리는 수업을 연다.
  const [lessonId,setLessonId]=useState(methodLessonsForGrade(5)[0]?.id||"");
  const [selected,setSelected]=useState(0);
  const [saved,setSaved]=useState(false);
  const [preview,setPreview]=useState(false);
  const failed=useReadingStorageStatus(s=>s.failed);
  const lesson=methodLessonById(lessonId);
  if(!lesson) return <Notice tone="info" title="편집할 수업이 없어요">새 틀로 쓴 시범이 2편 이상 같은 읽는 방법을 쓸 때 방법 수업이 만들어집니다.</Notice>;
  const first=lesson.parts[0].lesson;
  const model=thinkingModel(first.model);
  const passage=progressivePassage(first,"standard");
  const draft:ScriptEdit=script.drafts[lesson.id]||script.applied[lesson.id]||scriptOf(model);
  const change=(next:ScriptEdit)=>{script.edit(lesson.id,next);setSaved(false);};
  // 편집 목록: 시범의 장들, 그리고 있으면 '이렇게 읽기 쉬워요'.
  const slipIndex=model.slip?model.steps.length:-1;
  const index=Math.min(selected,model.slip?slipIndex:model.steps.length-1);
  const onSlip=index===slipIndex;
  const step=onSlip?undefined:model.steps[index];
  const paragraph=step?.paragraph?passage.paragraphs.find(p=>p.id===step.paragraph)?.sentences[0].text:undefined;
  const mark=step?.quote&&step.kind?[{quote:step.quote,kind:step.kind}]:[];
  const stepTitle=(i:number)=>moveLabel(model.steps[i].move,lesson.grade);
  const quoteBlock=step?(paragraph?<blockquote className="am-quote"><MarkedSentence text={paragraph} marks={mark}/></blockquote>:<p className="am-fine">이 장은 본문 표시 없이 선생님의 말만 보여 줍니다.</p>):null;
  return <>
    <Card className="am-script" title="사고 시범 편집실" aside={<Chip>{thinkingLessonName} · 기기 내 초안</Chip>}>
      <Field label="편집할 수업" hint="같은 읽는 방법으로 글 2~3편을 잇는 수업입니다. 시범은 첫 글의 것만 씁니다.">
        <Select value={lesson.id} onChange={e=>{setLessonId(e.target.value);setSelected(0);setSaved(false);}}>
          {methodLessons.map(m=><option key={m.id} value={m.id}>{m.grade}학년 · {m.strategy.name} · {m.parts[0].lesson.title}</option>)}
        </Select>
      </Field>
      <p className="am-script__goal"><small>시범 질문 · {model.skill}</small>{model.question}</p>
      <p className="am-fine"><b>읽는 방법</b> {lesson.strategy.name} · {lesson.strategy.when}{script.applied[lesson.id]&&" · 이 기기에 반영한 대본이 있습니다"}</p>
      <div className="am-script__grid">
        <nav className="am-script__steps" aria-label="편집할 사고 시범">
          {model.steps.map((m,i)=><button type="button" key={i} aria-pressed={index===i} onClick={()=>setSelected(i)}>
            <span className="num" aria-hidden="true">{i+1}</span>
            <span><b>{stepTitle(i)}</b><small>{m.kind?`${annotationKinds[m.kind].symbol} ${annotationKinds[m.kind].label}`:"본문 표시 없음"}{m.predict?" · 예상하기":""}</small></span>
          </button>)}
          {model.slip&&<button type="button" aria-pressed={onSlip} onClick={()=>setSelected(slipIndex)}>
            <span className="num" aria-hidden="true">!</span>
            <span><b>이렇게 읽기 쉬워요</b><small>마지막 장에 함께 나옵니다</small></span>
          </button>}
        </nav>
        <div className="am-script__editor">
          {onSlip&&draft.slip?<>
            <p className="am-h">흔한 잘못과 바로잡는 말</p>
            <Field label="이렇게 읽기 쉬워요" hint="학생이 흔히 하는 잘못된 읽기를 한 문장으로 적어 주세요.">
              <TextArea rows={3} value={draft.slip.thought} onChange={e=>change({...draft,slip:{...draft.slip!,thought:e.target.value}})}/>
            </Field>
            <Field label="선생님의 말" hint="무엇을 다시 보면 되는지 짚어 주세요.">
              <TextArea rows={4} value={draft.slip.fix} onChange={e=>change({...draft,slip:{...draft.slip!,fix:e.target.value}})}/>
            </Field>
          </>:<>
            <p className="am-h">시범이 짚는 본문 · {step?.kind?annotationKinds[step.kind].label:"표시 없음"}</p>
            {quoteBlock}
            <Field label={`선생님의 생각 · ${stepTitle(index)}`}
              hint="어디를 왜 보는지 한 걸음만 말하도록 적어 주세요. 질문·읽는 방법·본문 표시·예상하기는 원고에서 고칩니다.">
              <TextArea rows={5} value={draft.steps[index]??""} onChange={e=>change({...draft,steps:draft.steps.map((t,i)=>i===index?e.target.value:t)})}/>
            </Field>
          </>}
        </div>
      </div>
      <ul className="am-script__checks">
        <li><Check size={16} aria-hidden="true"/>걸음별 시범 {model.steps.length}장</li>
        <li><Check size={16} aria-hidden="true"/>같은 방법으로 잇는 글 {lesson.parts.length}편</li>
        <li data-todo="">교육·사실 검수 전 초안</li>
      </ul>
      {saved&&<Notice tone={failed?"danger":"ok"} role={failed?"alert":"status"}>{failed?"기기에 저장하지 못했습니다. 대본을 복사해 주세요.":`이 기기의 ${thinkingLessonName}에 반영했습니다. 정규 수업의 시범과 원고는 바뀌지 않으며, 정식 게시 승인을 대신하지 않습니다.`}</Notice>}
      <div className="ui-form__actions am-script__actions">
        <Button variant="ghost" onClick={()=>{script.reset(lesson.id);setSaved(false);}}><RotateCcw size={18} aria-hidden="true"/>원고의 대본으로</Button>
        <Button variant="secondary" onClick={()=>setPreview(true)}><Eye size={18} aria-hidden="true"/>학생 화면 미리보기</Button>
        <Button disabled={!scriptFits(model,draft)} onClick={()=>{script.edit(lesson.id,draft);script.apply(lesson.id,model,new Date().toISOString());setSaved(true);}}>이 기기의 {thinkingLessonName}에 반영<ArrowRight size={18} aria-hidden="true"/></Button>
      </div>
    </Card>
    <Dialog open={preview} title="학생에게 보이는 생각 시범" onClose={()=>setPreview(false)}
      footer={<Button variant="secondary" onClick={()=>setPreview(false)}>닫기</Button>}>
      {onSlip&&draft.slip?<>
        <p className="am-h">마지막 장 · 이렇게 읽기 쉬워요</p>
        <aside className="am-script__model"><b>이렇게 읽기 쉬워요</b><p>“{draft.slip.thought}”</p></aside>
        <aside className="am-script__model"><b>선생님의 말</b><p>{draft.slip.fix}</p></aside>
      </>:<>
        <p className="am-h">시범 {index+1} / {model.steps.length} · {stepTitle(index)}</p>
        {quoteBlock}
        <aside className="am-script__model"><b>선생님의 생각</b><p>“{draft.steps[index]}”</p></aside>
      </>}
      <p className="am-fine">작성 중인 초안의 미리보기입니다. 학생의 진행 위치와 응답은 바꾸지 않습니다.</p>
    </Dialog>
  </>;
}
