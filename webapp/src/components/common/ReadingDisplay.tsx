import React from "react";
import { Segmented } from "../../ui";
import { usePrefs } from "../../next/shell";
import "../../next/reading.css";

/** 지문 글자 크기 세 단계. 이 기기에만 두는 화면 설정(usePrefs)을 읽기 수업과 함께 쓴다. */
export type TextScale = 0 | 1 | 2;
export const textScales = [1, 1.15, 1.3] as const;
const sizeNames = ["글자 보통", "글자 크게", "글자 아주 크게"];

export function TextSizeControl({ scale, onScale }: { scale: TextScale; onScale: (scale: TextScale) => void }) {
  return <span className="rd-size"><Segmented label="글자 크기" value={String(scale)} onChange={v => onScale(Number(v) as TextScale)}
    options={[13, 16, 19].map((size, i) => ({ value: String(i), label: <span style={{ fontSize: size }} aria-label={sizeNames[i]}>가</span> }))} /></span>;
}

/** 읽는 화면의 글자 크기 조절. 안쪽 글은 `--passage-scale`을 곱해 크기를 정한다. */
export function ReadingDisplay({ children }: { children: React.ReactNode }) {
  const [prefs, update] = usePrefs();
  return <div className="rd-display" data-text-size={["normal", "large", "xlarge"][prefs.scale]}
    style={{ "--passage-scale": textScales[prefs.scale] } as React.CSSProperties}>
    <div className="rd-display__tools no-print">
      <span>글자 크기</span>
      <TextSizeControl scale={prefs.scale} onScale={scale => update({ scale })} />
    </div>
    {children}
  </div>;
}
