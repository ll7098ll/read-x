# 메인페이지 1단계 초안

계획: [MAIN_PAGE_INTRO_PLAN_2026-12-10.md](../../MAIN_PAGE_INTRO_PLAN_2026-12-10.md)

새 디자인 코드(`webapp/src/next`, `webapp/src/ui`)는 아직 워크트리 `redesign-ui-ux-baefe6`에만 있고 커밋되지 않았다.
그래서 1단계 코드는 여기 초안으로 두고, 새 디자인이 있는 곳에서 적용한다.

## 적용 방법 (새 디자인 작업본에서)

1. `webapp/src/next/PublicPages.tsx`에서 `function enter` ~ `export function Landing() {...}` 블록(지금 17–166행)을 지우고
   `export { Landing } from "./Landing";` 한 줄로 바꾼다. (`App.tsx`의 import는 그대로 둔다)
2. 이 폴더의 `Landing.draft.tsx` → `webapp/src/next/Landing.tsx`로 복사
3. 이 폴더의 `landing.draft.css` → `webapp/src/next/landing.css`로 복사
4. `webapp/src/ui/index.tsx`의 `PublicShell`에 `nav` 속성 추가 (아래 `PublicShell.patch.md`)
5. `npm run build`, `npm run preview:next`로 1280×800·1024×768·768×1024 확인

## 1단계에서 바뀌는 것

- 첫 화면: 어른 말투로 설명을 바꾸고, `직접 체험해 보기` / `어떻게 배우나요?` 버튼을 둔다. 특징 3줄을 넣고, 오른쪽 체험에는 `아이가 보는 화면` 꼬리표를 단다.
- 역할 입구를 첫 화면에서 빼서 "함께하는 사람들" 구역으로 옮기고, 원장(학원) 입구를 더해 4칸으로 만든다.
- 숫자 띠: 1–6학년 / 144편(수준별 432) / 4주 8회 / 진단 172·성취 확인 288. 집필은 됐지만 아직 승인 0인 국어 V2(1,478문항)는 넣지 않는다.
- 머리줄에 구역 바로가기(소개·배우는 방법·함께하는 사람·수업 자료)를 두고, 지금 보고 있는 구역을 표시한다. 주소의 `#/` 경로를 건드리지 않도록 링크 대신 버튼으로 스크롤한다.
- 실서버에서 로그인한 학생·선생님·학부모가 `#/`에 오면 각자 홈(`#/{role}/home`)으로 보낸다(`/session` 조회).
