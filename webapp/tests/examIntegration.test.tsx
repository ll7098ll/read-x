import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { readExamRoute, examPath, learningHomePath, learningPath, isLearningRoute, homePath, isHomeRoute } from '../src/services/examNavigation';
import { BrandHeader } from '../src/components/layout/BrandHeader';
import { AccountForm } from '../src/components/exam/AccountForms';
import { PolicyNotice } from '../src/components/admin/PrivacyPanel';
import { ExamEntryCard } from '../src/components/exam/ExamEntryCard';
import { EvidenceReference, Passage } from '../src/components/exam/ExamPassageView';
import type { ExamPassage, ExamRole, ExamUser } from '../src/types/exam';

test('운영 전 설정 로그인은 운영자 안내와 로그인 필드만 표시한다', () => {
  const markup=renderToStaticMarkup(<AccountForm commissioning setup={false} busy={false} onSubmit={()=>{}}/>);
  assert.match(markup,/첫 운영자 로그인/);
  assert.match(markup,/autocomplete="username"/i);
  assert.match(markup,/autocomplete="current-password"/i);
  assert.doesNotMatch(markup,/비밀번호를 잊었어요|개인정보 안내문 확인|선생님에게 받은 계정/);
});

test('게시한 공개 문서는 처리방침, 중요 이용조건, 내려받기와 문서 버전을 각각 표시한다',()=>{
  const old={version:'검증 1',optional:[]};
  const current={...old,version:'검증 2',publishedAt:Date.UTC(2026,10,19),documents:{
    privacyPolicy:'처리방침 본문 <script>샘플</script>',importantTerms:'중요 조건 예시',terms:'이용조건 본문'
  }};
  const markup=renderToStaticMarkup(<PolicyNotice policy={current}/>);
  assert.match(markup,/검증 2/);
  assert.match(markup,/게시 시각/);
  assert.match(markup,/<strong>중요 조건 예시<\/strong>/);
  assert.match(markup,/이용조건 사본 내려받기/);
  assert.match(markup,/&lt;script&gt;샘플&lt;\/script&gt;/);
  assert.doesNotMatch(renderToStaticMarkup(<PolicyNotice policy={old}/>),/이용조건 사본/);
});

test('기존 모의고사 주소와 세 역할 경로가 동일 기능을 열고 일반 학습 경로는 유지한다', () => {
  assert.deepEqual(readExamRoute('#/exams'), { active: true, role: null });
  for (const role of ['student', 'teacher', 'parent'] as ExamRole[]) {
    assert.deepEqual(readExamRoute(examPath(role)), { active: true, role });
    assert.equal(readExamRoute(learningHomePath(role)).active, false);
  }
  for (const hash of ['#/student/assessment', '#/student/studio/G5-01', '#/teacher', '#/parent', '#/exams-fake', '#/director/exams']) assert.equal(readExamRoute(hash).active, false);
});

test('그림 문항은 시험실과 문항 근거에 같은 그림과 대체 설명을 표시한다', () => {
  const passage: ExamPassage = {
    id:'map', title:'안내도', domain:'언어·매체', paragraphs:[{id:'p1',text:'안내 그림을 살펴보세요.'}],
    questions:[{id:'q1',number:1,prompt:'어디에 있나요?',options:['왼쪽','오른쪽']}],
    illustration:{id:'fig1',caption:'길 안내',description:'왼쪽에 정류장이 있어요.',png:'dGVzdA=='}
  };
  const reading = renderToStaticMarkup(<Passage passage={passage}/>);
  const evidence = renderToStaticMarkup(<EvidenceReference passage={passage} id="fig1"/>);
  for (const markup of [reading,evidence]) {
    assert.match(markup,/src="data:image\/png;base64,dGVzdA=="/);
    assert.match(markup,/alt="왼쪽에 정류장이 있어요\."/);
    assert.match(markup,/<figcaption>길 안내<\/figcaption>/);
    assert.match(markup,/<summary>그림을 글로 보기<\/summary>/);
  }
  assert.match(evidence,/class="ex-illustration ex-evidence"/);
  assert.doesNotMatch(reading,/class="ex-illustration ex-evidence"/);
});

test('여러 자료를 읽는 문항은 응시와 문항 근거에 같은 자료 제목을 표시한다', () => {
  const passage: ExamPassage = {
    id:'records',title:'두 기록',domain:'독서',
    paragraphs:[{id:'a',label:'자료 가 · 관찰 일지',text:'한 자리에 빛이 들었어요.'},
      {id:'b',label:'자료 나 · 관리 일지',text:'가림막을 열었어요.'}],
    questions:[{id:'q1',number:1,prompt:'어떤 일이 있었나요?',options:['열었어요','닫았어요']}]
  };
  const reading=renderToStaticMarkup(<Passage passage={passage}/>);
  const evidence=renderToStaticMarkup(<EvidenceReference passage={passage} id="b"/>);
  assert.match(reading,/자료 가 · 관찰 일지/);
  assert.match(reading,/자료 나 · 관리 일지/);
  assert.match(evidence,/자료 나 · 관리 일지/);
  assert.doesNotMatch(evidence,/자료 가 · 관찰 일지/);
});

test('표 문항의 근거에도 같은 열·행 제목과 값을 표로 표시한다', () => {
  const passage: ExamPassage={
    id:'booking',title:'신청 안내',domain:'언어·매체',paragraphs:[{id:'p1',text:'현황을 확인해요.'}],
    questions:[{id:'q1',number:1,prompt:'누가 신청할 수 있나요?',options:['가 모둠','나 모둠']}],
    table:{id:'counts',caption:'모둠별 자리 현황',columns:['모둠','빈자리'],rows:[['가 모둠','2명'],['나 모둠','0명']]}
  };
  for (const markup of [renderToStaticMarkup(<Passage passage={passage}/>),
    renderToStaticMarkup(<EvidenceReference passage={passage} id="counts"/>)]) {
    assert.match(markup,/<caption>모둠별 자리 현황<\/caption>/);
    assert.match(markup,/<th scope="col">빈자리<\/th>/);
    assert.match(markup,/<th scope="row">가 모둠<\/th><td>2명<\/td>/);
  }
});

test('경로의 요청 역할보다 로그인한 역할을 사용하고 실제 역할의 배움터로 돌아간다', () => {
  const user: ExamUser = { id: 'teacher-a', name: '담당 교사', username: 'teacher_a', role: 'teacher', tenantId: 'class-a', className: '초5', childIds: [] };
  const html = renderToStaticMarkup(<BrandHeader exam={{ user, role: 'student', reading: false, busy: false, onLogout() {}, onOverview() {} }}/>);
  assert.ok(html.includes('선생님 수업실'));
  assert.ok(html.includes('href="#/teacher/classes"'));
  assert.ok(!html.includes('href="#/student/portal"'));
  assert.ok(html.includes('aria-label="Read X 리드엑스"'));
  assert.ok(html.includes('로그아웃'));
});

test('로그인 전 역할별 진입 카드에 가상 성적이나 학생 수를 표시하지 않는다', () => {
  for (const role of ['student', 'teacher', 'parent'] as ExamRole[]) {
    const html = renderToStaticMarkup(<ExamEntryCard role={role}/>);
    assert.ok(html.includes(`href="${examPath(role)}"`));
    assert.ok(!html.includes('<dd>'), 'API 결과 전에는 수치 없음');
    assert.ok(!html.includes('24문항'));
    assert.ok(!html.includes('45분'));
  }
});


test('운영 로그인과 초기 설정은 계정 폼을 표시하고 체험 자동 로그인 문구를 쓰지 않는다', () => {
  for (const setup of [false, true]) {
    const html = renderToStaticMarkup(<AccountForm setup={setup} busy={false} onSubmit={() => {}}/>);
    assert.ok(html.includes('name="username"'));
    assert.ok(html.includes('type="password"'));
    assert.equal(html.includes('name="className"'), setup);
    assert.ok(!html.includes('계정 없이'));
  }
  const html = renderToStaticMarkup(<ExamEntryCard role="student"/>);
  assert.ok(html.includes('계정별 서버 저장'));
  assert.ok(!html.includes('계정 없이 바로 체험'));
});


test('실제 읽기 수업 경로는 공통 계정 화면으로 연결하고 체험 홈과 구분한다', () => {
  for (const role of ['student','teacher','parent'] as ExamRole[]) {
    assert.deepEqual(readExamRoute(learningPath(role)), { active:true, role });
    assert.equal(isLearningRoute(learningPath(role)),true);
    assert.equal(isLearningRoute(examPath(role)),false);
  }
  assert.equal(readExamRoute('#/teacher/classes-fake').active,false);
});


test('공통 운영 홈과 개별 수업·평가 주소는 계정 화면으로 연결한다',()=>{
  for(const role of ['student','teacher','parent'] as ExamRole[]){
    assert.deepEqual(readExamRoute(homePath(role)),{active:true,role});
    assert.equal(isHomeRoute(homePath(role)),true);
    assert.equal(readExamRoute(learningPath(role)+'/record-id').active,true);
    assert.equal(readExamRoute(examPath(role)+'/record-id').active,true);
  }
  assert.equal(readExamRoute('#/teacher/home-fake').active,false);
});
