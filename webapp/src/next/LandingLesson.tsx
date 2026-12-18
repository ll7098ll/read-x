import React, { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Chip, ScreenPreview, Segmented, Stages, TextArea, type Band, type StageState } from "../ui";
import { Passage } from "./learningParts";
import { lessonCloseLabel, lessonStageLabels } from "../../shared/thinking-process.mjs";

/**
 * 첫 화면의 '수업 한 편 들여다보기': 읽기 수업 화면 한 장(가상 자료)을 크게 보여 주고 다섯 부분을 번호로 짚는다.
 * 미리보기 안쪽은 inert라, 번호와 강조 테두리는 바깥에 겹친 층에 퍼센트 위치로 그린다.
 * 위치는 안쪽에서 data-part가 붙은 부분을 재서 정하므로 학년군을 바꿔 글자 크기가 달라져도 따라간다.
 */

const parts = [
  { title: "지문", text: "문단마다 번호가 붙어 있어 ‘몇째 문단’으로 근거를 가리킬 수 있습니다. 글자 크기는 아이가 직접 키울 수 있고, 학년군에 따라 기본 크기와 줄 간격이 달라집니다." },
  { title: "단서 표시", text: "아이는 답의 근거가 되는 문장을 직접 눌러 표시합니다. 표시한 곳은 노란색으로 남아, 선생님이 아이가 어디를 보고 판단했는지 확인할 수 있습니다." },
  { title: "생각 시범", text: "선생님이 생각하는 과정을 말로 보여 주는 사고구술입니다. 어디를 보고 왜 그렇게 판단했는지를 먼저 보여 준 뒤 아이가 따라 하게 합니다." },
  { title: "도해 정리", text: "찾은 내용을 원인과 결과, 차례, 비교 같은 틀에 옮겨 적어 글의 짜임을 한눈에 정리합니다." },
  { title: "내 말로 쓰기", text: "마지막으로 찾은 근거를 바탕으로 자기 말로 한두 문장을 씁니다. 이 문장이 선생님 피드백과 가정 리포트로 이어집니다." },
];

const bands: { value: Band; label: string }[] = [
  { value: "12", label: "초1–2" },
  { value: "34", label: "초3–4" },
  { value: "56", label: "초5–6" },
];
/* 학년군마다 글의 길이와 밀도가 다르다(가상 자료). */
const texts: Record<Band, { title: string; paragraphs: React.ReactNode[]; diagram: [string, string]; write: string }> = {
  "12": {
    title: "비 오는 날",
    paragraphs: [
      "아침부터 비가 내렸어요.",
      <span><mark className="lp-ls__evidence" data-part="2">운동장이 물웅덩이로 가득했어요.</mark> <span className="lp-ls__cue">그래서</span> 우리는 교실에서 놀았어요.</span>,
    ],
    diagram: ["운동장에 물이 가득함", "교실에서 놂"],
    write: "운동장에 물이 가득해서 교실에서 놀았어요.",
  },
  "34": {
    title: "물의 여행",
    paragraphs: [
      "햇볕을 받은 바닷물은 수증기가 되어 하늘로 올라가요.",
      <span><mark className="lp-ls__evidence" data-part="2">하늘 높이 올라간 수증기는 차가워져서 작은 물방울이 돼요.</mark> <span className="lp-ls__cue">그래서</span> 구름이 생겨요.</span>,
      "구름 속 물방울이 커지면 비가 되어 다시 땅으로 내려와요.",
    ],
    diagram: ["수증기가 차가워져 물방울이 됨", "구름이 생김"],
    write: "수증기가 높은 곳에서 차가워져 물방울이 되었기 때문에 구름이 생겨요.",
  },
  "56": {
    title: "도시의 열섬 현상",
    paragraphs: [
      "도시는 주변 지역보다 기온이 높은 경우가 많아요. 이를 열섬 현상이라고 해요.",
      <span>도시에는 아스팔트와 콘크리트가 많아 낮 동안 열을 많이 흡수해요. <mark className="lp-ls__evidence" data-part="2">이렇게 저장된 열은 밤에도 천천히 빠져나가요.</mark> <span className="lp-ls__cue">그래서</span> 도시는 밤에도 쉽게 식지 않아요.</span>,
      "또 자동차와 건물의 냉난방 기기에서 나오는 열도 도시의 기온을 높여요.",
      "나무와 물이 많은 공원은 열을 식혀 주기 때문에 열섬 현상을 줄이는 데 도움이 돼요.",
    ],
    diagram: ["낮에 저장된 열이 밤에 천천히 빠져나감", "도시가 밤에도 쉽게 식지 않음"],
    write: "도시의 바닥이 낮에 저장한 열을 밤에 천천히 내보내서 밤에도 덥다.",
  },
};

const W = 960, H = 560;
function LessonScreen({ band }: { band: Band }) {
  const t = texts[band];
  const steps = [...lessonStageLabels, lessonCloseLabel].map((label, i) => ({ label, state: (i === 0 ? "done" : i === 1 ? "now" : "todo") as StageState }));
  return <div className="lp-ls" data-band={band}>
    <div className="lp-ls__bar">
      <strong>{t.title}</strong>
      <Stages label="수업 네 단계" steps={steps} />
      <span className="lp-ls__size"><b>가</b><b>가</b><b>가</b></span>
    </div>
    <div className="lp-ls__body">
      <div data-part="1"><Passage paragraphs={t.paragraphs} /></div>
      <div className="lp-ls__side">
        <div className="lp-ls__think" data-part="3">
          <Avatar name="선생님" size="sm" tone="lilac" />
          <p><b>선생님은 이렇게 생각해요</b>‘그래서’가 보이면 앞 문장으로 돌아가 까닭을 찾아요. 바로 앞 문장에 까닭이 있네요.</p>
        </div>
        <div className="lp-ls__diagram" data-part="4">
          <div><Chip tone="warn">원인</Chip><p>{t.diagram[0]}</p></div>
          <span aria-hidden="true">→</span>
          <div><Chip tone="action">결과</Chip><p>{t.diagram[1]}</p></div>
        </div>
        <div className="lp-ls__write" data-part="5">
          <b>내 말로 써 봐요</b>
          <TextArea key={band} rows={3} defaultValue={t.write} aria-label="내 말로 쓰기" />
        </div>
      </div>
    </div>
  </div>;
}

type Box = { left: number; top: number; width: number; height: number };
/** 미리보기 안쪽에서 data-part 부분의 위치를 화면 크기에 대한 퍼센트로 잰다. */
function usePartBoxes(wrap: React.RefObject<HTMLElement>, key: string) {
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const last = useRef("");
  const measure = useCallback(() => {
    const screen = wrap.current?.querySelector<HTMLElement>(".ui-preview__screen");
    if (!screen) return false;
    const s = screen.getBoundingClientRect();
    if (!s.width) return false;
    const next: Record<string, Box> = {};
    screen.querySelectorAll<HTMLElement>("[data-part]").forEach(el => {
      const r = el.getBoundingClientRect();
      next[el.dataset.part!] = { left: (r.left - s.left) / s.width * 100, top: (r.top - s.top) / s.height * 100, width: r.width / s.width * 100, height: r.height / s.height * 100 };
    });
    const json = JSON.stringify(next);
    if (json !== last.current) { last.current = json; setBoxes(next); }
    return true;
  }, [wrap]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let frame = requestAnimationFrame(function tick() { if (!measure()) frame = requestAnimationFrame(tick); });
    // 겹친 층(번호·테두리)의 바뀜은 무시한다. 그것까지 보면 재고 그리기를 끝없이 되풀이한다.
    const mo = new MutationObserver(list => { if (list.some(m => !(m.target as Element).closest?.(".ui-preview__overlay"))) measure(); });
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    return () => { cancelAnimationFrame(frame); mo.disconnect(); };
  }, [measure, key]);
  return boxes;
}

export function LessonAnatomy() {
  const [band, setBand] = useState<Band>("34");
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const boxes = usePartBoxes(wrap, band);
  const pct = (b: Box) => ({ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` });
  const overlay = <>
    {parts.map((p, i) => {
      const b = boxes[String(i + 1)];
      if (!b) return null;
      return <React.Fragment key={p.title}>
        {active === i && <span className="lp-ls__ring" style={pct(b)} aria-hidden="true" />}
        {/* 단서(글 속 표시)의 번호는 글 위에 얹지 않고 지문 왼쪽 끝에 둔다. */}
        {/* 같은 일을 하는 옆 목록 버튼이 있으므로 번호는 마우스용으로만 두고 키보드·화면 읽기에서는 뺀다. */}
        <button type="button" className="lp-ls__pin num" tabIndex={-1} aria-hidden="true" style={{ left: `${i === 1 && boxes["1"] ? boxes["1"].left : b.left}%`, top: `${b.top}%` }}
          aria-pressed={active === i} aria-label={`${i + 1}. ${p.title}`} onClick={() => setActive(i)}>{i + 1}</button>
      </React.Fragment>;
    })}
  </>;
  return <section className="pb-section lp-lesson" id="lesson" aria-labelledby="lesson-title">
    <div className="pb-section__head">
      <div>
        <h2 id="lesson-title" tabIndex={-1}>수업 한 편 들여다보기</h2>
        <p>읽기 수업 화면 한 장에 담긴 다섯 가지를 짚어 봅니다. 번호를 누르면 그 부분이 표시됩니다.</p>
      </div>
      <Segmented label="학년군별 화면" value={band} onChange={v => setBand(v as Band)} options={bands} />
    </div>
    <div className="lp-lesson__grid">
      <div ref={wrap} className="lp-lesson__screen">
        <ScreenPreview width={W} height={H} overlay={overlay}
          description={`예시 화면: ${bands.find(b => b.value === band)!.label} 읽기 수업의 ${lessonStageLabels[1]} 단계. 학년군에 따라 글자 크기와 글의 길이가 달라집니다.`}>
          <LessonScreen band={band} />
        </ScreenPreview>
      </div>
      <ol className="lp-lesson__parts">
        {parts.map((p, i) => <li key={p.title} data-active={active === i || undefined}>
          <button type="button" aria-pressed={active === i} aria-controls="lp-lesson-detail" onClick={() => setActive(i)}>
            <span className="lp-step__num num" aria-hidden="true">{i + 1}</span>{p.title}
          </button>
          {active === i && <p id="lp-lesson-detail">{p.text}</p>}
        </li>)}
      </ol>
    </div>
  </section>;
}
