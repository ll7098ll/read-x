# 추가 정규 수업 글 (2026-12-14)

[글·문항 추가 계획](../../../docs/PASSAGE_ITEM_ADDITION_PLAN_2026-12-14.md) 4-2에 따라 새로 쓴 정규 수업 글 150편이다. 정규 목표 96개가 모두 수업 글 3편 이상을 갖도록, 1편뿐이던 75개 목표에 2편씩 더했다.

| 파일 | 편수 |
|---|---|
| `grade-1.json` | 28 |
| `grade-2.json` | 28 |
| `grade-3.json` | 24 |
| `grade-4.json` | 24 |
| `grade-5.json` | 22 |
| `grade-6.json` | 24 |

- 형식은 `../revisions/grade-{학년}.json`과 같다. 다른 점: 옛 기준 원고가 없어 `sourceVersion: null`, `version: 1`, `editorialReview.baselineHash: null`이고 `addition.state: "draft"`가 있다. ID는 `A22-G{학년}-{목표}-0{1,2}`.
- 모두 AI 집필·검토 초안이다. `teacherReview`·`studentCalibration`은 `pending`, `independentReviewer`는 `false`다. 사실 주장은 `editorialReview.factualSources`에 `web`(웹 대조) 또는 `general`(일반 지식)로 적었다.
- 검사: `python -I -X utf8 scripts/check_reading_lessons.py` (인자 없이 돌리면 이 폴더도 본다).
- 앱 반영: `webapp`에서 `npm run prepare:content`. `webapp/scripts/compile-corpus.mjs`가 개정 144편 뒤에 이어 붙인다.
- 개정 144편과 합쳐 "독립 검증 문항"으로 소개하지 않는다. 코스 연결은 교사 검수 뒤에 한다.
