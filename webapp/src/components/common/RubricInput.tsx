import React from "react";
import { Field, Select } from "../../ui";
import { rubricCriteria, rubricMax, validRubric } from "../../../shared/report-metrics.mjs";

/** 설명 4기준 0~2점 입력(계획 4-4). 값은 기준마다 숫자 또는 null(아직 안 매김). */
export type RubricDraft = (number | null)[];
export const blankRubric = (): RubricDraft => rubricCriteria.map(() => null);
export const rubricReady = (draft: RubricDraft): draft is number[] => validRubric(draft);

export function RubricInput({ value, onChange, label = "설명 4기준" }: { value: RubricDraft; onChange: (next: RubricDraft) => void; label?: string }) {
  const total = rubricReady(value) ? value.reduce((a, b) => a + b, 0) : null;
  return <fieldset className="ui-rubric">
    <legend>{label}{total != null && <span className="ui-rubric__total"> · {total}/{rubricMax}점</span>}</legend>
    <div className="ui-form__row">
      {rubricCriteria.map((c, i) => <Field key={c.name} label={c.name}>
        <Select aria-label={`${label} ${c.name}`} value={value[i] == null ? "" : String(value[i])}
          onChange={e => onChange(value.map((v, j) => j === i ? (e.target.value === "" ? null : Number(e.target.value)) : v))}>
          <option value="">점수 선택</option>
          {c.levels.map((text, score) => <option key={score} value={score}>{score}점 · {text}</option>)}
        </Select>
      </Field>)}
    </div>
  </fieldset>;
}
