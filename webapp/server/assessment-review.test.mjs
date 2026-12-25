import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {placementForm,placementFormAtVersion,publicForm} from './placement-content.mjs';
import {courseBundle,courseOrder} from './course-content.mjs';
import {matchesAssessmentEvidence,authoredReviewVersion} from './assessment-review.mjs';
import {authoredGrades} from './assessment-2026-12/index.mjs';
import {auditAuthoredGrade,authoredChoiceCount,checkPassageRange,minLongChecksPerCourse,charCount,courseGoalsFor} from './assessment-authoring-rules.mjs';
import {legacyCourseLessonIds as courseLessonIds} from '../shared/learning-config.mjs'; // 원고의 goal은 g16-course-4 당시 배치 기준
import {createHash} from 'node:crypto';
const lessons=JSON.parse(readFileSync(new URL('../src/data/corpusLessons.generated.json',import.meta.url)));
const check=(grade,course,index)=>courseBundle(grade,course,lessons).checks[index];
const previousCheck=(grade,course,index)=>courseBundle(grade,course,lessons,{version:'g16-course-3'}).checks[index];

test('all 476 unique diagnostic/check variants have source-accurate keys, explanations and uncalibrated editorial difficulty',()=>{
 let count=0;const diagnostic=new Set();
 function verify(q,paragraphs){
  count++;assert.equal(q.editorialReview.version,authoredReviewVersion);
  assert.equal(q.editorialReview.empiricalDifficulty,'미보정');assert.match(q.difficulty.basis,/보정하기 전/);
  assert.ok(q.explanation.length>=12);assert.ok(q.sampleResponse);assert.ok(q.scoringGuide.full);assert.ok(q.scoringGuide.doNotRequire);
  assert.ok(q.evidence.length);assert.deepEqual(q.evidenceQuotes,q.evidence.map(i=>({paragraph:i,text:paragraphs[i]})));
  assert.ok(q.evidenceQuotes.every(e=>typeof e.text==='string'&&e.text.length));
  if(q.options.length){assert.ok(q.options[q.answer]);assert.equal(new Set(q.options).size,q.options.length);assert.equal(q.optionReasons.length,q.options.length);assert.ok(q.optionReasons.every(r=>r.length>=12));}
 }
 for(let g=1;g<=6;g++){
  const common=placementForm(g);
  for(const branch of [null,'support','extend']){
   const form=placementForm(g,branch);
   assert.deepEqual(form.questions.slice(0,common.questions.length),common.questions,'branch must preserve answered common items');
   const mc=form.questions.filter(q=>q.options.length),distribution=mc[0].options.map((_,i)=>mc.filter(q=>q.answer===i).length);
   assert.ok(Math.max(...distribution)-Math.min(...distribution)<=1);
   for(const q of form.questions){const key=`${g}:${common.questions.some(c=>c.id===q.id)?'common':branch}:${q.id}`;if(diagnostic.has(key))continue;diagnostic.add(key);verify(q,form.passages.find(p=>p.id===q.passageId).paragraphs);}
   const pub=publicForm(form);for(const q of pub.questions)for(const k of ['answer','evidence','evidenceQuotes','explanation','optionReasons','sampleResponse','scoringGuide','editorialReview','difficulty','corrections'])assert.equal(k in q,false,`private diagnostic field: ${k}`);
   assert.ok(pub.passages.every(p=>!('questions'in p)));
  }
  for(const course of courseOrder)for(const q of courseBundle(g,course,lessons).checks){verify(q,q.paragraphs);assert.ok(matchesAssessmentEvidence(q,q.evidence));assert.equal(matchesAssessmentEvidence(q,[99]),false);}
 }
 // 판본 6: 5·6학년 분기 글에 16문항을 더했다(172 → 188).
 assert.equal(diagnostic.size,188);assert.equal(count,476);
});

test('g16-course-3: ambiguous preferences, return conditions, repeated draft information and forecast assumptions are corrected',()=>{
 assert.match(previousCheck(1,'evaluate',1).paragraphs[0],/사과는 좋아하지 않고 배/);
 const returning=previousCheck(1,'integrate',1);assert.match(returning.paragraphs[0],/오는 날/);assert.match(returning.paragraphs[1],/오늘은.*안 가고 내일/);assert.deepEqual(returning.evidence,[0,1]);
 const draft=previousCheck(2,'integrate',4);assert.match(draft.paragraphs[1],/“작품 이름은 봄입니다\.” 사용한 재료는 종이/);assert.equal(draft.options[draft.answer],'종이로 만들었다는 말');
 for(const g of [3,4])assert.match(previousCheck(g,'integrate',0).paragraphs[1],/실내.*확정/);
 assert.match(previousCheck(5,'connect',6).paragraphs[1],/담당자가 자리를 비워서/);
 const integrated=previousCheck(6,'integrate',7);assert.match(integrated.prompt,/모두 반영/);assert.match(integrated.options[integrated.answer],/전체 30명.*10명 중 6명.*20명 중 8명/);
});

test('g16-placement-4: grade-4 visit units and grade-2 table evidence agree with actual source rows',()=>{
 const form=placementFormAtVersion(4,null,'g16-placement-4'),shade=form.passages.find(p=>p.id==='shade'),questions=form.questions.filter(q=>q.passageId==='shade');
 assert.match(shade.paragraphs[0],/횟수/);assert.doesNotMatch(shade.paragraphs.join(' '),/\d+명/);
 assert.equal(questions[1].options[questions[1].answer],'6회');assert.match(questions[2].options[questions[2].answer],/이용 횟수/);
 const table=previousCheck(2,'evidence',5);assert.deepEqual(table.evidence,[2]);assert.ok(table.evidenceQuotes[0].text.includes(table.options[table.answer]));
});

test('new checks accept sufficient evidence with additional paragraphs; version-2 snapshots keep exact-set scoring',()=>{
 const current=previousCheck(4,'interpret',3),old=courseBundle(4,'interpret',lessons,{reviewed:false,version:'g16-course-3'}).checks[3];
 assert.deepEqual(current.evidence,[1]);assert.ok(matchesAssessmentEvidence(current,[0,1]));assert.equal(matchesAssessmentEvidence(current,[0]),false);
 assert.equal(matchesAssessmentEvidence(current,[-1,1]),false);assert.equal(matchesAssessmentEvidence(current,[1.5]),false);assert.equal(matchesAssessmentEvidence(current,null),false);
 assert.equal(matchesAssessmentEvidence({...old,evidence:[1]},[0,1]),false);assert.ok(matchesAssessmentEvidence(old,old.evidence));
 const previous=placementFormAtVersion(4,'extend','g16-placement-2');assert.equal(previous.version,'g16-placement-2');assert.ok(previous.questions.every(q=>!q.editorialReview));
 assert.notDeepEqual(previous.questions,placementForm(4,'extend').questions);
});

// 2026-12-10 개정 전 코드로 만든 자료의 해시. 옛 응시·계획의 글, 선지, 정답 위치가 바뀌면 실패한다.
const frozen={"placement":{"g34-pilot-1:3:null":"d7eee1c758ea393c","g34-pilot-1:3:support":"be74dba56aca6309","g34-pilot-1:3:extend":"0e0ca2815c3e8ed0","g34-pilot-1:4:null":"91afa3e31081192d","g34-pilot-1:4:support":"b707745046c4eedb","g34-pilot-1:4:extend":"3d3489565dcada85","g16-placement-2:1:null":"7dc6ca7788300792","g16-placement-2:1:support":"37dc671fe262bed1","g16-placement-2:1:extend":"b9aaf02ec43c984d","g16-placement-2:2:null":"4f7f2726da2cefc5","g16-placement-2:2:support":"1ecfd31a57caaafc","g16-placement-2:2:extend":"4879c8958d5f51c3","g16-placement-2:3:null":"9636ccc8c6c4edb9","g16-placement-2:3:support":"430ad9aa1b326f82","g16-placement-2:3:extend":"7d1b63e89b837082","g16-placement-2:4:null":"966529643c0f23db","g16-placement-2:4:support":"17c0b497db142e14","g16-placement-2:4:extend":"c4818685d4c304bf","g16-placement-2:5:null":"e73053122434110e","g16-placement-2:5:support":"dca6d3c7273c8933","g16-placement-2:5:extend":"f13ae3c3f47511fa","g16-placement-2:6:null":"388175878f49a563","g16-placement-2:6:support":"4dd330d93aedc82c","g16-placement-2:6:extend":"d1fd404fb4c47a52","g16-placement-3:1:null":"fe392222ae5157a8","g16-placement-3:1:support":"d378557cf27264d7","g16-placement-3:1:extend":"1665e0dca4f42bcb","g16-placement-3:2:null":"3055d8e68a0bcc9c","g16-placement-3:2:support":"17c695a493a1fa1a","g16-placement-3:2:extend":"06f4f3dedbb23cd8","g16-placement-3:3:null":"8e854ce17126684c","g16-placement-3:3:support":"cbd26bc0c535f210","g16-placement-3:3:extend":"796a3655e3f17967","g16-placement-3:4:null":"49c1fbd936db70d6","g16-placement-3:4:support":"d9daa6c3680e577d","g16-placement-3:4:extend":"aee15f6334286d64","g16-placement-3:5:null":"101a61e12af5f0c3","g16-placement-3:5:support":"db221f0ce97b1637","g16-placement-3:5:extend":"4ebb5b38316e0586","g16-placement-3:6:null":"8f9c7612442b57e6","g16-placement-3:6:support":"019ef779f2cdd2c3","g16-placement-3:6:extend":"48876344186ed7e0","g16-placement-4:1:null":"b7e5209c24f2217d","g16-placement-4:1:support":"6e58dfa0f3bc9352","g16-placement-4:1:extend":"56507180c216df93","g16-placement-4:2:null":"cd46cc73dd6e5fc8","g16-placement-4:2:support":"26ad3d9c4bbfe4e4","g16-placement-4:2:extend":"e8b14f93046254fb","g16-placement-4:3:null":"54d34f59bf805341","g16-placement-4:3:support":"1db0a2193593a77b","g16-placement-4:3:extend":"077d6714c6895ea1","g16-placement-4:4:null":"dbf0f4313c4946b2","g16-placement-4:4:support":"a03050c0fcedb1ae","g16-placement-4:4:extend":"15d24fc6e13c6ed9","g16-placement-4:5:null":"2496f473bdd2b0a5","g16-placement-4:5:support":"92958bea2f314f4a","g16-placement-4:5:extend":"33dd220e1a792935","g16-placement-4:6:null":"93044e9cfb8b8d02","g16-placement-4:6:support":"6294864b8f7daf7a","g16-placement-4:6:extend":"0f8458d2a3d93db7"},"checks":{"1:words":"d026a255774bf02c","raw:1:words":"61ce5eecb8b21efb","1:evidence":"2e287e3a5a09d4f8","raw:1:evidence":"b65537b6830e3a49","1:connect":"bb006906b34730d1","raw:1:connect":"422e3331646a664a","1:interpret":"84ddd70a7149000d","raw:1:interpret":"248fa80f291c9798","1:evaluate":"a8bd938fb0019a01","raw:1:evaluate":"cce02f39c8929b07","1:integrate":"770fb493d0c63b75","raw:1:integrate":"e992af17057c567d","2:words":"a37f895a18fd2f39","raw:2:words":"e63396da60822ddd","2:evidence":"4feb2a6d6a083ef5","raw:2:evidence":"36a7d00278f5f75b","2:connect":"8d23b5f105126b4b","raw:2:connect":"51b40a263ab01517","2:interpret":"1198ef3199fbe8c7","raw:2:interpret":"9d5dd6ba2fea2fcd","2:evaluate":"cfbd7aaafcab9368","raw:2:evaluate":"5d04f89a0cb13ffe","2:integrate":"d16c3ccc85bb8e62","raw:2:integrate":"8595327d7120c9be","3:words":"8649d8714adc325b","raw:3:words":"e2041851fca4debd","3:evidence":"fa1979f1f93fc36d","raw:3:evidence":"e4df2c0779372a9d","3:connect":"420264192bf33a3e","raw:3:connect":"cf3bae8735436cf6","3:interpret":"6893f4e828b9b34d","raw:3:interpret":"2c0f5c8b16df9c0f","3:evaluate":"4b27cc0b62ab339c","raw:3:evaluate":"5a6cb49463735d0e","3:integrate":"6105fe90466155cf","raw:3:integrate":"0ef66c917614ce6e","4:words":"07e6a0f73b5577ed","raw:4:words":"0de337abd38d6cc4","4:evidence":"a82ba58b5b4e107c","raw:4:evidence":"1c2f9568f26d923c","4:connect":"28fbc2ff64b922f0","raw:4:connect":"301b1273f4fe2003","4:interpret":"734b709ce2330a8b","raw:4:interpret":"c1b4203a68489e4c","4:evaluate":"0658063a2ae0c8c0","raw:4:evaluate":"1f17756d6ecf8534","4:integrate":"08c374ef9c8b51b3","raw:4:integrate":"b7b05d91ecc44546","5:words":"a32f9c9164dea203","raw:5:words":"1107b3a8739a3792","5:evidence":"f9d1f25a62e2028f","raw:5:evidence":"e24e5b842e645f75","5:connect":"18d2d923e0e416d4","raw:5:connect":"0ce9c6f82ed0602e","5:interpret":"59573cb53de4ea57","raw:5:interpret":"242a0e260ee35506","5:evaluate":"2e420f9d28ce0813","raw:5:evaluate":"b4426ad992c655a3","5:integrate":"70058ea68579d946","raw:5:integrate":"c20997494ec61c79","6:words":"4a1f2dc077997ce9","raw:6:words":"efd354a96bed90ab","6:evidence":"90666c68042057ff","raw:6:evidence":"ada38fffa694983a","6:connect":"d720b1cc16351c74","raw:6:connect":"505c7793c2aaa517","6:interpret":"4cb0bb3b89745289","raw:6:interpret":"635c16d012a6b74c","6:evaluate":"4f633b6661113f29","raw:6:evaluate":"cd279e43a169f9bd","6:integrate":"9fdf58222351cef3","raw:6:integrate":"0de5109e3566effe"}};
test('옛 진단·성취 확인 판본은 개정 전과 글자까지 같다',()=>{
 const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,16);
 for(const [key,expected] of Object.entries(frozen.placement)){const [version,grade,branch]=key.split(':');assert.equal(digest(placementFormAtVersion(Number(grade),branch==='null'?null:branch,version)),expected,key);}
 for(const [key,expected] of Object.entries(frozen.checks)){const raw=key.startsWith('raw:'),[grade,course]=key.replace('raw:','').split(':');assert.equal(digest(courseBundle(Number(grade),course,lessons,{reviewed:!raw,version:'g16-course-3'}).checks),expected,key);}
 assert.throws(()=>placementFormAtVersion(1,null,'g16-placement-9'),/지원하지 않는/);assert.throws(()=>courseBundle(1,'words',lessons,{version:'g16-course-9'}),/지원하지 않는/);
});

test('개정 원고: 선지 수, 문단 글, 교과 개념, 수업 목표, 정답 위치와 오답 규칙',()=>{
 const standards=JSON.parse(readFileSync(new URL('../../data/curriculum_2022/achievement_standards.json',import.meta.url)));
 for(let grade=1;grade<=6;grade++){
  assert.deepEqual(auditAuthoredGrade(authoredGrades[grade],grade,{standards,courseGoals:courseGoalsFor(grade,lessons,courseLessonIds)}).issues,[],`초${grade}`);
  assert.equal(placementForm(grade).version,'g16-placement-6');
  for(const branch of ['support','extend'])for(const q of placementForm(grade,branch).questions)assert.ok(!q.options.length||q.options.length===authoredChoiceCount[grade]);
  for(const course of courseOrder){const bundle=courseBundle(grade,course,lessons);assert.equal(bundle.policyVersion,'g16-course-5');
   assert.ok(bundle.checks.filter(c=>c.paragraphs.length>=2&&charCount(c.paragraphs)>=checkPassageRange[grade][0]).length>=minLongChecksPerCourse);
   for(const c of bundle.checks)assert.equal(c.options[c.answer],authoredGrades[grade].checks[course].find(r=>r.title===c.title).options[c.answer]);}
 }
});

test('원고 검사는 4지 선지, 순환하는 정답 번호, 단정어 오답, 짧은 글, 교육과정 배제 요소, 서술형 정답 노출을 막는다',()=>{
 const standards=JSON.parse(readFileSync(new URL('../../data/curriculum_2022/achievement_standards.json',import.meta.url)));
 const audit=change=>{const data=structuredClone(authoredGrades[5]);change(data);return auditAuthoredGrade(data,5,{standards}).issues.join('\n');};
 assert.match(audit(d=>d.checks.words[0].options.pop()),/선지는 5개/);
 assert.match(audit(d=>d.checks.words.forEach((c,i)=>{c.answer=i%5;})),/순환/);
 assert.match(audit(d=>{const c=d.checks.words[0],i=(c.answer+1)%5;c.options[i]='반드시 '+c.options[i];}),/단정어/);
 assert.match(audit(d=>{const c=d.checks.words[0],i=(c.answer+1)%5;c.options[i]='늘 같은 결과만 나온다';}),/단정어/);
 assert.doesNotMatch(audit(d=>{const c=d.checks.words[0],i=(c.answer+1)%5;c.options[i]='이용하는 학생이 늘 것 같다';}),/단정어/);
 assert.match(audit(d=>d.checks.words.slice(0,4).forEach(c=>{c.paragraphs=['짧은 글이다.'];c.evidence=[0];})),/문단 글/);
 assert.match(audit(d=>{const c=d.checks.words[0];c.standard='6과11-01';c.paragraphs[0]+=' 동물 세포도 함께 관찰했다.';}),/배제 내용 '동물 세포'/);
 assert.match(audit(d=>{const p=d.diagnostic.support[0];const ans=p.questions[0].options[p.questions[0].answer].trim().replace(/[.?!]$/,'');d.diagnostic.explain.support[0].prompt=`글에서 "${ans}"가 맞는 까닭을 쓰세요.`;if(Array.from(ans).length<12){p.questions[0].options[p.questions[0].answer]='아주 길고 구체적인 선택형 정답 문장';d.diagnostic.explain.support[0].prompt='글에서 "아주 길고 구체적인 선택형 정답 문장"이 맞는 까닭을 쓰세요.';}}),/직전 선택형 정답/);
});
