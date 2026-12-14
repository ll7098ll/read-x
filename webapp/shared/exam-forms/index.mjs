// 학년별 시범 시험지 묶음. 초5 1회(g5-01)는 ../g5-01.mjs에 있다.
// 순서가 뜻을 가진다: 체험 모드는 학년마다 이 목록의 첫 시험지(1회)를 배정한다.
import g1r1, { standards as g1r1Standards } from './g1-01.mjs';
import g2r1, { standards as g2r1Standards } from './g2-01.mjs';
import g3r1, { standards as g3r1Standards } from './g3-01.mjs';
import g4r1, { standards as g4r1Standards } from './g4-01.mjs';
import g6r1, { standards as g6r1Standards } from './g6-01.mjs';
import g1r2, { standards as g1r2Standards } from './g1-02.mjs';
import g2r2, { standards as g2r2Standards } from './g2-02.mjs';
import g3r2, { standards as g3r2Standards } from './g3-02.mjs';
import g4r2, { standards as g4r2Standards } from './g4-02.mjs';
import g5r2, { standards as g5r2Standards } from './g5-02.mjs';
import g6r2, { standards as g6r2Standards } from './g6-02.mjs';

export const pilotForms = [g1r1, g2r1, g3r1, g4r1, g6r1, g1r2, g2r2, g3r2, g4r2, g5r2, g6r2];

/** 문항별 후보 성취기준. 시험지 규격에는 넣지 않고 검수 자료로만 쓴다. */
export const pilotStandards = {
  [g1r1.id]: g1r1Standards, [g2r1.id]: g2r1Standards, [g3r1.id]: g3r1Standards, [g4r1.id]: g4r1Standards, [g6r1.id]: g6r1Standards,
  [g1r2.id]: g1r2Standards, [g2r2.id]: g2r2Standards, [g3r2.id]: g3r2Standards, [g4r2.id]: g4r2Standards, [g5r2.id]: g5r2Standards, [g6r2.id]: g6r2Standards,
};
