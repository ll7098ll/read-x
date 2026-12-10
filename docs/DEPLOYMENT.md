# 배포와 운영 설정

기준일: 2026-12-10. 소스 공개, 가상 정적 체험판, 로컬 계정 서버 운영, Firebase 서비스를 구분한다.

## 정적 체험판

[개발 환경](DEVELOPMENT.md)의 `VITE_EXAM_MODE=demo`로 빌드한 `webapp/dist/`만 정적 호스팅에 게시한다. DB·키·원장·백업은 넣지 않는다. GitHub Actions는 `main`의 정적 체험판을 [GitHub Pages](https://ll7098ll.github.io/read-x/)에 배포한다.

[ReadX 공개 체험판](https://readx-thinking-studio.gptpro2908176.chatgpt.site/)은 ChatGPT Sites에서 별도로 배포한다. 각 배포의 소스 버전과 게시 기록은 [사이트 반영 기록](SITE_RELEASE_2026-11-14.md)에 남긴다.

## 계정 서버

로컬은 `npm run build` 후 `npm run serve:exam`이다. 운영은 분리 환경에서 검토 증거를 준비한 뒤 `npm run start:production`을 실행한다. 현재 23개 통제가 미완료이므로 운영 시작 차단이 기대 동작이다.

| 환경 변수 | 용도 |
| --- | --- |
| `READX_EXAM_DB` | 개발/테스트와 분리된 비공개 SQLite 절대 경로 |
| `READX_EXAM_HOST`, `READX_EXAM_PORT` | 기본 `127.0.0.1:5186` |
| `READX_PUBLIC_ORIGIN` | 운영 HTTPS 원점 |
| `READX_COOKIE_SECURE` | 운영 Secure 쿠키 `1` |
| `READX_READINESS_MANIFEST` | 담당자·검토 증거·번들 해시 명세 |
| `READX_MFA_KEYS` | 독립 MFA 암호화 키 |
| `READX_AUDIT_KEYS` | 독립 접속기록 검증 키 |
| `READX_DATA_KEYS` | 독립 권리 요청/사본 암호화 키 |
| `READX_RECOVERY_KEYS` | 독립 삭제·복원 원장 검증 키 |
| `READX_BACKUP_KEYS` | 독립 백업/보관본 암호화 키 |
| `READX_RECOVERY_JOURNAL` | DB 밖 별도 삭제 원장 |
| `READX_RECOVERY_ANCHOR`, `READX_AUDIT_ANCHOR` | 분리 보관한 기준점 파일 |
| `READX_TRUSTED_PROXY_IPS` | 신뢰 프록시 IP. 형식은 `server/access-context.mjs` 확인 |

키 구성은 각각 `{activeId, keys}`이며 값은 32바이트 Base64다. 실제 키를 코드·GitHub·명령 인수·로그에 남기지 않는다. 서버는 `.env`를 자동으로 읽지 않으며 운영 시작 도구가 `READX_RUNTIME=production`을 설정한다.

첫 운영자는 `server/bootstrap-owner.mjs`의 비공개 stdin 절차를 사용한다. 이미 계정이 있는 DB에는 첫 운영자를 추가하지 않는다. [운영 전환 계획](PRODUCTION_IMPLEMENTATION_PLAN_2026-11-14.md)과 [복구 운영 절차](RECOVERY_OPERATIONS_2026-11-18.md)에 따라 MFA·관계 확인·키·보관·복구를 준비한다.

## Firebase 서비스 (read-x)

로그인과 DB를 Firebase로 쓰는 세 번째 모드다. 체험판·로컬 계정 서버와 별개이며 Spark(무료) 요금제 기준으로 Cloud Functions 없이 동작한다. 모든 명령은 `webapp/`에서 실행한다.

| 명령 | 대상 | 용도 |
| --- | --- | --- |
| `npm run emulators` | 로컬 | Auth(9099)·Firestore(8080) 에뮬레이터 |
| `npm run dev:firebase` | 로컬 | 에뮬레이터에 붙는 개발 서버. 실제 프로젝트에 쓰지 않는다 |
| `npm run test:rules` | 로컬 | 보안 규칙 테스트 |
| `npm run build:firebase` | — | 실제 프로젝트용 빌드와 번들 검증 |
| `npm run deploy:rules` | 실제 | Firestore 규칙·색인 배포 |
| `npm run deploy:hosting` | 실제 | 빌드 후 Hosting 배포 |

### 최초 1회 설정

1. `npx firebase login`으로 read-x 프로젝트 권한이 있는 계정에 로그인한다.
2. Firebase 콘솔 Authentication에서 이메일/비밀번호와 Google 로그인을 켠다.
3. 콘솔에서 Firestore 데이터베이스를 `asia-northeast3`(서울), 프로덕션 모드로 만든다. 위치는 나중에 바꿀 수 없다.
4. 별도 도메인을 쓰면 Authentication 설정의 승인된 도메인에 추가한다. `read-x.web.app`과 `read-x.firebaseapp.com`은 기본 포함이다.

### 배포 순서

1. `npm run test:rules`와 `npm run build:firebase`가 통과하는지 확인한다.
2. `npm run deploy:rules`를 먼저 실행한다. 새 화면이 그 데이터를 지키는 규칙보다 먼저 공개되지 않게 한다.
3. `npm run deploy:hosting`을 실행하고 `https://read-x.web.app`에서 가입·로그인·기록 저장을 확인한다.

되돌릴 때 Hosting은 콘솔의 출시 기록에서 이전 버전으로 롤백하고, 규칙은 이전 커밋의 `firestore.rules`를 다시 배포한다.

### 화면 주소

| 주소 | 로그인 전 | 로그인 후 |
| --- | --- | --- |
| `#/`, `#/features`, `#/brand` | 공개 화면 | 공개 화면(`#/`는 내 역할 화면으로 이동) |
| `#/legal` | 개인정보 처리방침·이용조건 | 같은 화면(프로필을 만들기 전에도 열림) |
| `#/login` | 로그인·회원가입 | 내 역할 화면으로 이동 |
| `#/student` 등 역할 화면 | 로그인 | 내 역할만. 다른 역할 주소는 내 화면으로 이동 |
| `#/academy`, `#/assignments`, `#/billing` | 로그인 | 내 학원, 시험, 요금제 |

교사·원장은 학원에 들어가기 전까지 내 학원 화면으로 안내된다. 어른 역할 홈의 명단과 현황은 예시이며 화면 위에 그렇게 표시한다.

### 배포 기록

| 날짜 | 내용 |
| --- | --- |
| 2026-12-08 | 첫 배포. 이전 디자인 화면에 Firebase 로그인·학원·시험을 붙인 판 |
| 2026-12-10 | 전면 개편 화면으로 교체. 로그인 전 첫 화면을 공개 소개 화면으로 바꿈 |

### GitHub Actions

`.github/workflows/firebase.yml`은 규칙 관련 파일이 바뀌면 규칙 테스트만 실행한다. 배포는 main에서 수동 실행(workflow_dispatch)할 때만 동작하며 다음이 필요하다.

- 저장소 Environment `firebase-production` (승인자 지정 권장)
- 그 Environment의 시크릿 `FIREBASE_SERVICE_ACCOUNT`: 배포 권한이 있는 서비스 계정 키 JSON 전체. 키 파일을 저장소에 넣지 않는다.

### 알려진 한계

- 채점이 브라우저에서 이루어져 점수 조작을 막지 못한다. 결과 비공개도 화면 처리일 뿐이다.
- 초대 코드는 만료(14일) 전까지 여러 번 쓸 수 있다.
- 기기 간 학습 기록은 마지막 저장이 이긴다.
- 요금제 화면은 샘플이다. 결제사를 호출하지 않고 요금제가 기능을 제한하지도 않는다.
- 웹 설정의 `apiKey`는 공개 식별자다. 데이터 보호는 `firestore.rules`가 맡는다.
- 시험지와 정답이 앱 번들에 들어 있다. 비공개 평가에 쓰지 않는다.
- 이용조건·개인정보 처리방침(`#/legal`, 1.0, 2026-12-10 시행)은 `webapp/src/data/cloudLegal.ts`에 있으며 운영자 명의는 GitHub 계정 `ll7098ll`이다. 법률 검토를 거치지 않은 문서다. 문의 창구가 공개 GitHub 이슈뿐이라 비공개 연락처(이메일 등)가 없고, 보호자 동의는 학생 가입 때 확인 칸으로만 받는다. 계정 삭제는 화면에 없어 운영자가 Firebase 콘솔에서 처리한다. 모으는 항목·공유 범위·저장 위치가 바뀌면 이 본문과 버전을 같이 고친다.
- MFA·접속기록·권리 요청·삭제·복구 같은 운영 통제는 로컬 계정 서버에만 구현되어 있다.

## 변경과 복원

검증한 커밋·잠금 파일·번들 해시·승인 증거를 함께 관리한다. DB·원장·키 버전과 호환되지 않는 과거 코드로 임의 되돌리지 않는다. 과거 DB 파일 복사 대신 새 경로로 격리 복원하고 삭제 이력·접속기록·계정/보호자 관계를 재확인한다.
