// 학년별 시범 시험지 원고 한 편을 검사한다. 사용: node scripts/check-exam-form.mjs shared/exam-forms/g3-01.mjs
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { auditExamForm } from '../server/exam-form-rules.mjs';

const registry = JSON.parse(readFileSync(new URL('../../data/curriculum_2022/achievement_standards.json', import.meta.url)));
const paths = process.argv.slice(2);
if (!paths.length) { console.error('검사할 원고 파일을 적어 주세요.'); process.exit(2); }
let failed = false;
for (const path of paths) {
  const module = await import(pathToFileURL(resolve(path)).href);
  const { issues, warnings, stats } = auditExamForm(module.default, module.standards, registry);
  console.log(`\n${module.default.id} · ${module.default.title}`);
  for (const row of stats.passages ?? []) console.log(`  ${row.id} (${row.domain}) ${row.lines ? row.lines + '행' : row.chars + '자'}`);
  if (stats.answers) console.log(`  정답 위치 ${stats.answers.join('/')} · 정답이 혼자 가장 긴 선지 ${stats.longestCorrect}/${stats.choices} · 기능 ${JSON.stringify(stats.skills)}`);
  for (const warning of warnings) console.log('  확인: ' + warning);
  for (const issue of issues) console.log('  차단: ' + issue);
  console.log(issues.length ? `  → 차단 ${issues.length}건` : '  → 차단 없음');
  failed ||= issues.length > 0;
}
process.exit(failed ? 1 : 0);
