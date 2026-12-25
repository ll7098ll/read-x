// 학년별 시범 시험지를 적는 틀. 결과는 exam-catalog의 validateExamForm이 받는 모양 그대로다.
// 선지와 그 선지의 해설을 한 쌍으로 적어, 선지를 고칠 때 해설이 어긋나지 않게 한다.
export const pilotNotice = '창작 문항 · 교사 검토 전 시범 자료입니다. 공인 진단이나 전국 규준이 아닙니다.';

/** 문항. options는 [선지, 그 선지의 해설] 쌍, evidence는 문단 번호(1부터)나 'table'. */
export const q = (skill, prompt, options, answer, evidence, explanation, scenario) =>
  ({ skill, prompt, options, answer, evidence, explanation, scenario });

/** 지문 묶음. paragraphs의 항목은 글 또는 { label, text }. standards는 후보 성취기준 코드. */
export const passage = (id, domain, goal, title, standards, paragraphs, questions, table) =>
  ({ id, domain, goal, title, standards, paragraphs, questions, table });

/** 새 글 확인. 목표마다 하나. evidence는 text 안에 그대로 있는 문장. table은 선택. */
export const transfer = (goal, title, text, prompt, options, answer, evidence, explanation, table) =>
  table ? { goal, title, text, prompt, options, answer, evidence, explanation, table }
    : { goal, title, text, prompt, options, answer, evidence, explanation };

export function build({ id, grade, title, minutes }, passages, transfers) {
  let number = 0;
  const standards = {};
  const form = {
    id, version: 1, grade, title, durationSec: minutes * 60, editorialNotice: pilotNotice,
    passages: passages.map(p => {
      standards[p.id] = p.standards;
      const paragraphs = p.paragraphs.map((row, i) => typeof row === 'string'
        ? { id: `${p.id}-${i + 1}`, text: row } : { id: `${p.id}-${i + 1}`, text: row.text, label: row.label });
      const table = p.table ? { id: `${p.id}-table`, ...p.table } : undefined;
      const evidenceId = mark => mark === 'table' ? `${p.id}-table` : `${p.id}-${mark}`;
      const built = {
        id: p.id, familyId: `${id}-${p.id}`, title: p.title, domain: p.domain, goal: p.goal, paragraphs,
        questions: p.questions.map(item => {
          number += 1;
          const row = {
            id: `${id}-q${number}`, number, prompt: item.prompt, skill: item.skill,
            options: item.options.map(option => option[0]), answer: item.answer,
            evidence: item.evidence.map(evidenceId), reasons: item.options.map(option => option[1]),
            explanation: item.explanation,
          };
          if (item.scenario) row.scenario = item.scenario;
          return row;
        }),
      };
      if (table) built.table = table;
      return built;
    }),
    transfers: transfers.map((t, i) => {
      const transferId = `${id}-transfer-${i + 1}`;
      const built = {
        goal: t.goal, title: t.title, text: t.text, prompt: t.prompt, options: t.options,
        answer: t.answer, evidence: t.evidence, explanation: t.explanation,
        id: transferId, familyId: `${id}-transfer-family-${i + 1}`,
      };
      if (t.table) built.table = { id: `${transferId}-table`, ...t.table };
      return built;
    }),
  };
  return { form, standards };
}
