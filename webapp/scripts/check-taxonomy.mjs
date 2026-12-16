// 꼬리표 검사. 사전 밖 값이 있으면 실패하고, 대응표와 어긋난 배치는 경고로 센다.
// node scripts/check-taxonomy.mjs [--warnings]
import { auditTaxonomy } from '../server/taxonomy-audit.mjs';

const { version, errors, warnings, counts } = auditTaxonomy();
console.log(`꼬리표 검사 ${version}`);
console.log(`- 진단 과제 ${counts.diagnostic}(기본 목표를 쓴 과제 ${counts.diagnosticGoalDefault || 0})`);
console.log(`- 성취 확인 ${counts.check}(목표가 다른 기능인 과제 ${counts.checkGoalOutsideCourse || 0}, 그중 이은 수업 글에서 물려받은 것 ${counts.checkGoalInherited || 0})`);
console.log(`- 정규 수업 ${counts.lesson}편, 문항 ${counts.lessonQuestion}`);
console.log(`- 코스에 이은 수업 ${counts.courseLesson}편(목표가 다른 기능인 글 ${counts.courseLessonOutsideCourse || 0})`);
console.log(`- 모의고사 문항 ${counts.examQuestion}, 자유 문장 목표 ${counts.examFreeGoals}가지`);
if (process.argv.includes('--warnings')) for (const w of warnings) console.log(`  경고 ${w}`);
else if (warnings.length) console.log(`경고 ${warnings.length}건(--warnings로 목록 보기)`);
for (const e of errors) console.error(`  오류 ${e}`);
console.log(errors.length ? `실패: 오류 ${errors.length}건` : '통과: 오류 없음');
process.exitCode = errors.length ? 1 : 0;
