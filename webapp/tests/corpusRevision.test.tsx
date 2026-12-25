import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { corpusLessons, revisedLessonForSlot } from "../src/data/corpusReading";
import { masterData } from "../src/data/lessonCatalog";
import { progressiveLessonAtLevel, progressivePassage, thinkingLadder } from "../src/data/progressiveReading";
import { readingLevels, assessPassage } from "../src/data/readingPolicy";
import { createProgressiveRun, editProgressiveResponse, givenParagraphs, submitProgressiveResponse, canAdvanceProgressive, advanceProgressive, restartProgressive, type ProgressiveRun } from "../src/services/progressiveReading";
import { paragraphSentences } from "../shared/guided-practice.mjs";
import { ProgressiveLessonPlayer, ProgressiveLessonView, ProgressiveReadingStudio } from "../src/components/student/ProgressiveReadingStudio";
import { CorpusReadingStudio } from "../src/components/student/CorpusReadingStudio";
import { useReadingWorkspace } from "../src/store/useReadingWorkspace";
import { lessonFigures } from '../src/data/lessonFigures';
import { thinkingModel } from "../shared/thinking-model.mjs";
import figureLessons from '../src/data/corpusLessons.generated.json';

test("분실물 안내 표지는 해당 판본의 첫 시범에만 표시한다", () => {
  const target = corpusLessons.find(lesson => lesson.sourcePassageId === "P22-G3-S1-02")!;
  const other = revisedLessonForSlot("G3-EXP-V1-3")!;
  assert.ok(other && other.id !== target.id);
  const initial = createProgressiveRun();
  const render = (lesson: typeof target, run: ProgressiveRun) => renderToStaticMarkup(
    <ProgressiveLessonView sourceLesson={lesson} level="standard" run={run} setRun={() => {}}/>
  );
  const cover = /brand\/editorial\/lost-and-found\.webp/;
  assert.match(render(target, initial), cover);
  assert.doesNotMatch(render(target, { ...initial, modelStep: 1 }), cover);
  assert.doesNotMatch(render(target, { ...initial, phase: "questions" }), cover);
  assert.doesNotMatch(render(target, { ...initial, phase: "complete" }), cover);
  assert.doesNotMatch(render(other, initial), cover);
});

// 2026-12-14 글·문항 추가 계획 4-2의 새 글(옛 기준 원고 없음, version 1)
const addedLessons=corpusLessons.filter(l=>l.id.startsWith("corpus-v1:A22-"));
const revisedLessons=corpusLessons.filter(l=>l.version===2);

test("개정 144편과 추가 150편 모두 3수준의 분량, 근거, 기본 문항과 도전 교체 문항을 검증한다",()=>{
  assert.equal(revisedLessons.length,144);
  assert.deepEqual([1,2,3,4,5,6].map(g=>revisedLessons.filter(l=>l.grade===g).length),[20,20,26,26,26,26]);
  assert.deepEqual([1,2,3,4,5,6].map(g=>addedLessons.filter(l=>l.grade===g).length),[28,28,24,24,22,24]);
  assert.equal(corpusLessons.length,revisedLessons.length+addedLessons.length);
  const uniqueQuestions=new Set<string>();
  let replacements=0,addedReplacements=0;
  for(const original of corpusLessons){
    assert.ok(original.version===2 || (original.version===1 && addedLessons.includes(original)),original.id);
    if(original.version===1 && original.levelQuestions?.challenge) addedReplacements++;
    if(original.version===1) continue;
    if(original.levelQuestions?.challenge) replacements++;
    for(const level of readingLevels){
      const lesson=progressiveLessonAtLevel(original,level);
      const p=progressivePassage(lesson,level);
      const texts=p.paragraphs.map(p=>p.sentences[0].text);
      assert.equal(assessPassage(texts,lesson.grade,level).lengthLabel,"분량 범위 안",p.id);
      assert.equal(new Set(p.paragraphs.map(p=>p.id)).size,p.paragraphs.length);
      assert.deepEqual(lesson.questions.map(q=>q.skill),[...thinkingLadder]);
      assert.equal(lesson.questions.length,5);
      for(const [i,q] of lesson.questions.entries()){
        uniqueQuestions.add(q.id);
        assert.ok(q.evidence.length && q.evidence.every(id=>p.paragraphs.some(p=>p.id===id)),q.id);
        assert.equal(q.hints.length,3);
        if(q.responseKind==="explanation"){
          assert.equal(q.options.length,0);assert.equal(q.answer,-1);
          assert.ok(q.rubric && q.rubric.length>=(q.taskKind==="writing"?3:2),q.id);
        }
        else {
          if(i===4) assert.ok(q.scenario && q.scenario.length>20,q.id);
          assert.equal(q.options.length,lesson.grade<=2?3:lesson.grade<=4?4:5);
          assert.equal(new Set(q.options).size,q.options.length);
          assert.equal(q.optionReasons.length,q.options.length);
          assert.ok(q.options[q.answer]);
        }
      }
      for(const m of thinkingModel(lesson.model).steps.filter(m=>m.paragraph)) assert.ok(p.paragraphs.find(p=>p.id===m.paragraph)?.sentences[0].text.includes(m.quote));
      if(level==="challenge" && original.levelQuestions?.challenge){
        const baseIds=new Set(original.questions.map(q=>q.id)),added=lesson.questions.filter(q=>!baseIds.has(q.id));
        assert.ok(added.length,original.id);
        assert.ok(added.some(q=>q.evidence.some(id=>original.layers.challenge.some(p=>p.id===id))),original.id);
      }
    }
  }
  assert.equal(replacements,124);assert.equal(uniqueQuestions.size,867);
  // 추가 글도 같은 규칙: 3수준 분량 범위, 근거가 보이는 글 안, 선지 수, 시범 인용
  for(const original of addedLessons){
    for(const level of readingLevels){
      const lesson=progressiveLessonAtLevel(original,level);
      const p=progressivePassage(lesson,level);
      assert.equal(assessPassage(p.paragraphs.map(p=>p.sentences[0].text),lesson.grade,level).lengthLabel,"분량 범위 안",p.id);
      assert.deepEqual(lesson.questions.map(q=>q.skill),[...thinkingLadder]);
      for(const q of lesson.questions){
        assert.ok(q.evidence.length && q.evidence.every(id=>p.paragraphs.some(p=>p.id===id)),q.id);
        assert.equal(q.hints.length,3);
        if(q.responseKind==="explanation") assert.ok(q.rubric && q.rubric.length>=(q.taskKind==="writing"?3:2),q.id);
        else {
          assert.equal(q.options.length,lesson.grade<=2?3:lesson.grade<=4?4:5,q.id);
          assert.equal(new Set(q.options).size,q.options.length,q.id);
          assert.ok(q.options[q.answer],q.id);
        }
      }
      for(const m of thinkingModel(lesson.model).steps.filter(m=>m.paragraph)) assert.ok(p.paragraphs.find(p=>p.id===m.paragraph)?.sentences[0].text.includes(m.quote),original.id);
    }
    assert.ok(original.questions.filter(q=>q.goalAction).length>=1,original.id);
  }
  assert.ok(addedReplacements>=addedLessons.filter(l=>l.grade>=2).length);
  // 쓰기 목표 30편은 모두 직접 쓰는 과제가 있다.
  const writing=revisedLessons.filter(l=>/-EXP-W\d:/.test(l.id));
  assert.equal(writing.length,30);
  const addedWriting=addedLessons.filter(l=>l.goalIds.some(g=>/-W\d$/.test(g)));
  assert.equal(addedWriting.length,60);
  for(const l of addedWriting) assert.ok(l.questions.some(q=>q.taskKind==="writing"),l.id);
  for(const l of writing) assert.ok(l.questions.some(q=>q.taskKind==="writing"),l.id);
});

test("기존 96개 수업 주소 모두 원래 학년·지문 식별자를 유지해 개정본에 연결된다",()=>{
  for(const slot of masterData.expository_slots_96!){
    const lesson=revisedLessonForSlot(slot.slot_id);
    assert.ok(lesson,slot.slot_id);assert.equal(lesson.grade,slot.grade_num);
    assert.equal(lesson.sourcePassageId,`passage:${slot.slot_id}:001`);
    assert.ok(lesson.id.startsWith("corpus-v2:"));
  }
});

test("서술 응답은 선택지 없이 저장되며 내용 정답을 판정하지 않고 수정·도움 기록을 보존한다",()=>{
  const lesson=progressiveLessonAtLevel(corpusLessons.find(l=>l.grade===4)!,"challenge");
  const q=lesson.questions[3];
  let run=editProgressiveResponse({...createProgressiveRun(),phase:"questions",index:3,reached:3},q.id,{reason:"  내 설명을 교사와 검토합니다.  ",evidence:q.evidence});
  run=submitProgressiveResponse(run,lesson,"challenge",q.id,"one","2026-10-15T00:00:00Z");
  const first=structuredClone(run.responses[q.id].submissions[0]);
  assert.equal(first.choice,null);assert.equal(first.choiceMatch,null);assert.equal(first.explanationReview,"pending");
  assert.equal(first.passageExposure,"practiced");assert.equal(first.support,"independent");
  assert.equal(first.reason,"내 설명을 교사와 검토합니다.");assert.ok(canAdvanceProgressive(run,lesson));
  assert.equal(submitProgressiveResponse(run,lesson,"challenge",q.id,"duplicate","now"),run);
  run=editProgressiveResponse(run,q.id,{reason:"조건을 더 보태 고친 설명입니다.",hintLevel:1});
  assert.equal(canAdvanceProgressive(run,lesson),false);
  run=submitProgressiveResponse(run,lesson,"challenge",q.id,"two","now");
  assert.deepEqual(run.responses[q.id].submissions[0],first);
  assert.equal(run.responses[q.id].submissions[1].support,"guided");
  assert.equal(run.responses[q.id].submissions[1].revised,true);
  assert.equal(advanceProgressive(run,lesson).index,4);
  assert.deepEqual(restartProgressive(run).archives[0].responses[q.id].submissions[0],first);
});

test("도전 문항은 추가 사례 근거가 필요하고 도움글에서 도전 문단 제출을 허용하지 않는다",()=>{
  const original=corpusLessons.find(l=>l.grade===3)!;
  const lesson=progressiveLessonAtLevel(original,"challenge"),q=lesson.questions[3];
  let run=editProgressiveResponse({...createProgressiveRun(),phase:"questions",index:3,reached:3},q.id,{reason:"확인한 설명",evidence:[original.layers.supported[0].id]});
  run=submitProgressiveResponse(run,lesson,"challenge",q.id,"partial","now");
  assert.equal(run.responses[q.id].submissions[0].evidenceMatch,false);
  assert.equal(canAdvanceProgressive(run,lesson),false);
  const coreQ=original.questions[3];
  const bad=editProgressiveResponse(createProgressiveRun(),coreQ.id,{reason:"다른 수준 근거",evidence:q.evidence});
  assert.equal(submitProgressiveResponse(bad,original,"supported",coreQ.id,"invalid","now"),bad);
});

test("432개 수준에서 선택한 문항과 본문을 렌더하고 응답 전 예시 답변을 숨긴다",()=>{
  for(const original of corpusLessons)for(const level of readingLevels){
    const lesson=progressiveLessonAtLevel(original,level),q=lesson.questions[3];
    useReadingWorkspace.getState().save(`${lesson.id}-${level}`,"progressive-v1",{...createProgressiveRun(),phase:"questions",index:3,reached:3});
    const html=renderToStaticMarkup(<ProgressiveLessonPlayer lesson={original} level={level}/>).replace(/&quot;/g,'"').replace(/&#x27;/g,"'").replace(/&gt;/g,">").replace(/&lt;/g,"<").replace(/&amp;/g,"&");
    assert.ok(html.includes(q.prompt),q.id);
    assert.ok(!html.includes(q.explanation),q.id);
    assert.equal(html.includes(`type="radio" class="sr-only" name="${q.id}"`),q.responseKind!=="explanation",q.id);
    assert.ok(!html.includes("NaN"));
    // 낱말 풀이 버튼이 글 사이에 들어가므로 태그를 걷어낸 글자로 본문을 확인한다.
    assert.ok(html.replace(/<[^>]*>/g,"").includes(original.layers.supported[0].text));
  }
  useReadingWorkspace.setState({sessions:{},lastSlotId:null});
});

test("단계별 읽기 학년 선택에는 해당 학년의 모든 개정 지문만 제공하고 구형 6편은 학생 목록에서 감춘다",()=>{
  useReadingWorkspace.getState().save("progressive-preferences","grade",6);
  const html=renderToStaticMarkup(<ProgressiveReadingStudio/>);
  for(const l of corpusLessons.filter(l=>l.grade===6)) assert.ok(html.includes(l.title));
  assert.ok(html.includes(`교과 읽기 지문 ${corpusLessons.length}편`));
  assert.ok(!html.includes("읽기 전략 연습"));
  useReadingWorkspace.setState({sessions:{},lastSlotId:null});
});

test("낱말 풀이는 현재 수준에 없는 낱말과 V2-1 풀이 전 표적어를 가린다",()=>{
  const base=corpusLessons.find(l=>l.goalIds?.includes("G5-EXP-V2-1"))!;
  const q0=base.questions[0];
  const sampleWord="표적어예시";
  const challengeOnly="도전전용어";
  const custom={
    ...base,
    layers:{
      ...base.layers,
      supported:[{...base.layers.supported[0],text:`${base.layers.supported[0].text} ${sampleWord}.`},...base.layers.supported.slice(1)],
      challenge:[{...base.layers.challenge[0],text:`${base.layers.challenge[0].text} ${challengeOnly}.`},...base.layers.challenge.slice(1)],
    },
    vocabulary:[
      ...base.vocabulary,
      {word:sampleWord,meaning:"가려야 할 표적어 뜻"},
      {word:challengeOnly,meaning:"도전글에서만 보이는 낱말 뜻",minLevel:"challenge" as const},
    ],
    questions:[{...q0,prompt:`문맥에서 ‘${sampleWord}’의 뜻으로 알맞은 것은?`},...base.questions.slice(1)],
  };
  useReadingWorkspace.getState().save(`${custom.id}-supported`,"progressive-v1",{...createProgressiveRun(),phase:"questions",index:0,reached:0});
  const htmlBefore=renderToStaticMarkup(<ProgressiveLessonPlayer lesson={custom} level="supported"/>);
  assert.ok(!htmlBefore.includes("가려야 할 표적어 뜻"));
  assert.ok(!htmlBefore.includes("도전글에서만 보이는 낱말 뜻"));
  useReadingWorkspace.getState().save(`${custom.id}-challenge`,"progressive-v1",{...createProgressiveRun(),phase:"model",modelStep:0});
  const htmlChallenge=renderToStaticMarkup(<ProgressiveLessonPlayer lesson={custom} level="challenge"/>);
  assert.ok(htmlChallenge.includes("도전글에서만 보이는 낱말 뜻"));
  useReadingWorkspace.setState({sessions:{},lastSlotId:null});
});

test("자료실에서 고른 수준은 이전 수업의 수준 선호보다 우선하고 해당 본문을 연다",()=>{
  const lesson=corpusLessons.find(l=>l.sourcePassageId==="passage:G5-EXP-V2-2:001")!;
  useReadingWorkspace.getState().save(lesson.id,"selected-level","supported");
  const html=renderToStaticMarkup(<CorpusReadingStudio lesson={lesson} initialLevel="challenge"/>);
  assert.match(html,/aria-pressed="true"[^>]*>도전글/);
  assert.ok(html.includes(lesson.layers.challenge.at(-1)!.text));
  useReadingWorkspace.setState({sessions:{},lastSlotId:null});
});

test("사고구술은 사례 소개 문장 대신 실제 수치·조건에 표시하고 충분한 직접 근거를 인정한다",()=>{
  const speed=corpusLessons.find(l=>l.sourcePassageId==="P22-G6-S1-01")!;
  // 2026-12-19: 6학년 시범을 새 틀로 다시 썼다. 수와 조건이 든 문장을 짚는 장은 관계 연결 장이다.
  assert.ok(thinkingModel(speed.model).steps[1].quote!.includes("걸린 시간은 1분, 곧 60초"));
  const fossil=revisedLessonForSlot("G5-EXP-V2-2")!;
  assert.ok(thinkingModel(fossil.model).steps[1].quote!.includes("알갱이들이 서로 단단히 붙습니다"));
  const q=fossil.questions[0];
  // 첫 질문은 반쯤 푼 문제다: 근거 문단은 짚어 주고, 그 안에서 문장을 골라야 제출된다.
  const given=givenParagraphs(progressivePassage(fossil,"standard"),q);
  let run=editProgressiveResponse({...createProgressiveRun(),phase:"questions",index:0,reached:0},q.id,{reason:"뼈와 이빨, 껍데기는 단단해서 잘 썩지 않습니다."});
  assert.equal(submitProgressiveResponse(run,fossil,"standard",q.id,"no-sentence","now"),run);
  run=editProgressiveResponse(run,q.id,{clues:[{paragraph:given[0].id,quote:paragraphSentences(given[0].text)[0].text}]});
  run=submitProgressiveResponse(run,fossil,"standard",q.id,"direct","now");
  assert.deepEqual(run.responses[q.id].submissions[0].evidence,q.evidence);
  assert.ok(canAdvanceProgressive(run,fossil));
});

test('본문의 표·그래프는 한 문단에만 붙고 값이 그 수업의 글과 같다', () => {
  const lessons = figureLessons as unknown as { id: string; layers: Record<string, { text: string }[]> }[];
  for (const f of lessonFigures) {
    const hits = lessons.flatMap(l => Object.values(l.layers).flat().filter(p => p.text.includes(f.match)).map(p => ({ l, p })));
    assert.equal(hits.length, 1, f.match);
    const whole = Object.values(hits[0].l.layers).flat().map(p => p.text).join('\n');
    if (f.kind === 'table') for (const cell of f.rows.flat()) assert.ok(hits[0].p.text.includes(cell), `${f.caption}: ${cell}`);
    if (f.kind === 'picto') for (const [name, n] of f.rows) assert.match(hits[0].p.text, new RegExp(`${name} ${f.icon}{${n}}(?!${f.icon})`));
    if (f.kind === 'line') for (const v of f.series.flatMap(s => s.values)) assert.match(whole, new RegExp(`(?<!\\d)${v}(센티미터|마리)`));
    if (f.kind === 'bars') for (const [name, v] of f.rows) assert.match(whole, new RegExp(`${name} ${v}${f.unit}`));
  }
});
