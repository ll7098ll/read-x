#!/usr/bin/env node
// coverFor(text, title)로 교과 설명문 144편이 모두 기본 표지가 아닌 소재 표지를 받는지 확인한다.
// 표지 대응표는 src/ui/art-extra.tsx의 coverKeywordsExtra(// cover-keywords:start ~ end)에서 읽는다.
// art.tsx가 같은 폴더에 있으면(합친 뒤) 그 objectRules를 뒤에 이어 붙여 앱과 같은 순서로 본다.
//   node scripts/check-cover-coverage.mjs [--base 경로/art.tsx] [--list]
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const args = process.argv.slice(2);
const list = args.includes("--list");
const baseArg = args.includes("--base") ? args[args.indexOf("--base") + 1] : null;

function readRules(file, pattern) {
  const src = readFileSync(file, "utf8");
  const m = src.match(pattern);
  if (!m) throw new Error(`대응표를 찾지 못함: ${file}`);
  const body = m[1].replace(/\/\/[^\n]*/g, "");
  return Function(`"use strict"; return [${body}];`)();
}

const extraFile = resolve(here, "..", "src", "ui", "art-extra.tsx");
const rules = readRules(extraFile, /\/\/ cover-keywords:start[\s\S]*?=\s*\[([\s\S]*?)\];\s*\/\/ cover-keywords:end/);
const baseFile = baseArg ? resolve(baseArg) : resolve(here, "..", "src", "ui", "art.tsx");
let baseUsed = null;
if (existsSync(baseFile)) {
  rules.push(...readRules(baseFile, /const objectRules[^=]*=\s*\[([\s\S]*?)\];/));
  baseUsed = baseFile;
}

const corpus = JSON.parse(readFileSync(resolve(root, "data", "curriculum_2022", "passage_corpus.json"), "utf8")).passages;
const pick = text => rules.find(([re]) => re.test(text))?.[1] ?? null;

let titleHit = 0, joinedHit = 0, proposedHit = 0;
const misses = [], drift = [], tally = {};
for (const p of corpus) {
  const context = `${p.subject} ${(p.conceptNames || []).join(" ")}`;
  const byTitle = pick(p.title);
  const text = `${context} ${p.title}`;
  // 새 coverFor(text, title): 제목 먼저, 제목에 없으면 text 전체
  const proposed = byTitle ?? pick(text);
  // 예전 coverFor(text): "교과 개념 제목"을 이어 붙여 한 번에 찾는다(title을 안 넘기는 호출도 이렇게 동작)
  const joined = pick(text);
  if (byTitle) titleHit++;
  if (proposed) proposedHit++;
  if (joined) joinedHit++;
  if (!proposed) misses.push(p);
  if (proposed && joined && proposed !== joined) drift.push(`${p.title} — 제목: ${proposed}, title 없이: ${joined}`);
  tally[proposed || "(기본)"] = (tally[proposed || "(기본)"] || 0) + 1;
  if (list) console.log(`${(proposed || "-").padEnd(13)} ${p.title}`);
}

console.log(`대응표: art-extra.tsx ${baseUsed ? `+ ${baseUsed}` : "(art.tsx 없음: 추가 대응표만)"}`);
console.log(`제목만으로 소재 표지: ${titleHit}/${corpus.length}`);
console.log(`coverFor(text, title) — 제목 먼저 — 로 소재 표지: ${proposedHit}/${corpus.length}`);
console.log(`참고: title 없이 coverFor(text)로 찾을 때 소재 표지: ${joinedHit}/${corpus.length}`);
console.log(`쓰인 오브제 ${Object.keys(tally).length}종: ${Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ")}`);
if (drift.length) console.log(`참고: title을 넘기지 않으면 오브제가 달라지는 글 ${drift.length}편:\n  ${drift.join("\n  ")}`);
if (misses.length) {
  console.log(`기본 표지로 떨어진 글 ${misses.length}편:\n  ${misses.map(p => `${p.subject} | ${p.title}`).join("\n  ")}`);
  process.exit(1);
}
