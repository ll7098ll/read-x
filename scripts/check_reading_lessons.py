"""개정 읽기(정규 수업) 원고의 내용 검사.

글자 수·선지 수 같은 겉 규격뿐 아니라, 2026-12-10 검수에서 반복해 나온 문제를 자동으로 잡는다.
기준: docs/PASSAGE_ITEM_AUDIT_AND_REVISION_PLAN_2026-12-10.md 5-1, 6절.

실행:
  python -I -X utf8 scripts/check_reading_lessons.py              # 6개 학년 파일 + additions/ 새 글 전부
  python -I -X utf8 scripts/check_reading_lessons.py FILE [FILE]  # 지정한 원고 파일(지문 배열 JSON)만
  --ids ID,ID   지정한 지문만 지문 단위 규칙을 본다(학년 묶음 비율 규칙은 건너뛴다)
  --report      오류가 있어도 종료 코드 0 (현황 보기용)
  --model       시범 규칙에 걸린 옛 틀 시범과 '사람이 볼 것'을 한 줄씩 모두 보여 준다

오류(error)가 하나라도 있으면 종료 코드 1이다. 경고(warn)는 사람이 읽고 판단한다.

시범(생각 소리 내기)은 틀이 둘이다(docs/THINKING_PROCESS_REDESIGN_PLAN_2026-12-18.md 4.2절).
  옛 틀: model이 장 3개의 배열. 새 틀: model이 질문·방법·걸음별 장을 담은 객체.
시범 규칙 5개는 새 틀에서는 오류이고, 옛 틀에서는 오류로 치지 않고 끝의 요약에 수만 적는다(다시 쓸 양을 보는 용도).
판단할 수 없는 것(개념의 학년 배치, 정답의 유일성, 문장의 자연스러움)은 사람이 읽는다.
"""
import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# webapp/src/data/readingPolicy.ts 와 같은 값
LENGTH = {1: ((150, 250), (250, 400), (400, 550)), 2: ((250, 400), (400, 600), (600, 800)),
          3: ((400, 600), (600, 850), (850, 1100)), 4: ((550, 800), (800, 1100), (1100, 1400)),
          5: ((700, 1000), (1100, 1500), (1500, 1900)), 6: ((900, 1200), (1400, 1800), (1800, 2300))}
KEY_TERMS_MIN = {1: 1, 2: 2, 3: 3, 4: 3, 5: 4, 6: 5}
OPTIONS = {1: 3, 2: 3, 3: 4, 4: 4, 5: 5, 6: 5}
LADDER = ["직접 확인", "정보 연결", "추론", "근거 판단", "새 상황 적용"]
LEVELS = ["supported", "standard", "challenge"]
GENERIC_PROMPT = "글의 원리와 보기의 조건을 함께 고려한 판단으로 가장 적절한 것은?"
# 본문에 들어가면 안 되는 시험·집필 지칭
META = re.compile(r"새 보기|보기에서|보기의|문항|선택지|집필|초등 단계|이번 수준|학습용 가상|연습용 가상|가상 기록|정답")
HEDGE = re.compile(r"만으로[^.?!]{0,60}(없|않|어렵|못)")
ABSOLUTE = re.compile(r"반드시|모든|모두|항상|언제나|절대|전혀|무조건|자동으로|영원히|틀림없이|아무|(?:^|[\s‘“'\"])늘(?=\s+(?!(?:것|수|때|줄|지|만큼|거|게|뿐|텐데)))")
OLD_MODEL = ("먼저 질문을 읽어 볼게", "내 설명이 근거에 맞는지 돌아볼게")
# 시범 새 틀. webapp/shared/thinking-process.mjs · thinking-model.mjs 와 같은 값
MOVES = ("notice", "connect", "judge", "express")
MOVE_NAMES = {"notice": "단서 찾기", "connect": "관계 연결", "judge": "조건 확인", "express": "자기 설명"}
MARK_MOVE = {"target": "notice", "evidence": "notice", "link": "connect", "condition": "judge", "question": "judge"}
MODEL_MARKS = ("target", "evidence", "link", "condition")
MODEL_STEPS = (3, 4)
MODEL_SLIP_FROM = 3
# 한 장의 길이 상한(문장 수, 글자 수). 임시 값이다(계획 10절).
MODEL_LIMIT = {1: (2, 50), 2: (2, 50), 3: (3, 90), 4: (3, 90), 5: (4, 120), 6: (4, 120)}
# 조건 확인 장이라면 들어 있을 말: 돌아보기·다시 읽기·고치기·빠뜨린 것 따지기
CHECK_WORDS = re.compile(r"돌아|점검|확인|맞는지|다시 읽|다시 보|다시 봤|고칠|고쳐|따져|빠뜨|빠진|놓친|놓쳤|처음엔|처음에는")
QUOTED = re.compile(r"[‘“'\"]([^‘’“”'\"]{2,})[’”'\"]")
MODEL_RULES = {1: "시범 질문", 2: "문단 순서", 3: "조건 확인 장", 4: "스스로 질문 미리 풀기", 5: "한 장의 길이"}


def standards():
    rows = json.loads((ROOT / "data/curriculum_2022/achievement_standards.json").read_text(encoding="utf-8"))
    return {r["id"]: r for r in rows}


def chars(paragraphs):
    return len(" ".join(p.strip() for p in paragraphs))


def sentences(text):
    return [s for s in re.findall(r"[^.!?]+(?:[.!?]+|$)", text) if s.strip()]


def is_writing_goal(lesson):
    return any(re.search(r"-W\d", g) for g in lesson.get("goalIds", []))


def vocab_stems(word):
    """ProgressiveReadingStudio.tsx의 vocabStems와 같은 어간 후보 생성(활용형·축약형 허용)."""
    w = (word or "").strip()
    stems = {w}
    if w.endswith("하다") and len(w) > 2:
        stems.add(w[:-2])
    if w.endswith("다") and len(w) > 1:
        base = w[:-1]
        stems.add(base)
        if len(w) > 2:
            stems.add(w[:-2])
        last = base[-1]
        if "가" <= last <= "힣":
            code = ord(last) - 0xAC00
            cho, jung, jong = code // 588, (code % 588) // 28, code % 28
            if jong == 0:
                stems.add(base[:-1] + chr(ord(last) + 4))   # -ㄴ 관형형 (사귀→사귄)
                stems.add(base[:-1] + chr(ord(last) + 8))   # -ㄹ 관형형
                if jung == 20:  # 모음 'ㅣ' → 'ㅕ' / 'ㅕㅆ' 축약 (받치→받쳐/받쳤)
                    stems.add(base[:-1] + chr(0xAC00 + cho * 588 + 6 * 28))
                    stems.add(base[:-1] + chr(0xAC00 + cho * 588 + 6 * 28 + 20))
    return stems


def check_lesson(lesson, std, out):
    lid, g = lesson["id"], lesson["grade"]
    err = lambda m: out.append(("error", lid, m))
    warn = lambda m: out.append(("warn", lid, m))
    layers = lesson["layers"]
    core_ids = {p["id"] for p in layers["supported"]}
    visible = {lv: {p["id"] for l in LEVELS[: i + 1] for p in layers[l]} for i, lv in enumerate(LEVELS)}

    # 분량
    for i, lv in enumerate(LEVELS):
        n = chars([p["text"] for l in LEVELS[: i + 1] for p in layers[l]])
        lo, hi = LENGTH[g][i]
        if not lo <= n <= hi:
            err(f"{lv} 누적 {n}자: 기준 {lo}~{hi}자 밖")

    # 본문 표현
    body = [p["text"] for l in LEVELS for p in layers[l]]
    joined_body = " ".join(body)
    cum_text = {
        lv: " ".join(p["text"] for l in LEVELS[: i + 1] for p in layers[l])
        for i, lv in enumerate(LEVELS)
    }
    sents = [s for t in body for s in sentences(t)]
    for t in body:
        m = META.search(t)
        if m:
            err(f"본문에 시험·집필 지칭 '{m.group(0)}'")
    hedges = sum(1 for s in sents if HEDGE.search(s))
    if sents and hedges / len(sents) > 0.15:
        err(f"'~만으로 … 없다' 꼴 한정문 {hedges}/{len(sents)}문장(15% 초과)")

    # 성취기준 및 2022 교육과정 배제 요소
    codes = lesson.get("standardIds") or []
    all_prompts = " ".join(
        q.get("prompt", "")
        for q in lesson["questions"] + [q for lqs in (lesson.get("levelQuestions") or {}).values() for q in lqs]
    )
    if not codes:
        err("standardIds(2022 성취기준 코드) 없음")
    for c in codes:
        row = std.get(c)
        if not row:
            err(f"없는 성취기준 코드 {c}")
        else:
            if g not in range(row["gradeBand"][0], row["gradeBand"][1] + 1):
                err(f"성취기준 {c}의 학년군 {row['gradeBand']}이 {g}학년과 다름")
            for kw in row.get("excludedKeywords") or []:
                if kw in joined_body or kw in all_prompts:
                    err(f"성취기준 {c} 배제 내용 '{kw}' 포함")

    # 어휘 및 층위(minLevel) 정합성
    if len(lesson.get("vocabulary", [])) < KEY_TERMS_MIN[g]:
        warn(f"어휘 풀이 {len(lesson.get('vocabulary', []))}개: {g}학년 하한 {KEY_TERMS_MIN[g]}개 미만")

    for v in lesson.get("vocabulary", []):
        stems = vocab_stems(v["word"])
        ml = v.get("minLevel")
        if ml is not None:
            if ml not in LEVELS:
                err(f"어휘 '{v['word']}'의 minLevel '{ml}' 오류")
            elif not any(s in cum_text[ml] for s in stems):
                warn(f"어휘 '{v['word']}'이(가) minLevel '{ml}' 누적 본문에 나오지 않음")
        else:
            if not any(s in joined_body for s in stems):
                warn(f"어휘 '{v['word']}'이(가) 본문에 나오지 않음")
            elif not any(s in cum_text["supported"] for s in stems):
                warn(f"어휘 '{v['word']}'이(가) 도움글(supported)에 없는데 minLevel이 지정되지 않음")

    # 문항
    qsets = [("기본", lesson["questions"], "supported")]
    for lv, qs in (lesson.get("levelQuestions") or {}).items():
        qsets.append((lv, qs, lv))
    for label, qs, lv in qsets:
        if len(qs) != 5:
            err(f"{label} 문항 {len(qs)}개(5개여야 함)")
            continue
        if [q["skill"] for q in qs] != LADDER:
            err(f"{label} 문항의 단계 표시가 {LADDER} 순서가 아님")
        mc_answers = []
        for q in qs:
            allowed = core_ids if label == "기본" else visible[lv]
            if not q.get("evidence") or any(e not in allowed for e in q["evidence"]):
                err(f"{q['id']} 근거 문단이 보이는 글 밖")
            if q.get("responseKind") == "explanation":
                if not q.get("explanation") or not q.get("rubric"):
                    err(f"{q['id']} 서술형에 예시 답 또는 채점 기준 없음")
            else:
                opts = q.get("options") or []
                if len(opts) != OPTIONS[g]:
                    err(f"{q['id']} 선지 {len(opts)}개: {g}학년은 {OPTIONS[g]}개")
                if not (0 <= q.get("answer", -1) < len(opts)) or len(q.get("optionReasons", [])) != len(opts):
                    err(f"{q['id']} 정답 번호 또는 선지별 이유 오류")
                else:
                    mc_answers.append(q["answer"])
                if q["skill"] == "새 상황 적용" and not q.get("scenario"):
                    err(f"{q['id']} 새 상황 적용 문항에 보기 없음")
                if q["prompt"].strip() == GENERIC_PROMPT:
                    err(f"{q['id']} 무엇을 판단할지 없는 공통 발문")
            if len(q.get("hints", [])) != 3:
                err(f"{q['id']} 힌트 3단계가 아님")
            elif q.get("explanation") and any(q["explanation"].strip() and q["explanation"].strip() in h for h in q["hints"]):
                err(f"{q['id']} 힌트가 예시 답을 그대로 담음")
        if len(mc_answers) >= 3 and len(set(mc_answers)) == 1:
            err(f"{label} 문항의 선택형 정답 번호가 모두 {mc_answers[0] + 1}번으로 같음")

    qs = lesson["questions"]
    if not any(q.get("goalAction") for q in qs):
        err("대표 목표 행동을 묻는 문항 표시(goalAction) 없음")
    if is_writing_goal(lesson):
        writing = [q for q in qs if q.get("taskKind") == "writing"]
        if not writing:
            err("쓰기 목표인데 쓰기 과제(taskKind: writing) 없음")
        for q in writing:
            if q.get("responseKind") != "explanation" or len(q.get("rubric") or []) < 3:
                err(f"{q['id']} 쓰기 과제는 서술형 칸과 채점 기준 3개(내용·구성·표현)가 있어야 함")
    if g <= 2:
        open_n = sum(1 for q in qs if q.get("responseKind") == "explanation")
        limit = 3 if is_writing_goal(lesson) else 2
        if open_n > limit:
            err(f"1·2학년 서술형 {open_n}개(쓰기 목표 3개, 그 밖 2개까지)")

    # 수준별 문항: 기준글·도전글을 읽어야 풀리는 문항 및 도전글 난도·쓰기 과제 보존
    ch = (lesson.get("levelQuestions") or {}).get("challenge")
    if g >= 3:
        if not ch:
            err("도전글 전용 문항(levelQuestions.challenge) 없음")
        elif not any(e not in core_ids for q in ch for e in q["evidence"]):
            err("도전글 문항이 모두 도움글 문단만 근거로 씀")
        else:
            top_ids = {p["id"] for p in layers["challenge"]}
            if not any(e in top_ids for q in ch for e in q["evidence"]):
                err("도전글 문항이 도전 문단을 한 번도 근거로 쓰지 않음")
    if ch:
        if is_writing_goal(lesson):
            ch_writing = [q for q in ch if q.get("taskKind") == "writing"]
            if not ch_writing:
                err("쓰기 목표인데 도전글(challenge) 문항에 쓰기 과제(taskKind: writing) 없음")
            for q in ch_writing:
                if q.get("responseKind") != "explanation" or len(q.get("rubric") or []) < 3:
                    err(f"{q['id']} 도전글 쓰기 과제는 서술형 칸과 채점 기준 3개(내용·구성·표현)가 있어야 함")
        base_open = sum(1 for q in qs if q.get("responseKind") == "explanation")
        ch_open = sum(1 for q in ch if q.get("responseKind") == "explanation")
        if ch_open < base_open:
            err(f"도전글(challenge) 서술형 {ch_open}개로 기본 문항({base_open}개)보다 적음(난도 하향)")

    # 기준글·도전글 추가 문단이 기본 문항의 답안을 그대로 노출하는지 경고
    sup_text = cum_text["supported"]
    for lv in ("standard", "challenge"):
        add_text = " ".join(p["text"] for p in layers[lv])
        for q in qs:
            ex = (q.get("explanation") or "").strip()
            if len(ex) >= 16 and ex in add_text and ex not in sup_text:
                warn(f"추가 층위({lv}) 본문에 기본 문항 {q['id']}의 예시 답 문자열 노출")
            key = q["options"][q["answer"]].strip(" .") if q.get("options") else ""
            if len(key) >= 14 and key in add_text and key not in sup_text:
                warn(f"추가 층위({lv}) 본문에 기본 문항 {q['id']}의 정답 선지 문자열 노출")

    check_model(lesson, out)


def squeeze(text):
    return re.sub(r"\s+", "", text or "").strip(".?!")


def model_steps(model):
    """(틀, 장 목록). 옛 틀의 걸음은 표시 종류에서 가져온다."""
    if isinstance(model, list):
        return "legacy", [dict(m, move=MARK_MOVE.get(m.get("kind"), "notice")) for m in model]
    return "steps", [m for m in (model or {}).get("steps") or [] if isinstance(m, dict)]


def check_model(lesson, out):
    """시범. 꼴과 옛 규칙은 두 틀 모두 오류. 새 규칙 5개는 새 틀에서만 오류이고 옛 틀에서는 'model'로 모아 수만 센다."""
    lid, g = lesson["id"], lesson["grade"]
    core = lesson["layers"]["supported"]
    place = {p["id"]: i for i, p in enumerate(core)}
    body = {p["id"]: p["text"] for p in core}
    qs = lesson["questions"]
    model = lesson.get("model")
    frame, steps = model_steps(model)
    new = frame == "steps"
    err = lambda m: out.append(("error", lid, m))
    rule = lambda n, m: out.append(("error" if new else "model", lid, f"시범 규칙 {n}({MODEL_RULES[n]}): {m}"))
    out.append(("frame", lid, frame))
    if not steps:
        err("시범 장이 없음")
        return

    # 틀의 꼴. webapp/shared/thinking-model.mjs 의 modelProblems 와 같은 내용이다.
    if new:
        strategy = model.get("strategy") or {}
        if not (strategy.get("name") or "").strip() or not (strategy.get("when") or "").strip():
            err("시범: 읽는 방법의 이름(strategy.name)과 쓰는 때(strategy.when) 없음")
        if not MODEL_STEPS[0] <= len(steps) <= MODEL_STEPS[1]:
            err(f"시범 {len(steps)}장({MODEL_STEPS[0]}~{MODEL_STEPS[1]}장이어야 함)")
        if "slip" in model:
            slip = model["slip"] or {}
            if not (slip.get("thought") or "").strip() or not (slip.get("fix") or "").strip():
                err("시범: 흔한 잘못 읽기(slip)의 생각과 고치는 말 없음")
            if g < MODEL_SLIP_FROM:
                err(f"시범: 흔한 잘못 읽기(slip)는 {MODEL_SLIP_FROM}학년부터")
    for i, m in enumerate(steps, 1):
        marked = not new or any(k in m for k in ("paragraph", "quote", "kind"))
        if not (m.get("thought") or "").strip():
            err(f"시범 {i}장 생각이 비어 있음")
            m["thought"] = ""
        if new and m.get("move") not in MOVES:
            err(f"시범 {i}장 걸음(move) 오류")
        if marked:
            if m.get("kind") not in (MODEL_MARKS if new else MARK_MOVE):
                err(f"시범 {i}장 표시 종류 오류")
            if not m.get("quote") or m["quote"] not in body.get(m.get("paragraph"), ""):
                err(f"시범 인용이 해당 문단에 없음: {(m.get('quote') or '')[:20]}")
        elif m.get("move") != "express":
            err(f"시범 {i}장 본문 표시 없음(자기 설명 장만 생략할 수 있음)")
        if "predict" in m:
            pre = m["predict"] or {}
            opts = pre.get("options")
            if not (pre.get("ask") or "").strip() or not isinstance(opts, list) or len(opts) < 2 \
                    or any(not (o or "").strip() for o in opts) or not isinstance(pre.get("answer"), int) or not 0 <= pre["answer"] < len(opts):
                err(f"시범 {i}장 예상하기(predict) 꼴 오류")

    # 두 틀 모두 오류인 옛 규칙
    for m in steps:
        if m["thought"].startswith(OLD_MODEL):
            err("옛 시범 문틀(답을 그대로 말함)")
        for q in qs:
            ans = (q.get("explanation") or "").strip()
            if len(ans) >= 12 and ans in m["thought"]:
                err(f"시범이 {q['id']}의 예시 답을 그대로 말함")
            key = q["options"][q["answer"]].strip(" .") if q.get("options") else ""
            if len(key) >= 10 and key in m["thought"]:
                err(f"시범이 {q['id']}의 정답 선지를 그대로 말함")
        for quoted, particle in re.findall(r"‘([^’]+)’([를을])", m["thought"]):
            last = quoted.strip()[-1]
            if "가" <= last <= "힣" and (((ord(last) - 0xAC00) % 28 != 0) != (particle == "을")):
                err(f"시범 조사 오류: ‘{quoted[-8:]}’{particle}")

    level_sets = list((lesson.get("levelQuestions") or {}).values())
    every = qs + [q for lqs in level_sets for q in lqs]
    later = qs[2:] + [q for lqs in level_sets for q in lqs[2:]]

    # 규칙 1. 시범이 푸는 질문이 있고, 같이 해보기(1·2번)의 계단 가운데 하나이며, 수업의 질문을 그대로 풀지 않는다.
    # 처음에는 1번의 계단만 받았다. 5학년 6편을 써 보니 다섯 편은 2번의 계단이어야 그 수업의 읽는 방법을 보여 줄 수 있었다.
    question = (model.get("question") or "").strip() if new else ""
    if not question:
        rule(1, "시범이 푸는 질문(question)이 없음")
    else:
        guided = [q["skill"] for q in qs[:2]]
        if model.get("skill") not in guided:
            rule(1, f"시범 질문의 계단(skill)이 같이 해보기(1·2번)의 {'·'.join(guided)}이 아님")
        for q in every:
            if squeeze(q["prompt"]) == squeeze(question):
                rule(1, f"시범 질문이 {q['id']}의 질문과 같은 문장")

    # 규칙 2. 장이 문단 순서대로 나온다. 앞 문단으로 돌아가는 장은 조건 확인만 된다.
    last = -1
    for i, m in enumerate(steps, 1):
        at = place.get(m.get("paragraph"))
        if at is None:
            continue
        if at < last and m.get("move") != "judge":
            rule(2, f"{i}장이 앞 문단으로 돌아감({last + 1}문단 → {at + 1}문단)")
        last = at

    # 규칙 3. 마지막 두 장 안에 조건 확인 장이 있고, 그 말에 질문의 조건이나 원문 대조가 들어 있다.
    def checks(m):
        if CHECK_WORDS.search(m["thought"]):
            return True
        source = question + " " + " ".join(body.values())
        return any(part in source for part in QUOTED.findall(m["thought"]))
    if new:
        judges = [m for m in steps[-2:] if m.get("move") == "judge"]
        if not judges:
            rule(3, "마지막 두 장 안에 조건 확인(judge) 장이 없음")
        elif not any(checks(m) for m in judges):
            rule(3, "조건 확인 장에 질문의 조건이나 원문 대조가 없음")
    elif not CHECK_WORDS.search(steps[-1]["thought"]):
        rule(3, "마지막 장에 돌아보는 말이 없음(옛 틀에는 조건 확인 장이 따로 없다)")

    # 규칙 4. 스스로 푸는 3~5번의 풀이를 미리 말하지 않는다(예시 답의 문장, 힌트).
    for i, m in enumerate(steps, 1):
        for q in later:
            parts = [x.strip() for x in sentences(q.get("explanation") or "")] + [h.strip() for h in q.get("hints", [])]
            hit = next((x for x in parts if len(x) >= 12 and x in m["thought"]), None)
            if hit:
                rule(4, f"{i}장이 {q['id']}의 풀이 문장을 그대로 말함: {hit[:20]}")
        # 막지는 않고 사람이 본다: 스스로 질문의 근거 문단을 짚는 장
        if any(m.get("paragraph") in q["evidence"] for q in qs[2:]):
            out.append(("look", lid, f"시범 {i}장({MOVE_NAMES.get(m.get('move'), '?')})이 스스로 질문(3~5번)의 근거 문단을 짚음"))

    # 규칙 5. 한 장의 길이.
    most, limit = MODEL_LIMIT[g]
    for i, m in enumerate(steps, 1):
        n, c = len(sentences(m["thought"])), len(m["thought"].strip())
        if n > most or c > limit:
            rule(5, f"{i}장 {n}문장·{c}자({g}학년 상한 {most}문장·{limit}자)")


def check_group(lessons, out, label):
    """학년 묶음 비율 규칙."""
    mc = [q for l in lessons for q in l["questions"] if q.get("responseKind") != "explanation"]
    mc += [q for l in lessons for qs in (l.get("levelQuestions") or {}).values() for q in qs
           if q.get("responseKind") != "explanation"]
    if not mc:
        return
    longest = sum(1 for q in mc if all(len(o) < len(q["options"][q["answer"]]) for i, o in enumerate(q["options"]) if i != q["answer"]))
    if longest / len(mc) > 0.4:
        out.append(("error", label, f"정답이 혼자 가장 긴 선지 {longest}/{len(mc)}(40% 초과)"))
    wrong = [o for q in mc for i, o in enumerate(q["options"]) if i != q["answer"]]
    absolute = sum(1 for o in wrong if ABSOLUTE.search(o))
    if wrong and absolute / len(wrong) > 0.25:
        out.append(("error", label, f"오답의 단정어 {absolute}/{len(wrong)}(25% 초과)"))
    answers = [q["answer"] for q in mc]
    n = max(len(q["options"]) for q in mc)
    cyc = sum(1 for a, b in zip(answers, answers[1:]) if b == (a + 1) % n)
    if len(answers) > 6 and cyc / (len(answers) - 1) > 0.5:
        out.append(("error", label, f"정답 번호가 차례로 순환함({cyc}/{len(answers) - 1})"))
    counts = collections.Counter(answers)
    if len(answers) >= 10 and max(counts.values()) / len(answers) > 0.45:
        out.append(("error", label, f"정답 번호 쏠림 {dict(counts)}"))
    prompts = collections.Counter(q["prompt"] for l in lessons for q in l["questions"])
    for p, c in prompts.items():
        if c > 3:
            out.append(("error", label, f"같은 발문 {c}회: {p[:30]}"))
    hints = [h for l in lessons for q in l["questions"] for h in q.get("hints", [])]
    shapes = collections.Counter(re.sub(r"‘[^’]*’|'[^']*'|\d+", "_", h) for h in hints)
    top = shapes.most_common(1)
    if hints and top and top[0][1] / len(hints) > 0.1:
        out.append(("warn", label, f"같은 꼴 힌트 {top[0][1]}/{len(hints)}: {top[0][0][:30]}"))


def main(argv):
    report = "--report" in argv
    ids = None
    if "--ids" in argv:
        ids = set(argv[argv.index("--ids") + 1].split(","))
    files = [a for a in argv if a.endswith(".json")]
    if not files:
        files = [str(ROOT / f"data/curriculum_2022/revisions/grade-{g}.json") for g in range(1, 7)]
        # 2026-12-14 추가 계획의 새 글(옛 기준 원고 없음). 같은 규칙으로 따로 묶어 본다.
        files += [str(f) for g in range(1, 7) if (f := ROOT / f"data/curriculum_2022/additions/grade-{g}.json").exists()]
    std = standards()
    out = []
    for f in files:
        lessons = json.loads(Path(f).read_text(encoding="utf-8"))
        chosen = [l for l in lessons if ids is None or l["id"] in ids or l["id"].split(":", 1)[1] in ids]
        for lesson in chosen:
            check_lesson(lesson, std, out)
        if ids is None:
            check_group(lessons, out, Path(f).name)
    errors = [o for o in out if o[0] == "error"]
    warns = [o for o in out if o[0] == "warn"]
    shown = ("error", "warn", "model", "look") if "--model" in argv else ("error", "warn")
    for level, where, msg in out:
        if level in shown:
            print(f"[{level}] {where}: {msg}")
    model_summary(out)
    by_lesson = len({w for l, w, _ in errors})
    print(f"\n검사: 오류 {len(errors)}건({by_lesson}곳), 경고 {len(warns)}건")
    return 0 if report or not errors else 1


def model_summary(out):
    """시범 틀의 현황. 옛 틀이 새 규칙에 걸리는 수는 오류가 아니라 다시 쓸 양이다."""
    frames = collections.Counter(msg for level, _, msg in out if level == "frame")
    if not frames:
        return
    print(f"\n시범: 새 틀 {frames['steps']}편, 옛 틀 {frames['legacy']}편")
    old = [(where, msg) for level, where, msg in out if level == "model"]
    if old:
        cells = []
        for n, name in MODEL_RULES.items():
            hits = [where for where, msg in old if msg.startswith(f"시범 규칙 {n}(")]
            cells.append(f"{n} {name} {len(set(hits))}편({len(hits)}건)")
        print("  옛 틀이 새 규칙에 걸리는 수: " + " · ".join(cells))
    looks = [where for level, where, _ in out if level == "look"]
    if looks:
        print(f"  사람이 볼 것: 스스로 질문(3~5번)의 근거 문단을 짚는 장 {len(looks)}개({len(set(looks))}편). --model 로 목록을 본다")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
