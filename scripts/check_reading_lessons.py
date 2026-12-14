"""개정 읽기(정규 수업) 원고의 내용 검사.

글자 수·선지 수 같은 겉 규격뿐 아니라, 2026-12-10 검수에서 반복해 나온 문제를 자동으로 잡는다.
기준: docs/PASSAGE_ITEM_AUDIT_AND_REVISION_PLAN_2026-12-10.md 5-1, 6절.

실행:
  python -I -X utf8 scripts/check_reading_lessons.py              # 6개 학년 파일 + additions/ 새 글 전부
  python -I -X utf8 scripts/check_reading_lessons.py FILE [FILE]  # 지정한 원고 파일(지문 배열 JSON)만
  --ids ID,ID   지정한 지문만 지문 단위 규칙을 본다(학년 묶음 비율 규칙은 건너뛴다)
  --report      오류가 있어도 종료 코드 0 (현황 보기용)

오류(error)가 하나라도 있으면 종료 코드 1이다. 경고(warn)는 사람이 읽고 판단한다.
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
ABSOLUTE = re.compile(r"반드시|모든|모두|항상|언제나|절대|전혀|무조건|자동으로|영원히|틀림없이")
OLD_MODEL = ("먼저 질문을 읽어 볼게", "내 설명이 근거에 맞는지 돌아볼게")


def standards():
    rows = json.loads((ROOT / "data/curriculum_2022/achievement_standards.json").read_text(encoding="utf-8"))
    return {r["id"]: r for r in rows}


def chars(paragraphs):
    return len(" ".join(p.strip() for p in paragraphs))


def sentences(text):
    return [s for s in re.findall(r"[^.!?]+(?:[.!?]+|$)", text) if s.strip()]


def is_writing_goal(lesson):
    return any(re.search(r"-W\d", g) for g in lesson.get("goalIds", []))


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
    sents = [s for t in body for s in sentences(t)]
    for t in body:
        m = META.search(t)
        if m:
            err(f"본문에 시험·집필 지칭 '{m.group(0)}'")
    hedges = sum(1 for s in sents if HEDGE.search(s))
    if sents and hedges / len(sents) > 0.15:
        err(f"'~만으로 … 없다' 꼴 한정문 {hedges}/{len(sents)}문장(15% 초과)")

    # 성취기준
    codes = lesson.get("standardIds") or []
    if not codes:
        err("standardIds(2022 성취기준 코드) 없음")
    for c in codes:
        row = std.get(c)
        if not row:
            err(f"없는 성취기준 코드 {c}")
        elif g not in range(row["gradeBand"][0], row["gradeBand"][1] + 1):
            err(f"성취기준 {c}의 학년군 {row['gradeBand']}이 {g}학년과 다름")

    # 어휘
    if len(lesson.get("vocabulary", [])) < KEY_TERMS_MIN[g]:
        warn(f"어휘 풀이 {len(lesson.get('vocabulary', []))}개: {g}학년 하한 {KEY_TERMS_MIN[g]}개 미만")

    for v in lesson.get("vocabulary", []):
        stem = v["word"][:-2] if v["word"].endswith("다") and len(v["word"]) > 2 else v["word"]  # 활용형 허용
        if not any(stem in t for t in body):
            warn(f"어휘 '{v['word']}'이(가) 본문에 나오지 않음")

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
                if q["skill"] == "새 상황 적용" and not q.get("scenario"):
                    err(f"{q['id']} 새 상황 적용 문항에 보기 없음")
                if q["prompt"].strip() == GENERIC_PROMPT:
                    err(f"{q['id']} 무엇을 판단할지 없는 공통 발문")
            if len(q.get("hints", [])) != 3:
                err(f"{q['id']} 힌트 3단계가 아님")
            elif q.get("explanation") and any(q["explanation"].strip() and q["explanation"].strip() in h for h in q["hints"]):
                err(f"{q['id']} 힌트가 예시 답을 그대로 담음")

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

    # 수준별 문항: 기준글·도전글을 읽어야 풀리는 문항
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

    # 시범
    for m in lesson["model"]:
        if not any(m["quote"] in p["text"] for p in layers["supported"] if p["id"] == m["paragraph"]):
            err(f"시범 인용이 해당 문단에 없음: {m['quote'][:20]}")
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
    for level, where, msg in out:
        print(f"[{level}] {where}: {msg}")
    by_lesson = len({w for l, w, _ in errors})
    print(f"\n검사: 오류 {len(errors)}건({by_lesson}곳), 경고 {len(out) - len(errors)}건")
    return 0 if report or not errors else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
