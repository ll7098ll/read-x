// 사용: node scripts/check-assessment-draft.mjs <학년> [--part a|b]
// --part a: 진단 + words·evidence·connect, --part b: interpret·evaluate·integrate 지적만 보인다(학년 전체 지적은 둘 다).
// server/assessment-2026-12/grade-<학년>.mjs 원고를 개정 규칙으로 검사한다.
import { readFileSync } from 'node:fs';
import { legacyCourseLessonIds as courseLessonIds } from '../shared/learning-config.mjs'; // 원고의 goal은 g16-course-4 당시 배치 기준
import { auditAuthoredGrade, courseGoalsFor } from '../server/assessment-authoring-rules.mjs';
const grade = Number(process.argv[2]);
if (![1, 2, 3, 4, 5, 6].includes(grade)) { console.error('학년(1~6)을 주세요.'); process.exit(2); }
const here = new URL('..', import.meta.url);
const lessons = JSON.parse(readFileSync(new URL('src/data/corpusLessons.generated.json', here)));
const standards = JSON.parse(readFileSync(new URL('../data/curriculum_2022/achievement_standards.json', here)));
const data = (await import(new URL(`server/assessment-2026-12/grade-${grade}.mjs`, here).href)).default;
const result = auditAuthoredGrade(data, grade, { standards, courseGoals: courseGoalsFor(grade, lessons, courseLessonIds) });
const partArg = process.argv.indexOf('--part'), part = partArg > 0 ? process.argv[partArg + 1] : null;
const mine = m => !part || (part === 'a' ? !/^checks\.(interpret|evaluate|integrate)/.test(m) : !/^(diagnostic|진단|explain|checks\.(words|evidence|connect))/.test(m));
result.issues = result.issues.filter(mine); result.warnings = result.warnings.filter(mine);
for (const w of result.warnings) console.log('경고  ' + w);
for (const i of result.issues) console.log('차단  ' + i);
const c = result.stats.checkChars, dg = result.stats.diagnosticChars;
console.log(`\n${grade}학년: 차단 ${result.issues.length}, 경고 ${result.warnings.length}, 선택형 ${result.stats.mc}, 정답만 가장 긴 선지 ${result.stats.longestCorrect}`);
if (c.length) console.log(`성취 확인 글자 수: 최소 ${Math.min(...c)}, 중앙 ${[...c].sort((a, b) => a - b)[c.length >> 1]}, 최대 ${Math.max(...c)}`);
if (dg.length) console.log(`진단 글자 수: 최소 ${Math.min(...dg)}, 중앙 ${[...dg].sort((a, b) => a - b)[dg.length >> 1]}, 최대 ${Math.max(...dg)}`);
process.exit(result.issues.length ? 1 : 0);
