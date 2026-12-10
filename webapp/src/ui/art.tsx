import React from "react";

/** 표지 오브제와 상황 그림. 모두 직접 그린 SVG이고 한 가지 화풍(부드러운 입체, 둥근 형태)을 쓴다. */

/** 교과 6종. integrated는 1·2학년 통합교과(바른 생활·슬기로운 생활·즐거운 생활)다. */
export type Subject = "science" | "social" | "math" | "art" | "lang" | "integrated";
export type ObjectKey = "beaker" | "planet" | "sprout" | "thermometer" | "globe" | "pie" | "book" | "landmark" | "shield" | "bars" | "ruler" | "blocks" | "speaker" | "sun" | "paw";

/** 오브제들이 함께 쓰는 색 정의. 앱에 한 번만 둔다. */
export function ArtDefs() {
  const radial = (id: string, a: string, b: string) => <radialGradient id={id} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></radialGradient>;
  return <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
    <defs>
      {radial("art-blue", "#A9C0FF", "#3157D5")}
      {radial("art-peach", "#FFDCC7", "#F08A5D")}
      {radial("art-green", "#BDEFD2", "#2FA36B")}
      {radial("art-butter", "#FFF3C4", "#F2B92F")}
      {radial("art-lilac", "#E7E0FF", "#8B74E0")}
      {radial("art-red", "#FFC9C9", "#E5484D")}
      <linearGradient id="art-liquid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8FAAFF" /><stop offset="1" stopColor="#3157D5" /></linearGradient>
      <linearGradient id="art-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity=".96" /><stop offset=".5" stopColor="#fff" stopOpacity=".5" /><stop offset="1" stopColor="#fff" stopOpacity=".85" /></linearGradient>
      <linearGradient id="art-white" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#DEE5F2" /></linearGradient>
      <clipPath id="art-globe-clip"><circle cx="76" cy="74" r="42" /></clipPath>
    </defs>
  </svg>;
}

const Ground = ({ rx = 46 }: { rx?: number }) => <ellipse cx="80" cy="146" rx={rx} ry="7" fill="#141C2B" opacity=".12" />;

const objects: Record<ObjectKey, React.ReactNode> = {
  sun: <>
    <Ground rx={44} />
    <g stroke="#F2B92F" strokeWidth="8" strokeLinecap="round">
      <path d="M80 12v12M80 124v12M18 74h12M130 74h12M36 30l9 9M115 109l9 9M124 30l-9 9M45 109l-9 9" />
    </g>
    <circle cx="80" cy="74" r="38" fill="url(#art-butter)" />
    <path d="M56 58c8-10 22-14 34-10" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".7" />
    <path d="M92 92a36 20 0 0 1 52 6 14 14 0 0 1-6 26H96a17 17 0 0 1-4-32z" fill="url(#art-white)" />
  </>,
  paw: <>
    <Ground rx={44} />
    <ellipse cx="80" cy="98" rx="34" ry="30" fill="url(#art-peach)" />
    <ellipse cx="38" cy="66" rx="14" ry="17" fill="url(#art-peach)" transform="rotate(-18 38 66)" />
    <ellipse cx="64" cy="40" rx="14" ry="18" fill="url(#art-peach)" transform="rotate(-6 64 40)" />
    <ellipse cx="98" cy="40" rx="14" ry="18" fill="url(#art-peach)" transform="rotate(6 98 40)" />
    <ellipse cx="123" cy="66" rx="14" ry="17" fill="url(#art-peach)" transform="rotate(18 123 66)" />
    <path d="M60 86c6-8 16-11 26-8" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".6" />
  </>,
  bars: <>
    <Ground rx={50} />
    <rect x="30" y="84" width="28" height="58" rx="10" fill="url(#art-butter)" />
    <rect x="66" y="48" width="28" height="94" rx="10" fill="url(#art-green)" />
    <rect x="102" y="66" width="28" height="76" rx="10" fill="url(#art-blue)" />
    <rect x="36" y="92" width="6" height="26" rx="3" fill="#fff" opacity=".6" />
    <rect x="72" y="56" width="6" height="40" rx="3" fill="#fff" opacity=".55" />
    <rect x="108" y="74" width="6" height="32" rx="3" fill="#fff" opacity=".5" />
    <path d="M24 62h112" stroke="#202D40" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 11" opacity=".55" />
    <circle cx="80" cy="26" r="9" fill="url(#art-peach)" />
  </>,
  ruler: <>
    <Ground rx={52} />
    <g transform="rotate(-24 80 84)">
      <rect x="14" y="62" width="132" height="44" rx="12" fill="url(#art-butter)" />
      <rect x="20" y="66" width="120" height="7" rx="3.5" fill="#fff" opacity=".55" />
      <path d="M34 106V90M52 106v-9M70 106V90M88 106v-9M106 106V90M124 106v-9" stroke="#8A5A00" strokeWidth="4" strokeLinecap="round" />
    </g>
    <g transform="rotate(18 112 54)">
      <rect x="104" y="20" width="16" height="62" rx="5" fill="url(#art-blue)" />
      <path d="M104 82h16l-8 16z" fill="#F7D9B8" />
      <path d="M109 92h6l-3 6z" fill="#202D40" />
      <rect x="104" y="20" width="16" height="12" rx="5" fill="#F08A5D" />
    </g>
  </>,
  blocks: <>
    <Ground rx={52} />
    <rect x="26" y="88" width="52" height="52" rx="14" fill="url(#art-blue)" />
    <rect x="84" y="88" width="52" height="52" rx="14" fill="url(#art-peach)" />
    <rect x="54" y="32" width="52" height="52" rx="14" fill="url(#art-green)" />
    <rect x="34" y="96" width="22" height="6" rx="3" fill="#fff" opacity=".55" />
    <rect x="92" y="96" width="22" height="6" rx="3" fill="#fff" opacity=".55" />
    <rect x="62" y="40" width="22" height="6" rx="3" fill="#fff" opacity=".55" />
    <circle cx="80" cy="60" r="9" fill="#fff" opacity=".9" />
    <path d="M44 122l8-14 8 14z" fill="#fff" opacity=".9" />
    <rect x="102" y="108" width="16" height="16" rx="4" fill="#fff" opacity=".9" />
  </>,
  speaker: <>
    <Ground rx={40} />
    <path d="M108 52c10 8 10 44 0 52M122 40c18 16 18 60 0 76" fill="none" stroke="#8B74E0" strokeWidth="7" strokeLinecap="round" opacity=".75" />
    <path d="M30 62h24l34-26a6 6 0 0 1 10 5v74a6 6 0 0 1-10 5L54 94H30a8 8 0 0 1-8-8V70a8 8 0 0 1 8-8z" fill="url(#art-lilac)" />
    <rect x="22" y="62" width="34" height="32" rx="8" fill="#6F58CF" />
    <rect x="28" y="68" width="6" height="14" rx="3" fill="#fff" opacity=".5" />
    <path d="M66 58l20-15" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".6" />
  </>,
  beaker: <>
    <Ground rx={48} />
    <rect x="38" y="26" width="88" height="114" rx="24" fill="url(#art-glass)" />
    <path d="M43 76h78v40a20 20 0 0 1-20 20H63a20 20 0 0 1-20-20z" fill="url(#art-liquid)" />
    <ellipse cx="82" cy="76" rx="39" ry="7" fill="#B9CBFF" />
    <rect x="56" y="90" width="21" height="21" rx="6" fill="#fff" transform="rotate(-14 66 100)" />
    <rect x="86" y="100" width="18" height="18" rx="5" fill="#fff" opacity=".85" transform="rotate(12 95 109)" />
    <rect x="74" y="46" width="19" height="19" rx="6" fill="#fff" transform="rotate(20 83 55)" />
    <rect x="47" y="38" width="7" height="70" rx="3.5" fill="#fff" opacity=".85" />
    <ellipse cx="82" cy="30" rx="41" ry="7" fill="none" stroke="#fff" strokeWidth="5" />
  </>,
  planet: <>
    <Ground rx={40} />
    <g transform="rotate(-18 80 78)"><ellipse cx="80" cy="78" rx="62" ry="16" fill="none" stroke="#fff" strokeWidth="7" /></g>
    <circle cx="80" cy="78" r="40" fill="url(#art-peach)" />
    <path d="M48 66c14 6 40 6 60-2" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".45" />
    <path d="M46 88c16 8 46 8 66-2" fill="none" stroke="#C7603A" strokeWidth="5" strokeLinecap="round" opacity=".3" />
    <g transform="rotate(-18 80 78)"><path d="M18 78a62 16 0 0 0 124 0" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" /></g>
    <circle cx="128" cy="34" r="10" fill="url(#art-butter)" />
  </>,
  sprout: <>
    <Ground rx={42} />
    <path d="M80 92V54" stroke="#2FA36B" strokeWidth="7" strokeLinecap="round" />
    <path d="M80 64C58 64 44 50 42 28c22 0 38 12 38 36z" fill="url(#art-green)" />
    <path d="M80 54c0-22 14-36 38-38 0 24-14 38-38 38z" fill="#7FDBA8" />
    <path d="M50 96h60l-7 38a10 10 0 0 1-10 8H67a10 10 0 0 1-10-8z" fill="url(#art-peach)" />
    <rect x="42" y="84" width="76" height="18" rx="9" fill="#F7B291" />
    <rect x="50" y="88" width="30" height="5" rx="2.5" fill="#fff" opacity=".5" />
  </>,
  thermometer: <>
    <Ground rx={34} />
    <path d="M104 40h12M104 58h8M104 76h12M104 94h8" stroke="#8490A3" strokeWidth="4" strokeLinecap="round" />
    <rect x="64" y="14" width="32" height="104" rx="16" fill="url(#art-white)" />
    <circle cx="80" cy="116" r="26" fill="url(#art-white)" />
    <rect x="73" y="50" width="14" height="66" rx="7" fill="#E5484D" />
    <circle cx="80" cy="116" r="18" fill="url(#art-red)" />
    <rect x="70" y="22" width="5" height="40" rx="2.5" fill="#fff" />
  </>,
  globe: <>
    <Ground rx={36} />
    <rect x="56" y="134" width="48" height="9" rx="4.5" fill="#46536A" />
    <rect x="76" y="118" width="8" height="18" fill="#8490A3" />
    <path d="M112 34a52 52 0 0 1-32 90" fill="none" stroke="#8490A3" strokeWidth="6" strokeLinecap="round" />
    <circle cx="76" cy="74" r="42" fill="url(#art-blue)" />
    <g clipPath="url(#art-globe-clip)" fill="url(#art-green)">
      <path d="M46 48c12-10 30-6 34 6s-8 18-18 22-26-14-16-28z" />
      <path d="M84 80c12-4 28 4 26 16s-16 20-26 14-10-26 0-30z" />
      <path d="M30 86c8-2 14 6 12 14s-10 10-16 6z" />
    </g>
    <ellipse cx="60" cy="52" rx="14" ry="8" fill="#fff" opacity=".35" transform="rotate(-30 60 52)" />
  </>,
  pie: <>
    <Ground rx={46} />
    <circle cx="76" cy="86" r="48" fill="url(#art-butter)" />
    <path d="M76 86V38M76 86l-41 24M76 86l41 24" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
    <path d="M90 70V22a48 48 0 0 1 48 48z" fill="url(#art-green)" />
    <ellipse cx="56" cy="62" rx="12" ry="7" fill="#fff" opacity=".4" transform="rotate(-35 56 62)" />
  </>,
  book: <>
    <Ground rx={52} />
    <rect x="28" y="104" width="104" height="30" rx="9" fill="url(#art-lilac)" />
    <rect x="38" y="110" width="90" height="18" rx="4" fill="#fff" />
    <g transform="rotate(-7 80 84)">
      <rect x="32" y="68" width="98" height="32" rx="9" fill="url(#art-blue)" />
      <rect x="42" y="74" width="84" height="20" rx="4" fill="#fff" />
      <path d="M100 68v30l8-7 8 7V68z" fill="#E5484D" />
    </g>
    <g transform="rotate(5 80 46)">
      <rect x="44" y="34" width="76" height="26" rx="8" fill="url(#art-butter)" />
      <rect x="52" y="39" width="64" height="16" rx="4" fill="#fff" />
    </g>
  </>,
  landmark: <>
    <Ground rx={52} />
    <rect x="34" y="130" width="92" height="12" rx="4" fill="#8B74E0" />
    <rect x="50" y="106" width="60" height="24" rx="3" fill="url(#art-white)" />
    <path d="M36 106l11-13h66l11 13z" fill="url(#art-lilac)" />
    <rect x="58" y="74" width="44" height="19" rx="3" fill="url(#art-white)" />
    <path d="M45 74l10-12h50l10 12z" fill="url(#art-lilac)" />
    <rect x="65" y="46" width="30" height="16" rx="3" fill="url(#art-white)" />
    <path d="M53 46l9-11h36l9 11z" fill="url(#art-lilac)" />
    <rect x="77" y="18" width="6" height="18" rx="3" fill="#F2B92F" />
    <circle cx="80" cy="16" r="6" fill="url(#art-butter)" />
  </>,
  shield: <>
    <Ground rx={38} />
    <path d="M80 16l46 16v38c0 32-19 56-46 68-27-12-46-36-46-68V32z" fill="url(#art-blue)" />
    <path d="M80 30l32 11v29c0 24-13 42-32 52z" fill="#fff" opacity=".18" />
    <path d="M58 78l15 15 30-32" fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
  </>,
};

export function ObjectArt({ name, title }: { name: ObjectKey; title?: string }) {
  return <svg viewBox="0 0 160 160" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>{objects[name]}</svg>;
}

/*
 * 교과 표기 → 교과 대응표. 수업 자료의 교과 표기(개정 지문의 concept 앞부분, 교과 수업의 curriculum_concept.subject,
 * 교과 지문 서가의 subject)는 '통합(봄/가을 1-1)', '음악 / 국어 (어휘 관계 3-1)', '초4 과학 (식물의 생활) · …'처럼
 * 교과 이름으로 시작한다. 그 첫 교과 이름을 이 표로 바꾼다.
 * - 섞인 표기('사회·과학', '음악 / 국어', '수학(…) / 통합(마을)')는 맨 앞에 적힌 교과를 쓴다.
 * - 앞의 '초4 ' 같은 학년 표시는 떼고 본다.
 * - 긴 이름을 먼저 둔다('통합교과'가 '통합'보다 먼저).
 */
const subjectNames: [string, Subject][] = [
  ["슬기로운 생활", "integrated"], ["바른 생활", "integrated"], ["즐거운 생활", "integrated"], ["통합교과", "integrated"], ["통합", "integrated"],
  ["국어", "lang"], ["수학", "math"], ["과학", "science"], ["사회", "social"], ["도덕", "social"],
  ["실과", "art"], ["음악", "art"], ["미술", "art"], ["체육", "art"],
];
/** 교과 표기로 시작하는 글이면 그 첫 교과를 돌려준다. 교과 표기로 시작하지 않으면 undefined. */
export function subjectOf(text: string): Subject | undefined {
  const head = text.trim().replace(/^초s?ds*/, "");
  return subjectNames.find(([name]) => head.startsWith(name))?.[1];
}
/** 교과 표기에 적힌 교과를 모두 돌려준다(괄호 속 단원 이름은 빼고 본다). 섞인 표기를 셀 때 쓴다. */
export function subjectsNamed(label: string): Subject[] {
  let rest = label.replace(/\([^)]*\)/g, " ");
  const found = new Set<Subject>();
  for (const [name, subject] of subjectNames) if (rest.includes(name)) { found.add(subject); rest = rest.split(name).join(" "); }
  return [...found];
}
/* 교과 표기가 없는 글(과제 이름 등)만 낱말로 짐작한다. 글에서 가장 먼저 나온 교과 낱말을 쓴다. */
const subjectRules: [RegExp, Subject][] = [[/과학/, "science"], [/수학/, "math"], [/슬기로운|통합/, "integrated"], [/사회|도덕|한국사/, "social"], [/실과|미술|음악|예술|체육/, "art"], [/국어|문학/, "lang"]];
const objectRules: [RegExp, ObjectKey][] = [
  [/행성|태양계|우주/, "planet"],
  [/헌법|권리|저작권|인권|출처|안전|신호/, "shield"],
  [/문화유산|석굴암|인쇄|활자|한글|목판|전통|도서관/, "landmark"],
  [/지형|인구|국토|지도|마을|동네|교통|지역|교류/, "globe"],
  [/동물|코끼리|토끼|매미|겨울잠|보호색|먹이/, "paw"],
  [/식물|생물|생태|스마트팜|농업|광합성|미생물|꽃|잎|채소|씨앗/, "sprout"],
  [/온도|단열|보온|열의|기후/, "thermometer"],
  [/용해|용액|지시약|산성|거름|액체|녹는|응결|물방울/, "beaker"],
  [/소리|음악|악기/, "speaker"],
  [/평균|그래프|백분율|비율|· 표| 표가/, "bars"],
  [/눈금|길이|밀리미터|이상과 이하|반올림|어림|수 배열|속력|원주|시계/, "ruler"],
  [/상자|모양|삼각형|분류|도형|단추|블록/, "blocks"],
  [/분수|비례/, "pie"],
  [/하루|아침|계절|여름|겨울|봄|가을|감각/, "sun"],
  [/학교|교실|필통|학용품|이름표|문단|안내/, "book"],
];
const subjectObject: Record<Subject, ObjectKey> = { science: "beaker", math: "pie", social: "globe", art: "sprout", lang: "book", integrated: "sun" };
export const subjectLabel: Record<Subject, string> = { integrated: "통합교과", lang: "국어", math: "수학", social: "사회", science: "과학", art: "실과·예술" };

const findObject = (s: string) => objectRules.find(([re]) => re.test(s))?.[1];
/** 글의 교과와 소재를 보고 표지 색과 오브제를 고른다. 표지가 없는 글이 생기지 않게 항상 값을 돌려준다.
 * 색(교과)은 text 앞의 교과 표기(subjectOf)로 정하고, 표기가 없을 때만 text 속 교과 낱말로 짐작한다. 오브제(소재)는 ① title ② title에 없으면 text 전체 ③ 교과 기본 오브제 순서로 정한다.
 * 교과·개념 이름 속 말보다 글 제목의 소재가 먼저 걸리게 하려는 것이다. title이 없으면 예전과 같다. */
export function coverFor(text: string, title?: string): { subject: Subject; object: ObjectKey } {
  const found = subjectRules.map(([re, s]) => ({ s, at: text.search(re) })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at)[0];
  const subject = subjectOf(text) || found?.s || "lang";
  // 제목에서 찾은 것이 학교·안내 같은 넓은 말(책)뿐이면, 글 전체에서 더 구체적인 소재를 먼저 찾는다.
  const fromTitle = title ? findObject(title) : undefined;
  const object = (fromTitle !== "book" && fromTitle) || findObject(text) || subjectObject[subject];
  return { subject, object };
}

export function Cover({ text, title, className }: { text: string; title?: string; className?: string }) {
  const { subject, object } = coverFor(text, title);
  return <div className={["ui-cover", className].filter(Boolean).join(" ")} data-subject={subject}><ObjectArt name={object} /></div>;
}

/** 빈 서가: 아직 내용이 없는 화면에 쓴다. */
export function SceneShelf() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <rect x="20" y="126" width="200" height="12" rx="6" fill="#D8DEE8" />
    <rect x="44" y="52" width="26" height="74" rx="7" fill="url(#art-blue)" />
    <rect x="50" y="64" width="14" height="6" rx="3" fill="#fff" opacity=".7" />
    <rect x="74" y="66" width="22" height="60" rx="6" fill="url(#art-butter)" />
    <g transform="rotate(14 118 96)"><rect x="104" y="58" width="24" height="70" rx="7" fill="url(#art-peach)" /></g>
    <rect x="146" y="60" width="26" height="66" rx="7" fill="none" stroke="#B4BDCB" strokeWidth="3" strokeDasharray="6 7" />
    <path d="M159 80v20M149 90h20" stroke="#B4BDCB" strokeWidth="3" strokeLinecap="round" />
    <path d="M196 100v26" stroke="#2FA36B" strokeWidth="5" strokeLinecap="round" />
    <path d="M196 108c-12 0-18-8-18-18 12 0 18 8 18 18z" fill="url(#art-green)" />
    <path d="M196 100c0-12 6-20 18-20 0 12-6 20-18 20z" fill="#7FDBA8" />
    <path d="M176 34l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#F2B92F" />
  </svg>;
}

/** 수업을 끝냈을 때의 축하 그림. */
export function SceneDone() {
  return <svg viewBox="0 0 240 180" aria-hidden="true" className="art-done">
    <g className="art-done__confetti">
      <rect x="34" y="40" width="14" height="14" rx="4" fill="#3157D5" transform="rotate(-20 41 47)" />
      <circle cx="198" cy="46" r="8" fill="#F08A5D" />
      <rect x="186" y="118" width="16" height="10" rx="5" fill="#2FA36B" transform="rotate(24 194 123)" />
      <circle cx="46" cy="126" r="6" fill="#F2B92F" />
      <rect x="64" y="20" width="10" height="10" rx="3" fill="#8B74E0" transform="rotate(18 69 25)" />
      <path d="M170 22l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#F2B92F" />
      <path d="M26 84l2.500 6.500 6.500 2.500-6.500 2.500-2.500 6.500-2.500-6.500-6.500-2.500 6.500-2.500z" fill="#3157D5" />
      <path d="M214 82l2.500 6.500 6.500 2.500-6.500 2.500-2.500 6.500-2.500-6.500-6.500-2.500 6.500-2.500z" fill="#2FA36B" />
    </g>
    <ellipse cx="120" cy="166" rx="56" ry="8" fill="#141C2B" opacity=".12" />
    <g className="art-done__badge">
      <rect x="64" y="34" width="112" height="112" rx="32" fill="#DDF58A" />
      <rect x="64" y="34" width="112" height="112" rx="32" fill="url(#art-glass)" opacity=".35" />
      <path d="M94 92l18 18 36-40" fill="none" stroke="#202D40" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </svg>;
}
