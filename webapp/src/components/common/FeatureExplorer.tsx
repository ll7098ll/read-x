import React, {useEffect,useState} from 'react';
import {Search,BookOpen,GraduationCap,HeartHandshake,Building2,Layers,Printer} from 'lucide-react';
import {ReadXBrand} from '../brand/ReadXBrand';
import {masterData} from '../../data/lessonCatalog';
import '../../feature-explorer.css';

type Audience='all'|'student'|'teacher'|'parent'|'director'|'content';
type Tool={title:string;description:string;href:string};
const common=masterData.common_slots_36[0];
const lesson=masterData.expository_slots_96[0];
const groups:{id:Exclude<Audience,'all'>;title:string;icon:typeof BookOpen;tools:Tool[]}[]=[
  {id:'student',title:'학생의 배움',icon:BookOpen,tools:[
    {title:'학년별 읽기 수업',description:'초1~6 글을 고르고 시범·함께 읽기·혼자 읽기를 시작해요.',href:'#/student/portal'},
    {title:'읽는 방법 연습',description:'본문의 근거와 내 판단을 연결하는 단계별 읽기예요.',href:'#/student/progressive'},
    {title:'생각 과정 수업',description:'근거 표시·사고구술·도해·쓰기를 한 흐름으로 연습해요.',href:'#/student/journey'},
    {title:'교과 글 찾기',description:'학년·교과·세부목표에 맞는 지문과 수준별 글을 찾아요.',href:'#/student/portal?view=curriculum'},
    {title:'공통 기초 활동',description:'읽기와 표현에 필요한 기초 활동을 연습해요.',href:`#/student/common/${encodeURIComponent(common.code)}`},
    {title:'맞춤 보충 연습',description:'읽기에서 어려웠던 부분을 도움을 받으며 다시 살펴요.',href:`#/student/clinic/${encodeURIComponent(lesson.slot_id)}`},
    {title:'시작 진단 체험',description:'가상 진단으로 지금 연습할 읽기 목표를 살펴봐요.',href:'#/student/portal?activity=diagnostic'},
    {title:'문해력 모의고사',description:'답안 저장·제출·성적·문항별 근거와 해설을 확인해요.',href:'#/student/exams'},
    {title:'초5·6 미니 모의고사',description:'짧은 평가와 보충학습, 새로운 글의 확인을 이어가요.',href:'#/student/assessment?view=exams'},
    {title:'목표와 새 글 확인',description:'읽기 목표별 증거와 다음에 확인할 새 글을 살펴요.',href:'#/student/assessment?view=goals'},
    {title:'나의 성적과 학습이력',description:'평가 결과와 날짜별 활동을 돌아보고 내보낼 수 있어요.',href:'#/student/assessment?view=history'},
    {title:'생각 기록과 피드백',description:'내가 남긴 근거·설명·생각의 변화를 모아 봐요.',href:'#/student/portal?view=records'},
    {title:'내 단어장',description:'읽으며 모은 낱말을 다시 살펴봐요.',href:'#/student/portal?view=vocab'},
    {title:'어휘 대결',description:'낱말을 익히는 게임 활동을 열어요.',href:'#/student/portal?view=vocab&activity=duel'},
    {title:'은하 탐험',description:'학습 목표를 탐험 지도로 살펴봐요.',href:'#/student/portal?activity=galaxy'},
  ]},
  {id:'teacher',title:'선생님의 수업실',icon:GraduationCap,tools:[
    {title:'수업 준비와 기기 내 배정',description:'지문과 활동을 검토하고 같은 브라우저의 체험 과제에 연결해요.',href:'#/teacher?view=library'},
    {title:'학생 응답 검토',description:'이 기기에 남긴 답과 근거를 읽고 검토 메모를 남겨요.',href:'#/teacher?view=review'},
    {title:'학습 리포트',description:'생각 과정 기록과 가상 학급의 리포트를 확인해요.',href:'#/teacher?view=reports'},
    {title:'우리 반 관리 체험',description:'가상 학급의 명단과 수업 흐름을 살펴봐요.',href:'#/teacher?view=class'},
    {title:'모의고사 운영 체험',description:'시험지 검토·기기 내 배정·문항 분석·보충학습을 열어요.',href:'#/teacher/exams'},
    {title:'교과 자료실',description:'교과 글과 읽기 수준 검토 자료를 찾아요.',href:'#/teacher?view=curriculum'},
  ]},
  {id:'parent',title:'가정에서 함께',icon:HeartHandshake,tools:[
    {title:'배움 요약',description:'이 기기의 학습 기록과 가상 리포트를 살펴봐요.',href:'#/parent?view=summary'},
    {title:'아이의 생각 기록',description:'근거와 설명을 보며 배움의 과정을 이해해요.',href:'#/parent?view=notes'},
    {title:'함께 나눌 질문',description:'읽은 글에서 대화를 시작할 질문을 찾아요.',href:'#/parent?view=conversation'},
    {title:'모의고사 리포트',description:'이 브라우저에서 공개한 체험 결과를 확인해요.',href:'#/parent/exams'},
  ]},
  {id:'director',title:'학원 운영 체험',icon:Building2,tools:[
    {title:'학원 현황',description:'가상 학원의 수업과 검토·리포트 현황을 살펴봐요.',href:'#/director?view=overview'},
    {title:'반·학생 현황',description:'가상 반과 학생을 선택해 배움의 흐름을 비교해요.',href:'#/director?view=classes'},
    {title:'학습·리포트 관리',description:'가상 학급의 검토와 결과 공개 과정을 살펴봐요.',href:'#/director?view=reports'},
    {title:'학습 분석',description:'가상 학원의 목표별 학습 현황을 확인해요.',href:'#/director?view=analytics'},
    {title:'상담 일정과 메모',description:'가상 상담 일정을 보고 이 기기에 메모를 보관해요.',href:'#/director?view=consult'},
  ]},
  {id:'content',title:'콘텐츠와 디자인',icon:Layers,tools:[
    {title:'문항·지문 편집',description:'사고 시범 제작과 목표별 지문 검토·수정을 열어요.',href:'#/admin'},
    {title:'좌석·요금 계산 체험',description:'학원 운영 조건에 따른 요금 예시를 계산해요.',href:'#/admin?view=seat_billing'},
    {title:'브랜드 · UI/UX 킷',description:'Read X의 시각 기준과 구성 요소를 살펴봐요.',href:'#/brand'},
  ]},
];
type Workbook={id:string;title:string;scope:string;sets:number;files:{title:string;href:string;audience:string}[]};
type Workbooks={batches:Workbook[];files:number};
export function FeatureExplorer(){
  const [audience,setAudience]=useState<Audience>('all'),[query,setQuery]=useState('');
  const [workbooks,setWorkbooks]=useState<Workbooks|null>(null),[error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();fetch(`${import.meta.env.BASE_URL}workbooks/index.json`,{signal:controller.signal}).then(r=>{if(!r.ok)throw Error('수업 자료 목록을 불러오지 못했습니다.');return r.json();}).then(setWorkbooks).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>controller.abort();},[]);
  const matches=(text:string)=>text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const selected=groups.filter(g=>audience==='all'||g.id===audience).map(g=>({...g,tools:g.tools.filter(t=>matches(t.title+' '+t.description))})).filter(g=>g.tools.length);
  const batches=(workbooks?.batches||[]).filter(b=>matches(b.title+' '+b.scope+' '+b.files.map(f=>f.title).join(' ')));
  return <div className="feature-page">
    <header className="feature-header"><a href="#/landing" aria-label="Read X 홈"><ReadXBrand compact/></a><nav aria-label="전체 기능 메뉴"><a href="#/student/portal">나의 배움터</a><a href="#workbook-library" onClick={e=>{e.preventDefault();document.getElementById('workbook-library')?.scrollIntoView({behavior:'smooth'});}}>수업 자료</a><a href="#/landing">홈</a></nav></header>
    <main id="main-content" tabIndex={-1} className="feature-main">
      <div className="feature-intro"><span className="feature-kicker">READ X · 열린 배움터</span><h1>모든 배움을,<br/>한곳에서.</h1><p>읽기부터 평가, 수업 준비와 가정의 대화까지.<br/>로그인 없이 원하는 기능을 바로 열어 보세요.</p></div>
      <aside className="feature-note"><strong>기록은 지금 사용하는 브라우저에 보관돼요.</strong><p>다른 기기·사용자와 자동으로 공유되지 않습니다. 명단·상담·요금은 가상 체험이며 실제 학생의 이름이나 연락처는 입력하지 마세요.</p></aside>
      <div className="feature-toolbar"><label className="feature-search"><Search size={19}/><span className="sr-only">기능과 수업 자료 검색</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="무엇을 해 볼까요?"/></label><nav aria-label="사용자별 기능">{[['all','전체'],['student','학생'],['teacher','선생님'],['parent','학부모'],['director','원장'],['content','콘텐츠']].map(([id,label])=><button key={id} aria-pressed={audience===id} onClick={()=>setAudience(id as Audience)}>{label}</button>)}</nav></div>
      {selected.map(group=><section className="feature-section" key={group.id}><h2><group.icon size={23}/>{group.title}<span>{group.tools.length}</span></h2><div className="feature-grid">{group.tools.map(tool=><a className="feature-card" key={tool.title} href={tool.href}><h3>{tool.title}</h3><p>{tool.description}</p><span>열기</span></a>)}</div></section>)}
      {!selected.length&&<p className="feature-empty">검색한 기능이 없어요. 다른 낱말로 찾아보세요.</p>}
      <section className="feature-section workbook-library" id="workbook-library"><div className="feature-section-heading"><div><span className="feature-kicker">수업에 바로 펼치는 자료</span><h2><Printer size={23}/>문제집 · 해설집 · 듣기 자료</h2></div>{workbooks&&<p>{workbooks.batches.length}개 제작 묶음 · {workbooks.files}개 자료</p>}</div><p className="feature-library-note">학년과 단계로 골라 풀고, 답안을 기기에 저장하거나 인쇄할 수 있어요. 자료에 표시된 교사 검토 상태를 확인하세요. 듣기는 재생 버튼을 누르면 시작됩니다.</p>
        {error&&<p role="alert">{error} 페이지를 새로고침해 주세요.</p>}{!workbooks&&!error&&<p role="status">수업 자료를 불러오고 있어요.</p>}
        <div className="workbook-grid">{batches.map(batch=><article className="workbook-card" key={batch.id}><span className="feature-kicker">{batch.id==='pilot-v2'?'대표 자료':`확장 ${batch.id.split('-').pop()}`}</span><h3>{batch.title}</h3><p>{batch.sets}개 자료 · {batch.files.length}개 파일</p><ul>{batch.files.map(file=><li key={file.href}><a target="_blank" rel="noopener noreferrer" href={`${import.meta.env.BASE_URL}workbooks/${file.href}`}>{file.title}</a></li>)}</ul></article>)}</div>
      </section>
    </main><footer className="feature-footer"><ReadXBrand compact/><a href="#/landing">Read X 홈으로</a></footer>
  </div>;
}
