import React, { useState } from 'react';
import { Field, TextArea } from '../../ui';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import '../../next/studio.css';

export function GuidedResponse({ title, instruction, template, draftKey }: {
  title: string; instruction: string; template?: string; draftKey?: string;
}) {
  const { responseDrafts, saveResponseDraft } = useCoursewareStore();
  const [preview, setPreview] = useState('');
  const [saveError, setSaveError] = useState(false);
  const value = draftKey ? responseDrafts[draftKey] || '' : preview;
  return <section className="st-widget">
    <h3 className="st-widget__title">{title}</h3>
    <p className="st-widget__lead">{instruction}</p>
    {template && <div className="st-frame"><b>문장 틀</b><p>{template}</p></div>}
    <Field label="내 생각과 근거">
      <TextArea className="st-write" value={value} maxLength={10000} spellCheck={false} placeholder="어디를 보고, 왜 그렇게 생각했는지 적어 보세요."
        onChange={e => {
          if (!draftKey) { setPreview(e.target.value); return; }
          try { saveResponseDraft(draftKey, e.target.value); setSaveError(false); }
          catch { setSaveError(true); }
        }} />
    </Field>
    <p role={saveError ? 'alert' : 'status'} className="st-fine" data-tone={saveError ? 'danger' : undefined}>{saveError ? '기기에 저장하지 못했어요. 작성한 문장을 복사해 보관한 뒤 저장 공간을 확인해 주세요.' : draftKey ? '이 기기의 체험용 초안으로 보관합니다. 교사에게 제출된 답안은 아닙니다.' : '미리보기 답안입니다.'} 서술한 내용은 교사의 확인이 필요해요.</p>
  </section>;
}
