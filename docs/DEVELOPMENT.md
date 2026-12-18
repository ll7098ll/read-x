# 개발 환경과 검증

기준일: 2026-12-14. 앱 명령은 `webapp/`에서 실행한다.

## 요구 환경과 설치

Node.js **24.14.0** (`node:sqlite` 사용), npm, 데이터 검사용 Python 3.12. 루트 `.nvmrc`와 `webapp/.node-version`에 Node 버전을 고정한다. Firebase 계정·외부 API 키 없이 기본 로컬 기능을 실행할 수 있다. Firebase 모드를 로컬에서 확인하려면 에뮬레이터용 Java 21 이상이 추가로 필요하다.

```bash
git clone https://github.com/ll7098ll/read-x.git
cd read-x/webapp
npm ci
npm run dev
```

기본 개발 주소는 `http://localhost:5173`이다. 사용 중이면 Vite가 표시한 포트를 따른다. 기본 모드는 Vite API 플러그인과 로컬 계정 서버를 연결하고 `.exam-data/`에 개발 자료를 만든다. 가상 자료만 사용한다.

## 빌드와 계정 서버

```bash
npm run build
npm run serve:exam
```

`http://127.0.0.1:5186/#/exams`에서 개발용 첫 교사·반을 등록한다. 교사/운영자는 인증앱 MFA를 완료해야 학생 기록에 접근한다. 학생/보호자 연결→배정→학생 응시→교사 검토·공개 순서다. 읽기 수업은 `#/teacher/classes`, `#/student/classes`, `#/parent/classes`에서 이용한다.

`npm run preview`는 정적 파일 확인용이다. 계정 API 검증은 `serve:exam`을 사용한다. 운영 시작은 [배포 안내](DEPLOYMENT.md)를 따른다.

## 정적 가상 체험판

PowerShell:

```powershell
$env:VITE_EXAM_MODE = 'demo'
npm run build
npm run preview
Remove-Item Env:VITE_EXAM_MODE
```

POSIX 셸은 `VITE_EXAM_MODE=demo npm run build`를 사용한다. 기본 모드로 돌아올 때 환경 변수를 해제하고 재빌드한다. 체험판은 실제 계정 DB와 연결하지 않는다.

## Firebase 모드 (로컬 에뮬레이터)

실제 `read-x` 프로젝트에 쓰지 않고 확인한다. 터미널 두 개에서 실행한다.

```bash
npm run emulators      # Auth 9099 · Firestore 8080 · 에뮬레이터 화면 4000
npm run dev:firebase   # --mode firebase-emulator 개발 서버
```

가상 이메일로 가입하고 프로필에서 역할을 고른다. 교사·원장은 내 학원(`#/academy`)에서 학원과 반을 만들고 초대 코드를 낸 뒤, 시험(`#/assignments`)에서 반에 시험을 배정한다. 학생은 초대 코드로 반에 들어가 시험을 푼다. 에뮬레이터를 끄면 자료가 사라진다. 실제 프로젝트 배포는 [배포 안내](DEPLOYMENT.md#firebase-서비스-read-x)를 따른다.

## 화면을 만들 때

모든 화면은 `webapp/src/ui`의 값과 부품만 쓴다. 색·크기를 직접 적지 않고, 새 영역은 `src/next/`에 접두어가 있는 CSS 파일을 둔다. [화면 만드는 규칙](../webapp/src/ui/README.md)을 먼저 읽는다. `#/brand`에서 부품을 확인한다. `npm run preview:next`는 계정 서버 없이 체험판 방식으로 화면만 띄운다(기본 포트 5310, `--port=번호`로 변경). Tailwind 클래스와 옛 `rx-*`·`ex-*`·`fa-*` 클래스는 쓰지 않는다.

`webapp/.env.example`은 Vite 설정 예시다. **Node 서버는 `.env`를 자동으로 읽지 않는다.** 서버 변수는 셸 또는 비밀 관리 도구로 주입한다. `VITE_` 변수에는 비밀을 넣지 않는다.

## 검사

루트에서 `python -m pip install -r requirements-test.txt`로 Pillow 이미지 검증 의존성을 먼저 설치한다. 앱 실행만 할 때는 Python 설치가 필요하지 않다.

| 위치 | 명령 | 범위 |
| --- | --- | --- |
| 루트 | `python -X utf8 scripts/check_repository.py` | 공개 대상·비밀 패턴·Markdown 상대 링크 |
| 루트 | `python -I -X utf8 scripts/check_reading_lessons.py` | 개정 읽기 144편 + 추가 정규 수업 글 150편 원고·문항·시범 검사. 끝에 시범 틀의 현황(새 틀·옛 틀 편수, 옛 틀이 새 규칙에 걸리는 수)이 나온다. `--model`을 붙이면 한 줄씩 본다 |
| webapp | `npm run build` | 콘텐츠 준비→TypeScript→UI/도메인→서버→Vite→경계 검사 |
| webapp | `npm test` | UI·학습 도메인 검사 |
| webapp | `npm run test:exam` | 계정·학습·보안·복구 서버 검사 |
| webapp | `node scripts/check-exam-form.mjs shared/exam-forms/g1-01.mjs` | 학년별 모의고사 시험지 원고 규격·분포·발문 검사 |
| webapp | `npm run test:rules` | Firestore 보안 규칙 검사(에뮬레이터 자동 실행, Java 필요) |
| webapp | `npm run build:firebase` | Firebase 모드 빌드와 번들 검증(실제 설정 포함, 에뮬레이터 연결 없음) |
| 루트 | `python -X utf8 -m unittest discover -s tests -v` | 교육과정·원문 근거·매체 전달 검사 |
| webapp | `npm run check:readiness` | 운영 증거. 현재 `ready:false`, 종료 코드 1이 기대 상태 |

빌드는 생성 JSON/공개 학습 자료를 갱신할 수 있다. `git diff`를 확인한다. [콘텐츠 안내](CONTENT.md)에 원고와 생성 경로가 있다.

## 문제 해결

- `node:sqlite` 오류: `node --version`과 고정 버전을 확인한다.
- 에뮬레이터가 뜨지 않음: `java -version`이 21 이상인지, 9099·8080·4000 포트를 다른 프로그램이 쓰는지 확인한다.
- `firebase` 명령 인증 오류: `npx firebase login --reauth`로 다시 로그인한다. 배포 명령에만 필요하고 에뮬레이터에는 필요 없다.
- `npm ci` 실패: 패키지 레지스트리 연결을 확인한다. 잠금 파일을 임의 재생성하지 않는다.
- 자료실 HTML 누락: `outputs/` 빌드 입력도 복제했는지 확인한다.
- 키·원장 오류: 임의 키나 잠금 파일 삭제로 우회하지 않는다. 원본을 보전하고 [복구 절차](RECOVERY_OPERATIONS_2026-11-18.md)를 확인한다.
- 자동 검사는 실제 브라우저·단말·인쇄 확인을 대신하지 않는다.
