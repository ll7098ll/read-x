"""학년 수준 적합성 수치 점검 (지문·문항 전체).

원고를 고치지 않고 읽기만 한다. 자동으로 셀 수 있는 것만 센다.
개념의 학년 배치, 정답의 유일성, 문장의 자연스러움은 사람이 읽고 판단한다.

실행: python -I -X utf8 scripts/audit_grade_fit.py
결과: output/content-audit-2026-12-10/grade-fit-metrics-latest.json
"""
import collections
import glob
import json
import re
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "output" / "content-audit-2026-12-10" / "grade-fit-metrics-latest.json"  # grade-fit-metrics.json은 개정 전 검수 때의 수치라 덮어쓰지 않는다

# webapp/src/data/readingPolicy.ts 와 같은 값
LENGTH = {1: ((150, 250), (250, 400), (400, 550)), 2: ((250, 400), (400, 600), (600, 800)),
          3: ((400, 600), (600, 850), (850, 1100)), 4: ((550, 800), (800, 1100), (1100, 1400)),
          5: ((700, 1000), (1100, 1500), (1500, 1900)), 6: ((900, 1200), (1400, 1800), (1800, 2300))}
SENTENCE_WORDS = {1: (3, 7), 2: (4, 9), 3: (6, 12), 4: (7, 14), 5: (8, 17), 6: (9, 20)}
KEY_TERMS = {1: (1, 2), 2: (2, 3), 3: (3, 4), 4: (3, 5), 5: (4, 6), 6: (5, 7)}
OPTIONS = {1: 3, 2: 3, 3: 4, 4: 4, 5: 5, 6: 5}
SUBJECTS = ["국어", "수학", "사회", "과학", "도덕", "실과", "음악", "미술", "체육", "보건", "안전한", "통합", "슬기로운", "즐거운", "바른"]


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def metrics(paragraphs):
    text = " ".join(p.strip() for p in paragraphs)
    sentences = [s for s in re.findall(r"[^.!?]+(?:[.!?]+|$)", text) if s.strip()]
    words = len(text.split())
    return len(text), round(words / max(1, len(sentences)), 1)


def subject(label):
    return next((s for s in SUBJECTS if s in label), label[:8])


def spread(values):
    return {"min": min(values), "median": statistics.median(values), "max": max(values)}


def model_frames_of(lesson):
    """옛 틀(배열)과 새 틀(dict.steps) 시범 모두에서 장 목록을 꺼낸다."""
    model = lesson.get("model")
    if isinstance(model, dict):
        return [s for s in (model.get("steps") or []) if isinstance(s, dict)]
    return [s for s in (model or []) if isinstance(s, dict)]


def revised_lessons():
    """정규 수업 전체 294편 (data/curriculum_2022/revisions 144 + additions 150)."""
    result = {}
    for grade in range(1, 7):
        rev = load(f"data/curriculum_2022/revisions/grade-{grade}.json")
        add_path = ROOT / f"data/curriculum_2022/additions/grade-{grade}.json"
        add = json.loads(add_path.read_text(encoding="utf-8")) if add_path.exists() else []
        lessons = rev + add
        chars = [[], [], []]
        words, terms, subjects = [], [], collections.Counter()
        longest_correct = choice = wrong_option_count = sentence_out = 0
        choice_prompts, hint_shapes, model_frames = set(), collections.Counter(), collections.Counter()
        writing_goal = writing_task = new_model_lessons = 0
        missing_goal_action = []
        for lesson in lessons:
            layers = lesson["layers"]
            supported = [p["text"] for p in layers["supported"]]
            standard = supported + [p["text"] for p in layers["standard"]]
            challenge = standard + [p["text"] for p in layers["challenge"]]
            for index, body in enumerate((supported, standard, challenge)):
                chars[index].append(metrics(body)[0])
            per_sentence = metrics(standard)[1]
            words.append(per_sentence)
            low, high = SENTENCE_WORDS[grade]
            sentence_out += not low <= per_sentence <= high
            terms.append(len(lesson.get("vocabulary", [])))
            subjects[subject(lesson["concept"])] += 1
            is_writing = any("-W" in g for g in lesson.get("goalIds", []))
            writing_goal += is_writing
            writing_task += is_writing and any("writing" in (q.get("responseKind"), q.get("taskKind")) for q in lesson["questions"])
            if not any(q.get("goalAction") for q in lesson["questions"]):
                missing_goal_action.append(lesson["id"])
            if isinstance(lesson.get("model"), dict):
                new_model_lessons += 1
            for frame in model_frames_of(lesson):
                opening = frame.get("thought", "")
                model_frames[next((k for k in ("먼저 질문을 읽어 볼게", "이제 ", "내 설명이 근거에 맞는지") if opening.startswith(k)), opening[:8])] += 1
            for question in lesson["questions"]:
                for hint in question.get("hints", []):
                    hint_shapes[re.sub(r"'[^']*'|‘[^’]*’|\d", "#", hint)] += 1
                options = question.get("options") or []
                if not options:
                    continue
                choice += 1
                choice_prompts.add(question["prompt"])
                wrong_option_count += len(options) != OPTIONS[grade]
                lengths = [len(o) for o in options]
                longest_correct += lengths[question["answer"]] == max(lengths)
        result[grade] = {
            "lessons": len(lessons),
            "revisions": len(rev),
            "additions": len(add),
            "newFrameModels": new_model_lessons,
            "chars": {name: spread(chars[i]) | {"policy": LENGTH[grade][i]} for i, name in enumerate(("supported", "standard", "challenge"))},
            "standardInLowerQuarterOfRange": sum(1 for c in chars[1] if c < LENGTH[grade][1][0] + (LENGTH[grade][1][1] - LENGTH[grade][1][0]) / 4),
            "wordsPerSentence": spread(words) | {"policy": SENTENCE_WORDS[grade], "outOfPolicy": sentence_out},
            "keyTerms": dict(collections.Counter(terms)) | {"policy": KEY_TERMS[grade], "belowPolicy": sum(1 for t in terms if t < KEY_TERMS[grade][0])},
            "subjects": dict(subjects),
            "choiceItems": choice, "choiceOptionCountMismatch": wrong_option_count,
            "correctOptionIsLongest": longest_correct, "distinctChoicePrompts": len(choice_prompts),
            "hintTotal": sum(hint_shapes.values()), "hintDistinctShapes": len(hint_shapes),
            "thinkAloudTotal": sum(model_frames.values()), "thinkAloudDistinctOpenings": len(model_frames),
            "writingGoalLessons": writing_goal, "writingGoalLessonsWithWritingTask": writing_task,
            "missingGoalActionLessons": missing_goal_action,
        }
    return result


def assessment_tasks():
    """시작 진단 172 + 성취 확인 288 (output/assessment-review-2026-12-10/item-ledger.json)."""
    ledger = load("output/assessment-review-2026-12-10/item-ledger.json")
    result = {}
    for grade in range(1, 7):
        items = [i for i in ledger if i["grade"] == grade]
        chars = [metrics(i.get("paragraphs", []))[0] for i in items]
        options = collections.Counter(len(i["question"].get("options") or []) for i in items)
        result[grade] = {"tasks": len(items), "stimulusChars": spread(chars), "optionCounts": dict(options), "policyOptions": OPTIONS[grade]}
    return result


def mock_exams():
    """모의고사 12회 (webapp/shared/g5-01.mjs + shared/exam-forms/g*.mjs)."""
    import subprocess
    script = (
        "import { exam, transfers } from './shared/g5-01.mjs';"
        "import { pilotForms } from './shared/exam-forms/index.mjs';"
        "const forms = [{ ...exam, transfers }, ...pilotForms].sort((a,b) => a.id.localeCompare(b.id));"
        "const out = forms.map(f => {"
        "  const items = f.passages.flatMap(p => p.questions);"
        "  const lc = items.filter(q => q.options.every((o,i) => i===q.answer || Array.from(o).length < Array.from(q.options[q.answer]).length)).length;"
        "  const tlc = (f.transfers||[]).filter(t => t.options.every((o,i) => i===t.answer || Array.from(o).length < Array.from(t.options[t.answer]).length)).length;"
        "  return { id: f.id, grade: f.grade, passages: f.passages.length, items: items.length, options: items[0]?.options.length || 0, longestCorrect: lc, transfers: (f.transfers||[]).length, transferLongestCorrect: tlc };"
        "});"
        "console.log(JSON.stringify(out));"
    )
    proc = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT / "webapp", capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return {"error": proc.stderr.strip()}
    rows = json.loads(proc.stdout)
    return {row["id"]: row for row in rows}


def check_passages():
    """확인용 새 글 192편 (data/curriculum_2022/check_passages)."""
    result = {}
    for grade in range(1, 7):
        chars, subjects, options, kinds = [], collections.Counter(), collections.Counter(), collections.Counter()
        for path in sorted(glob.glob(str(ROOT / f"data/curriculum_2022/check_passages/g{grade}_*.json"))):
            for passage in json.loads(Path(path).read_text(encoding="utf-8"))["passages"]:
                chars.append(metrics([p["text"] for p in passage["paragraphs"]])[0])
                subjects[subject(passage.get("subject", ""))] += 1
                for item in passage["items"]:
                    kinds[item.get("responseKind")] += 1
                    if item.get("options"):
                        options[len(item["options"])] += 1
        result[grade] = {"passages": len(chars), "chars": spread(chars) | {"standardPolicy": LENGTH[grade][1]},
                         "belowStandardPolicy": sum(1 for c in chars if c < LENGTH[grade][1][0]),
                         "subjects": dict(subjects), "itemKinds": dict(kinds), "optionCounts": dict(options)}
    return result


def korean_bank():
    """국어 원고 은행 V2 (data/content_authoring/*/sets.json)."""
    chars = collections.defaultdict(list)
    kinds = collections.defaultdict(collections.Counter)
    sets = collections.Counter()
    for path in sorted(glob.glob(str(ROOT / "data/content_authoring/*/sets.json"))):
        for item in json.loads(Path(path).read_text(encoding="utf-8"))["sets"]:
            grade = item["grade"]
            sets[grade] += 1
            # 매체 세트는 읽을 글이 자료판·표·그래프에 있으므로 그 글자도 더한다.
            panels = [m.get("accessibleDescription", "") for m in (item.get("mediaPanels") or []) + (item.get("graphs") or [])]
            panels += [json.dumps([t.get("headers"), t.get("rows")], ensure_ascii=False) for t in item.get("tables") or []]
            chars[(item.get("track"), grade)].append(metrics([p["text"] for p in item.get("paragraphs", [])] + panels)[0])
            for question in item.get("questions", []):
                kinds[grade][question.get("kind")] += 1
    tracks = sorted({track for track, _ in chars if track})
    return {
        "sets": dict(sets),
        "medianCharsByTrack": {t: [int(statistics.median(chars[(t, g)])) for g in range(1, 7) if chars[(t, g)]] for t in tracks},
        "maxCharsByTrack": {t: [max(chars[(t, g)]) for g in range(1, 7) if chars[(t, g)]] for t in tracks},
        "questionKinds": {g: dict(kinds[g]) for g in sorted(kinds)},
    }


def legacy_slots():
    """초기 132슬롯 (data/item_bank). 설명문 96만 센다."""
    result = {}
    for grade in range(1, 7):
        bank = load(f"data/item_bank/g{grade}_item_bank.json")
        chars, published = [], 0
        for slot in bank["expository_slots"]:
            paragraphs = [re.sub("<[^>]+>", "", p if isinstance(p, str) else json.dumps(p, ensure_ascii=False))
                          for p in slot["real_csat_test"].get("paragraphs", [])]
            chars.append(metrics(paragraphs)[0])
            published += slot.get("status") == "published"
        result[grade] = {"slots": len(chars), "chars": spread(chars) | {"standardPolicy": LENGTH[grade][1]},
                         "belowStandardPolicy": sum(1 for c in chars if c < LENGTH[grade][1][0]), "markedPublished": published}
    return result


def main():
    report = {"asOf": "2026-12-25", "note": "자동으로 센 값. 학년 적합 판정이 아니다.",
              "revisedLessons": revised_lessons(), "mockExams": mock_exams(),
              "assessmentTasks": assessment_tasks(), "checkPassages": check_passages(),
              "koreanBank": korean_bank(), "legacySlots": legacy_slots()}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for grade, row in report["revisedLessons"].items():
        print(f"정규 수업 {grade}학년({row['lessons']}편): 기준글 {row['chars']['standard']['median']}자, "
              f"핵심어 정책 미달 {row['keyTerms']['belowPolicy']}/{row['lessons']}, "
              f"정답이 가장 긴 선지 {row['correctOptionIsLongest']}/{row['choiceItems']}, "
              f"쓰기 목표 중 쓰기 과제 있음 {row['writingGoalLessonsWithWritingTask']}/{row['writingGoalLessons']}, "
              f"대표목표 누락 {len(row['missingGoalActionLessons'])}편")
    print(f"모의고사: {len(report['mockExams'])}회")
    print(f"저장: {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
