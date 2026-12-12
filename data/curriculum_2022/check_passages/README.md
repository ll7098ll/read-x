# 확인용 새 글 (독립 확인 B · 전이 확인 C), 1~6학년

계획: [글·에셋 추가 계획 3-1](../../../docs/CONTENT_AND_ASSET_EXPANSION_PLAN_2026-12-10.md#3-1-교과-설명문-확인용-새-글-192편). 집필 규칙: [콘텐츠 생성 규칙](../../../docs/CONTENT_AUTHORING_RULES.md).

학년마다 정규 목표 16개(읽기 V1-1~V3-3 11개, 쓰기 W1~W5 5개)에 두 편씩, 1~6학년 192편 739문항이다. 모두 **초안**이다. 교사 검수와 학생 보정 전에는 게시 수에 넣지 않는다. `passage_corpus.json`은 고치지 않는다.

| 파일 | 범위 | 편수 |
|---|---|---|
| `g1_reading_a.json` | G1 V1-1 ~ V2-4 (8목표) | 16 |
| `g1_reading_b_writing.json` | G1 V3-1 ~ V3-3, W1 ~ W5 (8목표) | 16 |
| `g2_reading_a.json` | G2 V1-1 ~ V2-4 (8목표) | 16 |
| `g2_reading_b_writing.json` | G2 V3-1 ~ V3-3, W1 ~ W5 (8목표) | 16 |
| `g3_reading_a.json` ~ `g6_reading_a.json` | 각 학년 V1-1 ~ V2-4 (8목표) | 학년마다 16 |
| `g3_reading_b_writing.json` ~ `g6_reading_b_writing.json` | 각 학년 V3-1 ~ V3-3, W1 ~ W5 (8목표) | 학년마다 16 |

2026-12-10에 192편을 모두 2판(`version` 2)으로 고쳤다. 글마다 교과 개념을 설명하고, 목표에 필요한 표와 자료를 실제로 싣고, 본문이 쓰기 답을 미리 말하지 않게 했다. 성취기준 코드를 붙였고 다른 학년군 소재는 바꾸었다. 그림은 없다. 앱에는 올리지 않았다.

검사: `python -I -X utf8 scripts/check_g12_check_passages.py` (차단 오류 0이어야 한다).

## B와 C의 차이

| | 독립 확인 B (`independent_check`) | 전이 확인 C (`transfer_check`) |
|---|---|---|
| 목표 기능 | 연습 글 A와 같다 | 같다 |
| 교과·단원 | A와 같은 교과 영역 | **바꾼다.** 수학, 즐거운 생활(음악·미술·놀이), 안전한 생활, 국어 쪽으로 우선 돌린다 |
| 소재 | A와 다른 소재 | A·B와 다른 소재 |
| 형식 | A와 같은 형식(글) | 형식 하나를 바꿀 수 있다(글 → 글+표, 안내문, 기록장) |
| 난도 | A와 같게 | A와 같게. 형식이나 소재만 바꾸고 난도를 동시에 올리지 않는다 |

이름·숫자·문장 순서만 바꾼 것은 새 글이 아니다. A의 핵심 사례·근거 문장·정답을 찾는 단서를 다시 쓰지 않는다.

## 분량 (본문 문단을 공백 하나로 이은 글자 수)

| 학년 | 범위 | 참고 |
|---|---|---|
| 초1 | 250~400자 | 문장당 3~7어절, 새 핵심어 1~2개 |
| 초2 | 400~600자 | 문장당 4~9어절, 새 핵심어 2~3개 |
| 초3 | 600~850자 | 문장당 6~12어절, 새 핵심어 3~4개 |
| 초4 | 800~1100자 | 문장당 7~14어절, 새 핵심어 3~5개 |
| 초5 | 1100~1500자 | 문장당 8~17어절, 새 핵심어 4~6개 |
| 초6 | 1400~1800자 | 문장당 9~20어절, 새 핵심어 5~7개 |

범위는 정규 수업 기준글과 같다. 2판의 중앙값은 1학년부터 299, 458, 682, 871, 1186, 1487자다.

3~6학년 C의 교과 배분(빠진 교과 보강, 계획 3-2): 학년마다 C 16편 가운데 `reading_a` 파일은 수학 1·음악 1·체육/보건 1편 이상, `reading_b_writing` 파일은 수학 1·미술 1·도덕 1편 이상. 나머지 C는 B와 다른 교과(과학·사회·실과·국어 등)로 돌린다.

## 한 편의 형식

```json
{
  "id": "check:G1-EXP-V1-1:B1",
  "version": 2,
  "grade": 1,
  "goalId": "G1-EXP-V1-1",
  "purpose": "independent_check",
  "subject": "슬기로운 생활 · 풀밭의 작은 동물",
  "standardIds": ["2슬01-04", "2국02-03"],
  "title": "…",
  "paragraphs": [
    { "id": "check:G1-EXP-V1-1:B1:p1", "text": "…" }
  ],
  "table": null,
  "design": {
    "studentAction": "학생이 실제로 하는 행동 한 줄",
    "changedFromPractice": "A와 무엇이 다른지(소재·교과·형식)",
    "avoidedFromPractice": ["A에서 쓴 소재·사례·정답 단서"],
    "newKeywords": ["새 핵심어"]
  },
  "items": [
    {
      "id": "check:G1-EXP-V1-1:B1:q1",
      "skill": "직접 확인 | 정보 연결 | 추론 | 근거 판단 | 적용 | 쓰기",
      "responseKind": "choice | explanation | writing",
      "prompt": "…",
      "options": ["…", "…", "…"],
      "answer": 2,
      "optionReasons": [
        { "reason": "왜 틀렸는지 / 맞는지 구체적으로", "tag": "조건 누락" }
      ],
      "evidence": [{ "paragraphId": "check:G1-EXP-V1-1:B1:p1", "quote": "본문에 그대로 있는 구절" }],
      "acceptance": null,
      "rubric": null,
      "feedback": { "afterResponse": "응답 뒤에만 보이는 풀이" }
    }
  ],
  "factualClaims": [{ "claim": "확인이 필요한 사실", "status": "needs_review" }],
  "provenance": { "authorship": "Read X 자체 창작 초안", "date": "2026-12-10", "creativeSituation": true },
  "review": { "state": "draft", "teacherApproval": "pending", "studentCalibration": "pending", "publication": "unpublished" }
}
```

필드 규칙:

- `id`: `check:{goalId}:B1` 또는 `check:{goalId}:C1`. 문단은 `:p1`, 문항은 `:q1`부터.
- `subject`: `교과 · 개념`. 옛 교과서 단원명을 쓰지 않는다.
- `standardIds`: 2022 개정 성취기준 코드. `achievement_standards.json`에 있고 학년군이 맞아야 한다(검사기가 확인).
- `items`: 3~5개(4~6학년은 3~6개). 읽기 목표(V)는 선택형 2개 이상 + 서술형 1개 이상. 쓰기 목표(W)는 `writing` 문항 1개 이상을 반드시 넣는다.
- 선택형: 1·2학년은 선지 **3개**, 3·4학년 **4개**, 5·6학년 **5개**. 정답은 하나. `optionReasons`는 선지 수와 같은 개수, 정답 선지의 `tag`는 `"정답"`. 정답 위치를 파일 안에서 고르게 섞는다. 정답 선지만 길게 쓰지 않는다(정답이 혼자 가장 긴 문항이 학년의 40%를 넘으면 검사기가 막는다).
- 서술형·쓰기: `options` `[]`, `answer` `-1`, `optionReasons` `[]`. `acceptance`에 `{ "requiredMeaning", "acceptedExamples": [..], "partial", "notAccepted", "followUpQuestion" }`.
- 쓰기(`writing`): `rubric`에 준거 2~3개. 각 준거 `{ "criterion", "levels": { "0", "1", "2" } }`. 독자·목적·분량·필수 내용을 발문에 적는다. 맞춤법은 목표에 들어 있을 때만 준거로 둔다(W5).
- `evidence.quote`는 해당 문단에 **글자 그대로** 있어야 한다(검사기가 확인). 표를 근거로 쓰면 `{ "tableCell": "r1c2", "quote": "셀 값" }`.
- `table`: 형식을 바꾼 C, 또는 목표 자체가 글과 표·그림을 함께 읽는 것(V2-3 등)일 때만. `{ "id", "caption", "columns": [..], "rows": [[..]] }`. 값은 본문과 맞아야 한다.
- 확인 활동이므로 **힌트·사고 시범을 넣지 않는다.** 풀이는 `feedback.afterResponse`에만 둔다.
- 사실 주장(동식물·과학·안전 규칙)은 `factualClaims`에 적고 `needs_review`로 둔다. 확실하지 않은 사실은 쓰지 않는다. 가상 자료는 가상이라고 본문에 드러낸다.
- 인물 이름은 다양하게 쓰고, 성별·가족 형태·형편을 정답 단서로 쓰지 않는다.
- 교과서 원문을 바꿔 쓰지 않는다. 실제 학교 규정처럼 쓰지 않는다.

파일은 `{ "schemaVersion": 1, "asOf": "2026-12-10", "scope": "...", "passages": [ ... ] }` 모양이다.
