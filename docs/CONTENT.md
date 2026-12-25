# 데이터와 콘텐츠 안내

기준일: 2026-12-14. 수량의 단위와 승인 상태를 함께 확인한다.

| 자산 | 기준 경로 | 의미 |
| --- | --- | --- |
| 목표 위계 | `textbook_reference/`와 루트 마스터 JSON | 기존 교과서 516개 하위기능 목표 기반 |
| 초기 슬롯 | `data/item_bank/`, `webapp/src/data/commercialMasterData.json` | 설명문 96 + 공통 기초 36 = 132슬롯. 보관 자료(`archived`)이며 새 수업의 기준으로 쓰지 않는다 |
| 교육과정 | `data/curriculum_2022/` | 성취기준·교과 개념·배치 원장·개정 지문 |
| 개정 읽기 | `data/curriculum_2022/revisions/` | 144지문·432개 수준별 변형·720개 기본 연습 문항 |
| 추가 정규 수업 글 | `data/curriculum_2022/additions/` | 2026-12-14 새로 쓴 150편·450개 수준별 변형·750개 기본 문항. 목표마다 3편 이상이 되게 했다. 모두 초안(교사 검토 전), 학생 서재·자료실에는 보이고 코스에는 연결 전. `check_reading_lessons.py`가 함께 검사한다 |
| 확인용 새 글 | `data/curriculum_2022/check_passages/` | 1~6학년 정규 목표 96개 × 독립 확인 B·전이 확인 C = 192편. 모두 초안, 미게시 |
| 학년별 모의고사 | `webapp/shared/g5-01.mjs`, `webapp/shared/exam-forms/` | 초1~6 수능형 모의고사 1·2회 = 12종·224문항·새 글 확인 60개(2026-12-14). 교사 검토 전 시범 자료로 개발 서버, 체험판, Firebase 모드의 시험 배정에서 쓴다. 원고는 `kit.mjs`의 틀로 쓰고 `node scripts/check-exam-form.mjs shared/exam-forms/g1-01.mjs`처럼 검사한다 |
| 확장 원고 | `data/content_authoring/` | 제작분별 원고·편집 이력·README. 낱말·문장·짧은 글 중심의 **짧은 연습**이며 학년 수준 읽기 자료로 소개하지 않는다. 이 가운데 109세트를 `short_practice/selection.json`으로 골라 학생 서재의 "국어 짧은 연습"에 싣는다. 원고나 목록을 고치면 `python -X utf8 scripts/build_short_practice.py`를 다시 실행한다 |
| 표지·상황 그림 | `webapp/src/ui/art.tsx`, `art-extra.tsx` | 직접 그린 SVG. 검수용 `docs/design/art-gallery/index.html` |
| 교재 전달본 | `output/pilot-v2/`, `output/expansion-v2-*/` | 학생/교사 HTML·활동지·검증 결과. 공개 ZIP은 `scripts/build_workbook_release.py`로 직전 릴리스에 고친 원고를 옮겨 만든다 |
| 자료실 입력 | `outputs/01a138a0-43ff-7451-bf36-fcef9c677ac6/curriculum-library.html` | 앱 빌드가 읽는 HTML 입력 |

2026-11-18 공급 보고서 기준 국어 V2는 대표 제작분과 확장 01~10를 합해 **342자료·1,478문항·72기능**이다. 승인 자료 0, 학생 보정 자료 0이며 기존 batch03·계획·버전 이력은 이 합계에서 제외한다.

2026-12-10에 지문·문항 전체를 학년 수준과 원래 목표에 비추어 검수했다. 결과와 수정 순서는 [지문·문항 전체 검수와 보완·수정 계획](PASSAGE_ITEM_AUDIT_AND_REVISION_PLAN_2026-12-10.md)을 따르며, 수치는 `python -I -X utf8 scripts/audit_grade_fit.py`로 다시 센다. 이 검수는 AI 검수이며 교사 승인이 아니다.

같은 날 개정 읽기 144편을 이 계획에 따라 고쳤다. 원고의 원본은 `data/curriculum_2022/revisions/grade-{학년}.json`이다. 고친 뒤에는 `python -I -X utf8 scripts/check_reading_lessons.py`로 검사하고 `webapp`에서 `npm run prepare:content`로 앱 자료를 다시 만든다. 교사 검수와 학생 보정은 아직 하지 않았다.

확인용 새 글은 [폴더 안내](../data/curriculum_2022/check_passages/README.md)와 [검수 대기 목록](../data/curriculum_2022/check_passages/REVIEW_QUEUE.md)을 따르며 `python -I -X utf8 scripts/check_g12_check_passages.py`로 검사한다. `passage_corpus.json`은 바꾸지 않았다. 다음에 만들 글·그림·음성의 범위와 순서는 [글·에셋 추가 계획](CONTENT_AND_ASSET_EXPANSION_PLAN_2026-12-10.md)에 제안으로 적었다. 글과 문항을 더 쓰는 범위와 순서(정규 수업 목표당 3편, 확인용 새 글 탑재, 코스 예비 확인, 모의고사 3·4회)는 [글·문항 추가 계획](PASSAGE_ITEM_ADDITION_PLAN_2026-12-14.md)에 있다.

각 제작분 README와 `sets.json`이 원고 범위의 기준이다. 전체 공급 현황은 `output/content-bank-v2/readiness.json`과 [제작 계획](CONTENT_PRODUCTION_PLAN_2026-11-14.md)을 따른다. 원고 존재는 앱 연결·교사 승인·학생 보정 완료를 뜻하지 않는다.

## 국어 원고 은행 V2 3트랙 활용 전략

전체 79배치(`pilot_v2` + `expansion_v2_01~78`, 2,454세트·10,615문항) 전수 검수 결과, 학년 수준 교과 읽기 자산이 아닌 초단문·Q1 핵심 과제 중심 은행의 특성에 따라 6개 영역을 다음 3개 트랙으로 차등 운용한다.

| 트랙 | 대상 영역 | 공식 운용 방침 |
| --- | --- | --- |
| **Track A (핵심 확장)** | 문학(`literature`) · 어휘·문법(`language`) | **Q1 핵심 과제 중심 정제·선별 확장**. 기존 `shortPractice` 109세트(학년·트랙별 정예 세트)를 기준으로 삼아, 더미 확인 문항(Q2~Q6)을 덜어내고 성취기준·근거·자기점검 기준을 갖춘 단편·동시 및 5분 문장·어휘 미니 드릴을 선별 확장한다. |
| **Track B (교사·워크북 전용)** | 쓰기(`writing`) · 듣기·말하기(`oral`) | **웹 자습 배제, 교사 지도·교실 대면 워크북 전용**. 쓰기는 Q1 초고·고쳐쓰기 과제 중심으로 교사 피드백용 활동지화하고, 듣기·말하기는 개별 음원과 짝 응답 카드(`partnerCard`)가 완비된 초기 배치(`pilot_v2`, `expansion_v2_07`)를 우선 활용해 대면 수업 전용으로 분리 운용한다. |
| **Track C (동결·대체)** | 정보(`information`) · 매체(`media`) | **현 원고 동결(웹앱 탑재 제외)**. 정보 영역은 정규 2022 교과 읽기 294편(개정 144 + 추가 150)과 확인용 새 글 192편으로 완전 대체한다. 매체 영역은 시각 에셋·성취기준 공백이 커 현 원고를 동결하고, 향후 실제 시각 컴포넌트 결합형 스키마로 별도 신규 설계한다. |

## 편집 순서

1. [집필 규칙](CONTENT_AUTHORING_RULES.md)에 따라 목표·근거·해설·버전을 수정한다.
2. 수정 전 원고와 편집 기록을 보존한다. 생성 파일만 직접 수정하지 않는다.
3. 제작분 README의 명령으로 학생용·교사용 자료를 함께 갱신한다.
4. 구조·전달 검사와 원고/산출물 해시를 확인한다.
5. 교사 승인과 실제 학생 관찰은 자동 검사와 구분해 기록한다.

앱 읽기 자료는 `webapp`의 `npm run prepare:content`로 준비한다. 초기 132슬롯 재컴파일은 루트의 `python -X utf8 scripts/compile_and_validate_132_db.py`다. 최신 읽기·확장 원고 전체를 대신 생성하는 명령은 아니다.

연구 요약·출처는 `research/`에 보존한다. 외부 다운로드 PDF/HWP/ZIP 원본은 공개에서 제외한다. 기존 추출·인용·교과서 자산의 권리를 일괄 보장하지 않는다. [권리 안내](../RIGHTS.md)를 따른다.

가상 상황·수치·교사용 예시를 실제 기관·학생 실증 자료로 소개하지 않는다. 실제 학생 응답·이름·연락처·동의 증거를 저장소에 추가하지 않는다. 공개 평가 자료의 사전 노출 가능성을 고려한다.
