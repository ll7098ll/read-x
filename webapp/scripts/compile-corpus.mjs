import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { modelProblems, thinkingModel } from "../shared/thinking-model.mjs";

const LEVELS=["supported","standard","challenge"];

// 시범은 옛 틀(장 3개)과 새 틀(질문·방법·걸음별 장)이 함께 있다. 꼴은 shared/thinking-model이 보고,
// 내용 규칙 5개는 scripts/check_reading_lessons.py가 본다.
function validateModel(lesson){
  const problems=modelProblems(lesson);
  if(problems.length) throw new Error(`Invalid model: ${lesson.id}: ${problems.join(", ")}`);
}
// 옛 기준 자료의 '교사 생각 시범' 칸에는 본문 표시가 있는 첫 장을 넣는다.
function firstMarkedStep(lesson){
  const step=thinkingModel(lesson.model).steps.find(s=>s.quote);
  return {evidenceQuote:step.quote,reasoning:step.thought};
}

// 2026-12-14 글·문항 추가 계획 4-2: 옛 기준 원고가 없는 새 정규 수업 글. revisions/와 같은 형식이고
// data/curriculum_2022/additions/grade-{학년}.json에 둔다. 모두 초안이며 교사 검토 전이다.
async function readAdditions(revisionDirectory,taken){
  const directory=path.join(revisionDirectory,"..","additions");
  const lessons=[];
  for(let grade=1;grade<=6;grade++){
    const source=path.join(directory,`grade-${grade}.json`);
    if(!existsSync(source)) continue;
    for(const lesson of JSON.parse(await readFile(source,"utf8"))){
      if(lesson.grade!==grade) throw new Error(`Addition grade mismatch: ${lesson.id}`);
      if(taken.has(lesson.sourcePassageId)) throw new Error(`Duplicate addition ID: ${lesson.id}`);
      taken.add(lesson.sourcePassageId);
      if(lesson.editorialReview?.teacherReview!=="pending" || lesson.addition?.state!=="draft") throw new Error(`Addition must stay a draft: ${lesson.id}`);
      validateLesson(lesson);
      lessons.push(lesson);
    }
  }
  return lessons;
}

function validateLesson(lesson){
  const core=lesson.layers.supported;
  if(lesson.questions.length!==5 || LEVELS.some(l=>!lesson.layers[l]?.length)) throw new Error(`Incomplete revision: ${lesson.id}`);
  for(const q of lesson.questions){
    if(!q.evidence.length || q.evidence.some(id=>!core.some(p=>p.id===id))) throw new Error(`Missing evidence: ${q.id}`);
    if(q.responseKind!=="explanation" && (!q.options[q.answer] || q.optionReasons.length!==q.options.length || (q.skill==="새 상황 적용" && !q.scenario))) throw new Error(`Invalid choice question: ${q.id}`);
  }
  validateModel(lesson);
  for(const [level,questions] of Object.entries(lesson.levelQuestions || {})) {
    const paragraphs=LEVELS.slice(0,LEVELS.indexOf(level)+1).flatMap(l=>lesson.layers[l]);
    if(questions.length!==5) throw new Error(`Invalid level tasks: ${lesson.id}`);
    for(const q of questions) if(q.evidence.some(id=>!paragraphs.some(p=>p.id===id))) throw new Error(`Missing level evidence: ${q.id}`);
  }
}

function additionPassage(lesson){
  const readingVariants=Object.fromEntries(LEVELS.map((level,i)=>[level,LEVELS.slice(0,i+1).flatMap(l=>lesson.layers[l].map(p=>p.text))]));
  const cut=lesson.concept.indexOf(" · ");
  if(cut<1) throw new Error(`Invalid concept label: ${lesson.id}`);
  return {id:lesson.sourcePassageId,version:1,grade:lesson.grade,subject:lesson.concept.slice(0,cut),conceptNames:[lesson.concept.slice(cut+3)],
    goalIds:lesson.goalIds,standardIds:lesson.standardIds||[],purpose:"practice",title:lesson.title,paragraphs:readingVariants.standard,readingVariants,
    charCount:readingVariants.standard.join(" ").length,readabilityState:"editorial_draft_not_calibrated",reviewState:"needs_review",publicationState:"unpublished",
    provenance:{authorship:"본 프로젝트용 신규 집필 초안",date:"2026-12-14",plan:"docs/PASSAGE_ITEM_ADDITION_PLAN_2026-12-14.md",factualReview:"needs_review"},
    batch:"addition-2026-12-14",origin:"신규 집필",revisedLessonId:lesson.id,editorialReview:lesson.editorialReview,
    contentHash:createHash("sha256").update(readingVariants.standard.join("\n")).digest("hex"),
    diagnostic:{purpose:"scaffolded_practice",items:lesson.questions},
    teacherThinkingModel:firstMarkedStep(lesson)};
}

export async function compileCorpus(root, app) {
  const directory = path.join(root, "data/curriculum_2022/revisions");
  const baseline = JSON.parse(await readFile(path.join(directory,"baseline-v1.json"),"utf8"));
  const lessons=[];
  for(let grade=1;grade<=6;grade++){
    const source=path.join(directory,`grade-${grade}.json`);
    lessons.push(...JSON.parse(await readFile(source,"utf8")));
  }
  const byId=new Map(lessons.map(l=>[l.sourcePassageId,l]));
  if(byId.size!==lessons.length) throw new Error("Duplicate revision IDs");
  if(lessons.length!==144 || baseline.passages.some(p=>!byId.has(p.id))) throw new Error("All 144 revisions are required");
  const levels=["supported","standard","challenge"];
  for(const lesson of lessons){
    const old=baseline.passages.find(p=>p.id===lesson.sourcePassageId);
    if(!old || old.grade!==lesson.grade || old.contentHash!==lesson.editorialReview.baselineHash) throw new Error(`Baseline mismatch: ${lesson.id}`);
    const core=lesson.layers.supported;
    if(lesson.questions.length!==5 || levels.some(l=>!lesson.layers[l]?.length)) throw new Error(`Incomplete revision: ${lesson.id}`);
    for(const q of lesson.questions){
      if(!q.evidence.length || q.evidence.some(id=>!core.some(p=>p.id===id))) throw new Error(`Missing evidence: ${q.id}`);
      if(q.responseKind!=="explanation" && (!q.options[q.answer] || q.optionReasons.length!==q.options.length || (q.skill==="새 상황 적용" && !q.scenario))) throw new Error(`Invalid choice question: ${q.id}`);
    }
    validateModel(lesson);
    for(const [level,questions] of Object.entries(lesson.levelQuestions || {})) {
      const paragraphs=levels.slice(0,levels.indexOf(level)+1).flatMap(l=>lesson.layers[l]);
      if(questions.length!==5) throw new Error(`Invalid level tasks: ${lesson.id}`);
      for(const q of questions) if(q.evidence.some(id=>!paragraphs.some(p=>p.id===id))) throw new Error(`Missing level evidence: ${q.id}`);
    }
  }
  const passages=baseline.passages.map(old=>{
    const lesson=byId.get(old.id);
    if(!lesson) return old;
    const readingVariants=Object.fromEntries(levels.map((level,i)=>[level,levels.slice(0,i+1).flatMap(l=>lesson.layers[l].map(p=>p.text))]));
    const {table,teacherThinkingModel,independentCheck,writingPrompt,diagnostic,legacyPerformanceGoal,conceptIds,...metadata}=old;
    // 소재를 바꾼 글이 있으므로 교과·개념 표기는 옛 기준 자료가 아니라 개정 원고("교과 · 개념")를 따른다.
    const cut=lesson.concept.indexOf(" · ");
    if(cut<1) throw new Error(`Invalid concept label: ${lesson.id}`);
    const labels={subject:lesson.concept.slice(0,cut),conceptNames:[lesson.concept.slice(cut+3)],originalConceptIds:conceptIds,standardIds:lesson.standardIds||[]};
    return {...metadata,...labels,version:2,originalPurpose:old.purpose,purpose:"practice",title:lesson.title,paragraphs:readingVariants.standard,readingVariants,
      revisedLessonId:lesson.id,reviewState:"needs_review",editorialReview:lesson.editorialReview,
      contentHash:createHash("sha256").update(readingVariants.standard.join("\n")).digest("hex"),
      diagnostic:{purpose:"scaffolded_practice",items:lesson.questions},
      teacherThinkingModel:firstMarkedStep(lesson)};
  });
  const challengeReplacements=lessons.filter(l=>l.levelQuestions?.challenge).length;
  const additions=await readAdditions(directory,new Set(lessons.map(l=>l.sourcePassageId)));
  passages.push(...additions.map(additionPassage));
  const corpus={...baseline,version:2,revisionCoverage:{revised:lessons.length,total:baseline.passages.length,levelVariants:lessons.length*3,practiceQuestions:lessons.length*5,challengeReplacements},
    additionCoverage:{added:additions.length,levelVariants:additions.length*3,practiceQuestions:additions.length*5,byGrade:Object.fromEntries([1,2,3,4,5,6].map(g=>[g,additions.filter(l=>l.grade===g).length]))},passages};
  await writeFile(path.join(app,"src/data/corpusLessons.generated.json"),JSON.stringify([...lessons,...additions]));
  await writeFile(path.join(root,"data/curriculum_2022/passage_corpus.json"),JSON.stringify(corpus,null,2)+"\n");
  return corpus;
}
