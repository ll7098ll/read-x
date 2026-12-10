# 지문·문항 전체 검수 자료 (2026-12-10)

계획 문서: [docs/PASSAGE_ITEM_AUDIT_AND_REVISION_PLAN_2026-12-10.md](../../docs/PASSAGE_ITEM_AUDIT_AND_REVISION_PLAN_2026-12-10.md)

이 폴더는 그 문서의 근거 자료다. AI 검수자가 원고를 읽고 쓴 결과이며 교사 검수가 아니다.

| 파일 | 내용 |
|---|---|
| `grade-fit-metrics.json` | 수치 점검 결과. `python -I -X utf8 scripts/audit_grade_fit.py`로 다시 만든다 |
| `reading-144-verdicts.csv` | 개정 읽기 144편의 판정(개념 학년배치, 어휘·문장, 문항, 4주 코스 연결 여부, 핵심 문제) |
| `review-criteria.md` | 검수자에게 준 공통 기준 |
| `findings/reading-revised-g{1..6}.md` | 개정 읽기 학년별 상세 검수(지문마다 원문 인용과 고칠 방향) |
| `findings/assessment-and-check-g{1..6}.md` | 시작 진단·성취 확인(B)과 확인용 새 글(C) 학년별 상세 검수 |
| `findings/korean-bank-sample-g*.md` | 국어 원고 은행 V2 표본(학년당 36세트) 검수 |

읽을 때 알아 둘 것:

- 상세 검수 파일 안의 `dump/A_g1.md` 같은 경로는 검수자가 읽은 임시 발췌본이다. 원고의 위치는 `data/curriculum_2022/revisions/`, `output/assessment-review-2026-11-17/item-ledger.json`, `data/curriculum_2022/check_passages/`, `data/content_authoring/`이다.
- 교육과정 학년 배치는 `data/curriculum_2022/achievement_standards.json`(학년군 단위)과 대조했다. 학년·학기 단위 배치는 '확인 필요'로 남아 있다.
- 지적 건수는 검수자가 묶은 단위에 따라 달라진다. 여러 지문에 공통인 지적은 1건으로 센 학년이 있다.
