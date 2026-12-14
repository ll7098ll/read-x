import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  filterCatalog,
  type CatalogPassage,
} from "../src/components/common/CurriculumLibrary";
import { goalDisplayName } from "../src/data/goalNames";

const corpus = JSON.parse(
  readFileSync("public/curriculum/passages.json", "utf8"),
);
const passages: CatalogPassage[] = corpus.passages;
const baselineRoot = existsSync('content-sources') ? 'content-sources/' : '../';
const baseline = JSON.parse(readFileSync(baselineRoot+'data/curriculum_2022/revisions/baseline-v1.json', 'utf8'));
const revisions = JSON.parse(readFileSync('src/data/corpusLessons.generated.json', 'utf8'));
test("통합 자료실은 원본 144편과 각 편집본의 문항, 서로 다른 짝 지문을 보존한다", () => {
  const added = passages.filter((p) => (p as any).batch === "addition-2026-12-14");
  assert.equal(added.length, 150);
  assert.equal(passages.length, 144 + added.length);
  assert.equal(new Set(passages.map((p) => p.id)).size, passages.length);
  assert.equal(passages.filter((p) => p.origin === "신규 집필").length, 48 + added.length);
  assert.equal(
    passages.reduce((n, p) => n + (p.diagnostic?.items.length || 0), 0),
    baseline.passages.reduce((n: number, p: CatalogPassage) => n + (revisions.find((r: any) => r.sourcePassageId === p.id)?.questions.length ?? p.diagnostic?.items.length ?? 0), 0)
      + added.reduce((n, p) => n + (revisions.find((r: any) => r.sourcePassageId === p.id)?.questions.length ?? 0), 0),
  );
  for (const p of passages.filter((p) => p.pairId)) {
    const pair = passages.filter((x) => x.pairId === p.pairId);
    assert.equal(pair.length, 2);
    assert.deepEqual(pair[0].goalIds, pair[1].goalIds);
    assert.notDeepEqual(pair[0].paragraphs, pair[1].paragraphs);
    assert.ok(pair.every((x) => x.reviewState !== "approved"));
  }
});
test("교과 필터는 복합 교과를 포함하고 학년·활동·본문 검색을 함께 적용한다", () => {
  const science = filterCatalog(passages, "", "", "과학", "all");
  assert.ok(science.some((p) => p.subject !== "과학"));
  assert.ok(science.every((p) => p.subject.includes("과학")));
  const fixture: CatalogPassage[] = [
    { ...passages[0], id: 'match', grade: 3, subject: '수학', diagnostic: { items: [{}] } },
    { ...passages[0], id: 'wrong-grade', grade: 4, subject: '수학', diagnostic: { items: [{}] } },
    { ...passages[0], id: 'wrong-subject', grade: 3, subject: '과학', diagnostic: { items: [{}] } },
    { ...passages[0], id: 'without-activity', grade: 3, subject: '수학', diagnostic: undefined },
  ];
  assert.deepEqual(filterCatalog(fixture, '', '3', '수학', 'activity').map(p => p.id), ['match']);
  const p = passages[0];
  assert.ok(
    filterCatalog(
      passages,
      p.paragraphs[0].slice(0, 15),
      String(p.grade),
      "",
      "all",
    ).some((x) => x.id === p.id),
  );
  assert.equal(
    filterCatalog(passages, "no-such-readx-passage", "", "", "all").length,
    0,
  );
});
test("정규 목표 96개는 전문 용어나 성취기준 코드 없이 학년군에 맞는 이름으로 보인다", () => {
  const codes = ["V1-1","V1-2","V1-3","V1-4","V2-1","V2-2","V2-3","V2-4","V3-1","V3-2","V3-3","W1","W2","W3","W4","W5"];
  for (let grade = 1; grade <= 6; grade++) {
    const shown = codes.map(code => goalDisplayName(`G${grade}-EXP-${code}`, ""));
    assert.equal(new Set(shown.filter(Boolean)).size, 16);
    assert.ok(shown.every(name => !/\[|도해|응집성|형태소|교차 검증/.test(name)));
  }
  assert.notEqual(goalDisplayName("G1-EXP-W5", ""), goalDisplayName("G6-EXP-W5", ""));
  assert.equal(goalDisplayName("COM-01", "원래 이름"), "원래 이름");
  assert.ok(passages.every(p => !p.goalIds.length || goalDisplayName(p.goalIds[0], "")));
});
