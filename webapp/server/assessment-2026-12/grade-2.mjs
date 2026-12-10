// 2학년 진단(g16-placement-5)·성취 확인(g16-course-4) 원고. a: 진단 + 뜻 익히기·단서 짚기·관계 엮기, b: 의미 풀기·근거 따지기·새롭게 엮기.
import a from './grade-2-a.mjs';
import b from './grade-2-b.mjs';
export default { grade: 2, diagnostic: a.diagnostic, checks: { ...a.checks, ...b.checks } };
