"""확인용 새 글(B·C) 검사기. 1~6학년.

사용: python -I -X utf8 scripts/check_g12_check_passages.py [파일 ...]
차단 오류(BLOCK)가 하나라도 있으면 종료 코드 1. 경고(WARN)는 사람이 판단한다.
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "data" / "curriculum_2022" / "check_passages"
LESSONS = ROOT / "data" / "curriculum_2022" / "revisions"
ADDITIONS = ROOT / "data" / "curriculum_2022" / "additions"
STANDARDS = ROOT / "data" / "curriculum_2022" / "achievement_standards.json"
STANDARDS_MAP = {r["id"]: r for r in json.loads(STANDARDS.read_text(encoding="utf-8"))}
STANDARD_IDS = set(STANDARDS_MAP)
MAX_LONGEST_SHARE = 0.4
# webapp/src/data/readingPolicy.ts 의 기준글 범위
LENGTH = {1: (250, 400), 2: (400, 600), 3: (600, 850), 4: (800, 1100), 5: (1100, 1500), 6: (1400, 1800)}
OPTIONS = {1: 3, 2: 3, 3: 4, 4: 4, 5: 5, 6: 5}
MAX_ITEMS = {1: 5, 2: 5, 3: 5, 4: 6, 5: 6, 6: 6}
SKILLS = {"직접 확인", "정보 연결", "추론", "근거 판단", "적용", "쓰기"}
KINDS = {"choice", "explanation", "writing"}

blocks: list[str] = []
warns: list[str] = []


def block(pid: str, msg: str) -> None:
    blocks.append(f"BLOCK {pid}: {msg}")


def warn(pid: str, msg: str) -> None:
    warns.append(f"WARN  {pid}: {msg}")


def body(p: dict) -> str:
    return " ".join(x["text"] for x in p["paragraphs"])


def ngrams(s: str, n: int = 8) -> set[str]:
    s = "".join(s.split())
    return {s[i : i + n] for i in range(len(s) - n + 1)}


def practice_texts() -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for folder in (LESSONS, ADDITIONS):
        for grade in LENGTH:
            path = folder / f"grade-{grade}.json"
            if not path.exists():
                continue
            for p in json.loads(path.read_text(encoding="utf-8")):
                text = " ".join(x["text"] for layer in p["layers"].values() for x in layer)
                for g in p["goalIds"]:
                    out.setdefault(g, []).append(text)
    return out


def check_passage(p: dict, practice: dict[str, list[str]], seen: set[str]) -> None:
    pid = p.get("id", "?")
    for f in ("id", "version", "grade", "goalId", "purpose", "subject", "title", "paragraphs", "design", "items", "provenance", "review"):
        if f not in p or p[f] in ("", None, []):
            block(pid, f"필수 필드 없음: {f}")
    if blocks and blocks[-1].startswith(f"BLOCK {pid}: 필수"):
        return
    if pid in seen:
        block(pid, "id 중복")
    seen.add(pid)
    kind = "B" if p["purpose"] == "independent_check" else "C" if p["purpose"] == "transfer_check" else None
    if kind is None:
        block(pid, f"purpose 값 오류: {p['purpose']}")
    elif not pid.startswith(f"check:{p['goalId']}:{kind}"):
        block(pid, "id가 goalId·purpose와 맞지 않음")
    if p["review"].get("state") != "draft" or p["review"].get("publication") != "unpublished":
        block(pid, "초안·미게시 상태가 아님")

    para_ids = set()
    texts = {}
    for i, para in enumerate(p["paragraphs"], 1):
        if para.get("id") != f"{pid}:p{i}":
            block(pid, f"문단 id 오류: {para.get('id')}")
        para_ids.add(para.get("id"))
        texts[para.get("id")] = para.get("text", "")
    text = body(p)
    all_prompts = " ".join(q.get("prompt", "") for q in p.get("items") or [])
    codes = p.get("standardIds") or []
    band = str((p["grade"] + 1) // 2 * 2)
    if not codes:
        block(pid, "성취기준 코드(standardIds) 없음")
    for c in codes:
        if c not in STANDARD_IDS:
            block(pid, f"없는 성취기준 코드: {c}")
        else:
            if not c.startswith(band):
                block(pid, f"학년군이 다른 성취기준 코드: {c}")
            for kw in STANDARDS_MAP[c].get("excludedKeywords") or []:
                if kw in text or kw in all_prompts:
                    block(pid, f"성취기준 {c} 배제 내용 '{kw}' 포함")
    lo, hi = LENGTH[p["grade"]]
    n = len(text)
    if not lo <= n <= hi:
        block(pid, f"분량 {n}자 (범위 {lo}~{hi})")
    for bad in ("추후", "TODO", "여기에 그림", "XXX"):
        if bad in text:
            block(pid, f"임시 문구: {bad}")

    # 연습 글(revisions + additions)과 겹침
    mine = ngrams(text)
    for a in practice.get(p["goalId"], []):
        other = ngrams(a)
        if mine and len(mine & other) / len(mine) > 0.15:
            warn(pid, f"연습 글과 8글자 조각 겹침 {len(mine & other) / len(mine):.0%}")

    table_cells = {}
    if p.get("table"):
        t = p["table"]
        for r, row in enumerate(t.get("rows", []), 1):
            if len(row) != len(t.get("columns", [])):
                block(pid, f"표 {r}행 칸 수가 열 수와 다름")
            for c, v in enumerate(row, 1):
                table_cells[f"r{r}c{c}"] = str(v)

    items = p["items"]
    if not 3 <= len(items) <= MAX_ITEMS[p["grade"]]:
        block(pid, f"문항 수 {len(items)} (3~{MAX_ITEMS[p['grade']]})")
    kinds = Counter(q.get("responseKind") for q in items)
    is_writing_goal = "-EXP-W" in p["goalId"]
    if is_writing_goal and kinds["writing"] == 0:
        block(pid, "쓰기 목표인데 writing 문항 없음")
    if not is_writing_goal and (kinds["choice"] < 2 or kinds["explanation"] + kinds["writing"] < 1):
        warn(pid, f"읽기 목표 문항 구성 {dict(kinds)} (선택형 2+ 서술형 1+ 권장)")

    for j, q in enumerate(items, 1):
        qid = q.get("id")
        if qid != f"{pid}:q{j}":
            block(pid, f"문항 id 오류: {qid}")
        if q.get("skill") not in SKILLS:
            block(qid, f"skill 값 오류: {q.get('skill')}")
        rk = q.get("responseKind")
        if rk not in KINDS:
            block(qid, f"responseKind 오류: {rk}")
            continue
        if not q.get("prompt"):
            block(qid, "발문 없음")
        if "hints" in q or "modeling" in q:
            block(qid, "확인 활동에 힌트·시범이 있음")
        if not (q.get("feedback") or {}).get("afterResponse"):
            block(qid, "응답 뒤 풀이 없음")
        if rk == "choice":
            opts = q.get("options") or []
            need = OPTIONS[p["grade"]]
            if len(opts) != need:
                block(qid, f"선지 {len(opts)}개 ({p['grade']}학년은 {need}개)")
            if len(set(opts)) != len(opts):
                block(qid, "같은 선지가 있음")
            ans = q.get("answer")
            if not isinstance(ans, int) or not 0 <= ans < len(opts):
                block(qid, f"정답 인덱스 오류: {ans}")
            reasons = q.get("optionReasons") or []
            if len(reasons) != len(opts):
                block(qid, "optionReasons 수가 선지 수와 다름")
            elif isinstance(ans, int) and 0 <= ans < len(reasons) and reasons[ans].get("tag") != "정답":
                block(qid, "정답 선지의 tag가 '정답'이 아님")
            if opts and isinstance(ans, int) and 0 <= ans < len(opts):
                others = [len(o) for k, o in enumerate(opts) if k != ans]
                if others and len(opts[ans]) > 1.6 * max(others):
                    warn(qid, "정답 선지만 유난히 김")
        else:
            if q.get("options") or q.get("answer", -1) != -1:
                block(qid, "서술·쓰기 문항에 선지나 정답 인덱스가 있음")
            acc = q.get("acceptance") or {}
            for f in ("requiredMeaning", "acceptedExamples", "partial", "notAccepted", "followUpQuestion"):
                if not acc.get(f):
                    block(qid, f"acceptance.{f} 없음")
            if acc.get("notAccepted") and not isinstance(acc["notAccepted"], list):
                block(qid, "acceptance.notAccepted는 배열(list)이어야 함")
            if acc.get("acceptedExamples") and not isinstance(acc["acceptedExamples"], list):
                block(qid, "acceptance.acceptedExamples는 배열(list)이어야 함")
        if rk == "writing":
            rub = q.get("rubric") or []
            if not 2 <= len(rub) <= 3:
                block(qid, f"루브릭 준거 {len(rub)}개 (2~3)")
            for c in rub:
                lv = c.get("levels") or {}
                if set(lv) != {"0", "1", "2"} or len({lv[k] for k in lv}) < 3:
                    block(qid, f"루브릭 '{c.get('criterion')}' 수준 0·1·2가 비었거나 같음")
        ev = q.get("evidence") or []
        if rk != "writing" and not ev:
            block(qid, "근거 없음")
        for e in ev:
            quote = e.get("quote", "")
            if "paragraphId" in e:
                if e["paragraphId"] not in para_ids:
                    block(qid, f"없는 문단 근거: {e['paragraphId']}")
                elif quote not in texts[e["paragraphId"]]:
                    block(qid, f"인용이 문단에 없음: {quote!r}")
            elif "tableCell" in e:
                if table_cells.get(e["tableCell"]) != quote:
                    block(qid, f"표 칸 인용 불일치: {e['tableCell']}")
            else:
                block(qid, "근거 위치 형식 오류")


def main(argv: list[str]) -> int:
    files = [Path(a) for a in argv] or sorted(DIR.glob("*.json"))
    practice = practice_texts()
    seen: set[str] = set()
    all_passages = []
    for f in files:
        data = json.loads(f.read_text(encoding="utf-8"))
        for p in data["passages"]:
            check_passage(p, practice, seen)
            all_passages.append(p)
    # 같은 목표의 B와 C 겹침, 정답 위치 쏠림
    by_goal: dict[str, list[dict]] = {}
    for p in all_passages:
        by_goal.setdefault(p.get("goalId", "?"), []).append(p)
    for g, ps in by_goal.items():
        if len(ps) == 2:
            a, b = (ngrams(body(x)) for x in ps)
            if a and len(a & b) / len(a) > 0.15:
                warn(g, "B와 C의 문구가 많이 겹침")
            if ps[0].get("subject") == ps[1].get("subject"):
                warn(g, "C의 교과가 B와 같음")
    by_grade: dict[int, list[bool]] = {}
    for p in all_passages:
        for q in p.get("items", []):
            opts, ans = q.get("options") or [], q.get("answer")
            if q.get("responseKind") == "choice" and isinstance(ans, int) and 0 <= ans < len(opts):
                longest = all(len(opts[ans]) > len(o) for k, o in enumerate(opts) if k != ans)
                by_grade.setdefault(p["grade"], []).append(longest)
    for g, flags in sorted(by_grade.items()):
        if sum(flags) > MAX_LONGEST_SHARE * len(flags):
            block(f"{g}학년", f"정답이 혼자 가장 긴 선지 {sum(flags)}/{len(flags)} (40% 이하)")
    answers = Counter(q.get("answer") for p in all_passages for q in p.get("items", []) if q.get("responseKind") == "choice")
    print(f"파일 {len(files)}개, 글 {len(all_passages)}편, 문항 {sum(len(p.get('items', [])) for p in all_passages)}개, 선택형 정답 위치 {dict(sorted(answers.items()))}")
    for m in blocks + warns:
        print(m)
    print(f"차단 {len(blocks)}건, 경고 {len(warns)}건")
    return 1 if blocks else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
