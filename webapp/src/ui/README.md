# Read X 화면 만드는 규칙

Read X의 모든 화면은 이 폴더(`src/ui`)의 값과 부품만으로 만든다. 옛 스타일(`rx-*`, `ex-*`, `editorial-*`, `lj-*`, Tailwind 클래스)은 쓰지 않는다.

- 값: `tokens.css` (색, 글자 크기, 간격, 모서리, 움직임)
- 바탕 규칙: `base.css`
- 부품: `index.tsx` + `components.css`
- 앱 틀: `index.tsx`의 `AppShell`, `FocusShell`, `PublicShell` + `shell.css`
- 그림: `art.tsx` (표지 오브제, 상황 그림)
- 본보기 화면: `src/next/TeacherPages.tsx` + `teacher.css`, `src/next/StudentPages.tsx` + `student.css`, `src/components/student/ProgressiveReadingStudio.tsx`(`ProgressiveLessonView`, 읽기 수업 하나뿐인 화면) + `src/next/reading.css`

## 1. 바꾸지 않는 것

화면을 새로 그릴 때 아래는 그대로 둔다.

- 채점, 저장, 단계 이동, 계정과 권한, 서버 요청(`examApi`의 경로와 보내는 값), 타이머, 임시 저장, 보안 관련 동작
- 상태(`useState`, `useEffect`, store 호출)의 뜻과 순서. 화면을 그리는 JSX와 클래스 이름만 바꾼다
- 지문, 문항, 해설, 법적 안내문의 문구
- 테스트가 확인하는 문구. 문구를 꼭 바꿔야 하면 테스트의 문구만 같이 고친다. 계산이나 저장을 확인하는 테스트는 고치지 않는다

## 2. 디자인 규칙

| 영역 | 규칙 |
|---|---|
| 바탕 | `--bg`(차가운 흰 회색) 위에 흰 카드(`--surface`). 카드 안의 한 단 낮은 면은 `--surface-sunk` |
| 파랑 | 누를 수 있는 것에만. 한 화면에서 채운 파랑 버튼(`variant="primary"`)은 하나. 나머지는 `secondary`, `soft`, `ghost` |
| 라임 | 오늘 할 일과 성취의 순간에만(`--today`). 장식으로 쓰지 않는다 |
| 교과 색 | 표지 타일과 작은 칩에만(`Chip tone="science"` 등). 글자색으로 쓰지 않는다. 교과는 6종: 통합교과 `integrated`(1·2학년 바른·슬기로운·즐거운 생활), 국어 `lang`, 수학 `math`, 사회 `social`(도덕 포함), 과학 `science`, 실과·예술 `art`(음악·미술·체육 포함). 토큰은 `--sub-{교과}`와 글자용 `--on-sub-{교과}` |
| 교과 정하기 | 수업의 교과 표기('통합(봄/가을 1-1)', '음악 / 국어 (…)')를 `art.tsx`의 `subjectOf` 대응표로 바꾼다. 섞인 표기는 맨 앞 교과를 쓴다. 표기가 없는 글만 `coverFor`가 글 속 교과 낱말로 짐작한다. 새 교과 표기가 생기면 대응표에 먼저 넣는다 |
| 상태 색 | 잘됨 `--ok`, 주의 `--warn`, 문제 `--danger`와 각각의 `-soft`. 브랜드 색과 섞지 않는다 |
| 색 값 | 화면 스타일에 색 값(`#...`, `rgb`)을 직접 쓰지 않는다. `tokens.css`의 역할 이름만 쓴다 |
| 글자 | 크기는 `--fs-13/15/17/20/24/32/40` 일곱 단계만. 제목은 800, 강조 700, 본문 400~500 |
| 모서리 | 조작 요소 `--r-control`, 카드 `--r-card`, 큰 면 `--r-panel`, 알약 `--r-pill` |
| 간격 | `--s-1`~`--s-12`만 쓴다 |
| 깊이 | 카드는 그림자 없이 흰 면으로 구분한다. 떠 있는 것(대화창, 서랍, 알림)만 `--shadow-float` |
| 누르는 크기 | 모든 조작 48px 이상(`--tap`). 학생의 주요 버튼은 `size="lg"` |
| 마우스 올림 | `@media (hover: hover) and (pointer: fine)` 안에서만. 올려야만 보이는 정보는 만들지 않는다 |
| 움직임 | `--dur-1`, `--dur-2`, `--ease`. 꼭 필요한 곳에만 |
| 하지 않는 것 | 순위, 백분위, 연속 출석 압박, 그라데이션 배경, 이모지 장식, 한 화면에 주요 버튼 둘 |

어른 화면(교사, 학부모, 원장, 운영)은 `AppShell tone="adult"` 안에서 같은 부품을 쓴다. 글자가 한 단계 작아지고 메뉴가 짙은 잉크색이 된다. 학생 화면은 `tone="student"`와 학년군 `band`를 준다.

읽기 수업과 시험 응시 화면은 조용하게 만든다. 흰 면, 잉크 글자, 근거 노랑(`--evidence`), 파랑 버튼만 쓰고 표지 그림과 교과 색은 넣지 않는다.

## 3. 화면 너비

- 화면 스타일은 화면 폭이 아니라 내용 폭으로 바뀌게 한다. `.ui-page`와 `.ui-public__main`이 `container: page / inline-size`다. `@container page (min-width: 900px) { ... }`처럼 쓴다.
- 확인할 크기: 1280×800, 1024×768, 768×1024. 어디서도 가로 스크롤이 생기면 안 된다.
- 1024px 미만에서는 메뉴가 아래 탭으로 바뀐다. 화면 아래에 붙는 요소는 탭 높이(`--tabs-h`)만큼 띄운다.
- 넓은 표는 `TableWrap` 안에 넣는다. 표만 옆으로 밀린다.

## 4. 부품

모두 `import { ... } from "../ui"`(경로는 파일 위치에 맞게)로 가져온다.

| 부품 | 쓰임 |
|---|---|
| `PageHeader` | 화면 제목 한 번. `title`, `sub`, `aside`(오른쪽 버튼이나 표시) |
| `Card` | 흰 카드. `title`, `aside` |
| `Button` | `variant` primary·secondary·soft·ghost·danger, `size` sm·md·lg, `block` |
| `IconButton` | 아이콘만 있는 버튼. `label` 필수 |
| `Chip` | 작은 표시. `tone` action·ink·ok·warn·danger·교과·sample |
| `SampleMark` | 실제 기록이 아닌 예시 자료에 붙이는 "예시" 표시 |
| `Notice` | 화면 안 안내 띠. `tone` info·ok·warn·danger·sample, `title`, `action` |
| `Tabs` | 화면 안 묶음 전환(메뉴 아래 한 단). 탭 안에 탭을 또 넣지 않는다 |
| `Segmented` | 둘에서 넷 사이의 보기 전환 |
| `FilterChips` | 목록 거르기 |
| `SearchField` | 검색 칸 |
| `Field` + `TextInput`·`Select`·`TextArea` | 이름표가 붙은 입력 칸. 묶음은 `<form className="ui-form">`, 가로 줄은 `<div className="ui-form__row">`, 버튼 줄은 `<div className="ui-form__actions">` |
| `Checkbox` | 확인 칸 |
| `Stat` | 숫자 하나를 크게. 여러 개는 `<div className="ui-stats">`로 묶는다 |
| `Meter` | 진행 막대 |
| `Stages` | 단계 표시(시범 보기 → 같이 해보기 → 스스로) |
| `Sparkline` | 최근 흐름 선 |
| `Avatar` | 이름 첫 글자 동그라미 |
| `<table className="ui-table">` + `TableWrap` | 표 |
| `KeyValues` | 이름과 값 목록 |
| `Disclosure` | 눌러서 펼치는 묶음 |
| `Drawer` | 옆에서 나오는 상세판(좁은 화면에서는 아래에서 올라온다) |
| `Dialog` | 가운데 대화창. 확인이 필요한 일에만 |
| `useToast` | 잠깐 뜨는 알림 |
| `EmptyState` | 내용이 없을 때. `art`에 `SceneShelf` 같은 그림 |
| `Busy` | 불러오는 중 |
| `Brand` | 로고 |
| `AppShell` | 메뉴가 있는 화면의 틀 |
| `FocusShell` | 읽기 수업·시험처럼 메뉴 없이 집중하는 화면의 틀 |
| `PublicShell` | 첫 화면·로그인·안내문 같은 공개 화면의 틀. `nav`: 머리줄 가운데 둘 구역 바로가기(선택) |
| `ScreenPreview` | 실제 화면 부품을 가상 자료로 그려 작게 줄인 미리보기(소개 화면용). `description`, `width`·`height`(안쪽을 그릴 크기), `defer` |
| `useImmersive(on)` | `AppShell` 안에서 잠시 메뉴를 숨긴다(응시 중 등) |
| `Cover`, `ObjectArt`, `SceneShelf`, `SceneDone` (`art.tsx`) | 글 표지와 상황 그림 |

### 리포트 그림 부품 (`charts.tsx`)

리포트의 숫자 그림은 `import { ... } from "../ui/charts"`로 가져온다. 숫자는 `shared/report-metrics.mjs`로 만든다(분자/분모와 함께, 분모 5 미만은 % 없이). 차트 라이브러리는 들이지 않는다.

| 부품 | 쓰임 |
|---|---|
| `FractionBars` | 분수 막대. 기능 프로필, 영역별 수행. `previous`로 지난 기간을 가는 선으로 겹친다 |
| `CellMap` | 칸 지도(학생 또는 반 × 기능). 칸마다 개수와 상태 모양. 그림이 곧 표다 |
| `DotRow` | 점 줄. 확인 한 번이 점 하나(채움 = 성공, 빈 모양 = 다시 확인, 점선 = 검토 전, 네모 = 도움) |
| `CourseStairs` | 코스 계단(코스 6칸 × 단계 4칸). `counts`는 인원, `position`은 한 학생의 자리, `onlyNow`는 1·2학년용 |
| `WeekColumns` | 주차 기둥. 기록 없는 주는 비운다 |
| `FourWayBar` | 혼자/도움 뒤 × 정답/오답 |
| `OptionSpread` | 문항별 선지 분포, 정답 표시 |
| `RoundDots` | 모의고사 회차. 조건이 같은 응시만 선으로 잇는다(조건마다 줄을 따로) |
| `ChartFrame`, `StatusMark`, `StatusLegend`, `LegendItem` | 새 그림을 만들 때 쓰는 틀과 상태 모양 |

그림 규칙:
- 색은 값 하나에 파랑(`--action`), 나머지·오답에 회색(`--text-3`)을 쓴다. 상태는 `--ok`·`--warn`·`--danger`를 쓰고, 언제나 모양(● ▲ ◆ ○)과 말(확인됨·더 확인 필요·연습 필요·아직 안 봄)을 함께 둔다. 세 상태 색은 색약에서 서로 구별되지 않는다(검사 결과).
- 모든 그림에 '표로 보기'와 읽어 주기 요약이 있다. 값 풍선은 마우스와 키보드에서 같게 뜨고, 같은 값이 표에 모두 있다.
- 막대는 24px 이하, 데이터 끝만 4px 둥글게, 맞닿는 칸은 2px 틈, 선 2px. 숫자는 고른 곳에만 적는다(막대 끝, 마지막 기둥, 마지막 점).
- 인쇄에서는 값 풍선과 전환 단추를 빼고 그림 색을 그대로 찍는다.

`ScreenPreview` 규칙: 안에는 이미 있는 부품을 **가상 자료**로만 그린다(진짜 학생 기록, 저장소·서버 호출 금지, 스크린샷 그림 금지). 안쪽은 `inert`·`aria-hidden`이라 누를 수도 읽힐 수도 없으므로, 무엇을 보여 주는 화면인지 `description`에 짧게 쓴다. 안쪽은 `width`×`height`로 그린 뒤 틀 너비에 맞춰 transform으로 줄이고 틀 높이는 비율로 정하므로 바깥 레이아웃을 밀지 않는다. 첫 화면 밖에 두는 미리보기는 `defer`(기본)로 화면 가까이 왔을 때 그린다. 학생 화면을 보여 줄 때만 안쪽 글을 학생 말투로 쓴다.

부품에 없는 모양이 필요하면 그 화면의 스타일 파일에 새 클래스로 만든다. `src/ui`의 파일은 고치지 않는다. 여러 화면에서 같이 쓸 만한 것은 따로 알려서 부품으로 올린다.

## 5. 화면을 쓰는 방법

- 화면 하나의 뼈대: `PageHeader` → (필요하면 `Tabs`나 `FilterChips`) → `Card`들. 화면 제목(`h1`)은 한 번, 카드 제목은 `h2`.
- 한 화면에 한 가지 일. 옛 화면에서 `<details>`로 접어 한 화면에 쌓아 둔 묶음은 탭이나 별도 화면으로 나눈다.
- 화면 스타일은 영역마다 파일 하나에 두고 클래스 앞에 그 영역의 짧은 머리말을 붙인다(예: `tp-`, `sp-`, `rd-`). 다른 영역의 클래스를 가져다 쓰지 않는다.
- 문구는 쉬운 한국어로. 학생에게는 "~해요", 어른에게는 "~합니다" 대신 짧은 명사형이나 "~해요"를 쓴다. 영어 단어와 내부 용어(슬롯, DB, CAT, TEI 등)는 화면에 쓰지 않는다.
- 예시 자료(가상 학생, 가상 수납 등)에는 `SampleMark`를 붙이거나 `Notice tone="sample"`로 알린다.
- 오류는 `Notice tone="danger"`로, 무엇이 안 됐고 무엇을 하면 되는지 쓴다. `window.alert`는 쓰지 않는다. 되돌릴 수 없는 일의 확인은 기존에 `window.confirm`을 쓰던 곳이면 그대로 둬도 된다.
- 접근성: 버튼은 `button`, 이동은 `a href`. 아이콘만 있는 조작에는 이름을 준다. 상태가 바뀌면 `role="status"`, 오류는 `role="alert"`. 키보드로 끝까지 갈 수 있어야 한다.
- 인쇄: 인쇄하면 안 되는 조작에는 `className="no-print"`를 준다.
- 아이콘은 `lucide-react`만 쓴다. 크기는 18~24.
- 바깥 주소의 글꼴, 그림, 스크립트는 넣지 않는다(빌드가 막는다).
