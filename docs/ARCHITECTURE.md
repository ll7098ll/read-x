# 현재 시스템 구조

기준일: 2026-12-14. 저장소 코드의 현재 구조다.

```mermaid
flowchart TD
    Data[원고·교육과정 JSON] --> Prepare[prepare-content / compile-corpus]
    Library[교과 자료 HTML 빌드 입력] --> Prepare
    Prepare --> Client[React / TypeScript / Zustand]
    Prepare --> Public[public/curriculum]
    Client --> API[examApi / HTTP]
    API --> Server[Node.js HTTP 서비스]
    Server --> DB[(비공개 SQLite)]
    Server --> Journal[별도 삭제 원장·기준점]
    DB --> Backup[암호화 백업 / 접속기록 보관본]
    Client --> Demo[demo 모드: 가상 로컬 자료]
    Client --> Gate[firebase 모드: FirebaseAuthGate]
    Gate --> FBAuth[Firebase Authentication]
    Gate --> Firestore[(Firestore + firestore.rules)]
```

| 경로 | 역할 |
| --- | --- |
| `webapp/src/App.tsx` | 해시 경로·역할별 화면 진입 |
| `webapp/src/ui/` | 디자인 값(`tokens.css`), 공용 부품, 앱 틀(`AppShell`·`PublicShell`), 직접 그린 SVG 그림 |
| `webapp/src/next/` | 새 공개 화면(첫 화면·기능·부품 안내)과 역할별 화면, 영역별 CSS |
| `webapp/src/components/` | 학습 활동(TEI)·시험·운영 화면 |
| `webapp/src/components/auth/` | Firebase 모드의 로그인·프로필·내 학원·시험·요금제 화면 |
| `webapp/src/services/firebase.ts`, `academy.ts`, `assignments.ts`, `cloudSync.ts`, `src/store/useAuth.ts` | Firebase 초기화, 학원·반·초대, 시험 배정·응시, 학습 기록 동기화, 로그인 상태 |
| `webapp/src/store/`, `src/services/` | 상태·학습 로직·API·기기 초안 |
| `webapp/server/` | 계정·평가·수업·권리·접속기록·복구, 시험지 원고 검사(`exam-form-rules.mjs`)와 CLI |
| `webapp/shared/` | 서버/체험판 공유 도메인·평가 자료·초1~6 학년별 모의고사 12종(`exam-forms/`) |
| `webapp/scripts/` | 콘텐츠 준비(`compile-corpus.mjs`)·시험지 원고 검사(`check-exam-form.mjs`)·운영 준비 검증 |
| `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `webapp/tests/rules/` | Hosting·Firestore 설정, 보안 규칙과 규칙 테스트 |
| `data/`, `scripts/` | 원고·교육과정·생성/편집/검수 파이프라인 (`revisions/`, `additions/`, `check_passages/`) |
| `output/`, `outputs/` | 교재·리포트·브랜드 전달본·일부 빌드 입력 |

기본 개발은 Vite의 `vite-exam-plugin.mjs`가 API를 제공한다. 빌드 뒤 `server/start.mjs`는 `dist/`와 `/api/exam/`을 함께 제공한다. `VITE_EXAM_MODE=demo`는 가상 로컬 클라이언트를 사용한다.

## 실행 방식 세 가지

`src/services/appMode.ts`와 `examApi`가 빌드 때 정해진 방식을 알려 준다.

| 방식 | 빌드 | 계정·저장 |
| --- | --- | --- |
| 정적 체험판 | `VITE_EXAM_MODE=demo` | 없음. 가상 자료와 브라우저 저장 |
| 로컬 계정 서버(기본) | `npm run build` | Node.js HTTP + SQLite |
| Firebase 서비스 | `vite --mode firebase`(`npm run build:firebase`), 로컬은 `--mode firebase-emulator` | Firebase Authentication + Firestore |

Firebase 모드에서는 `main.tsx`가 `FirebaseAuthGate`로 앱을 감싼다. 로그인하지 않은 방문자는 공개 화면(`#/`, `#/features`, `#/brand`, `#/legal`)을 보고, 계정 화면 주소(`#/login`, 역할 화면, `#/academy`, `#/assignments`, `#/billing`)에서는 로그인 화면을 본다. 로그인한 계정은 프로필의 역할 화면으로만 들어가며, 다른 역할 주소는 자기 화면으로 돌려보낸다. 개인정보 처리방침·이용조건(`#/legal`, `next/CloudLegal.tsx`)은 계정 상태와 관계없이 열리며 본문은 `data/cloudLegal.ts`에 둔다. 새 화면 틀(`next/shell.tsx`)은 `next/cloudAccount.tsx`의 컨텍스트로 계정 이름·역할·저장 상태만 받으며 Firebase SDK를 직접 부르지 않는다.

Firestore는 `users`(하위 `progress`), `subscriptions`, `invites`, `academies`(하위 `members`, `classes`, `assignments`, `attempts`)를 쓴다. 규칙이 없는 경로는 모두 거부한다. 서버 코드(Cloud Functions)가 없으므로 채점과 결과 비공개는 브라우저 처리이며, 이 한계는 [배포 안내](DEPLOYMENT.md#알려진-한계)에 적었다.

계정·세션·학생 응답·키·원장은 Git에 포함하지 않는다. 운영 모드는 웹 첫 등록을 닫고 MFA·보호자 확인·준비 증거·분리 키·기준점을 요구한다. [배포](DEPLOYMENT.md)와 [복구](RECOVERY_OPERATIONS_2026-11-18.md)를 따른다.

기본 서버용 브라우저 번들에는 비공개 평가 엔진/정답 모듈이 들어가지 않도록 검사한다. 하지만 **이 GitHub 저장소에는 예제 정답과 서버 코드 자체가 공개**된다. 번들 경계와 평가 자료의 비밀성은 다르다.

`firebaseDbService.ts`와 Firestore 시드는 초기 설계·호환 내보내기 자산이며 Firebase 모드의 데이터 구조와 다르다. 기본 실행(로컬 계정 서버)은 Firebase를 쓰지 않는다. 과거 PWA·Kiwi WASM·결제/문자·마이크로서비스 계획은 현 구조와 구분한다.
