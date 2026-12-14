import React from "react";

/**
 * 추가 표지 오브제 33종과 상황 그림 8종. 모두 직접 그린 SVG다.
 * 화풍은 art.tsx와 같다: 160×160 판, 바닥 그림자, 둥근 형태, 공용 그라데이션(art-blue/peach/green/butter/lilac/red/liquid/glass/white), 흰 하이라이트 선.
 *
 * 합치는 방법(art.tsx에 옮길 때):
 * - `ExtraObjectKey`를 `ObjectKey`에 더하고, `objectsExtra`의 항목을 `objects`에 그대로 붙인다.
 * - `ArtDefsExtra`의 그라데이션 4개를 `ArtDefs` 안에 옮긴다(id는 그대로).
 * - `coverKeywordsExtra`를 `objectRules` 앞에 둔다: `const objectRules = [...coverKeywordsExtra, ...기존 objectRules]`.
 * - 이 파일의 `Ground`는 art.tsx의 것과 같으니 지운다.
 * - 교과 '안전'을 더한다(`safetySubject` 참고): `Subject`에 "safety", `subjectRules`의 사회 규칙 **앞에** `[/안전/, "safety"]`,
 *   `subjectObject.safety = "trafficlight"`, `subjectLabel.safety = "안전"`, tokens.css에 `--sub-safety`·`--on-sub-safety`.
 */

export type ExtraObjectKey =
  | "magnet" | "compass" | "droplet" | "cloud" | "rock" | "fossil" | "bulb" | "rocket" | "moon" | "microscope" | "bean" | "leaf" | "ant" | "flower" | "tadpole"
  | "map" | "coin" | "bus" | "letter" | "hanok" | "factory" | "ship" | "yut"
  | "fraction" | "clock" | "triangle" | "gauge"
  | "pencilcase"
  | "trafficlight"
  | "drum" | "palette" | "whistle" | "handshake";

/** art.tsx의 ObjectKey와 같은 값. 합친 뒤에는 ObjectKey를 쓴다. */
type BaseObjectKey = "beaker" | "planet" | "sprout" | "thermometer" | "globe" | "pie" | "book" | "landmark" | "shield" | "bars" | "ruler" | "blocks" | "speaker" | "sun" | "paw";
export type CoverObjectKey = BaseObjectKey | ExtraObjectKey;

/**
 * 교과 '안전' 추가안. 1·2학년 안전한 생활과 통합교과의 안전 단원(예: "통합교과(하루·안전 1-1)")이 사회 대신 이 교과 색을 받는다.
 * 타일 색은 사회(살구)와 구별되는 연분홍, 글자 색은 그 위에서 대비 5.7:1.
 */
export const safetySubject = {
  key: "safety",
  label: "안전",
  rule: /안전/,
  defaultObject: "trafficlight",
  tokens: { "--sub-safety": "#ffdbe0", "--on-sub-safety": "#a3263b" },
} as const;

/** 기존 6색으로 낼 수 없는 재질(돌, 나무, 하늘, 기와)만 더한다. ArtDefs와 함께 앱에 한 번만 둔다. */
export function ArtDefsExtra() {
  const radial = (id: string, a: string, b: string) => <radialGradient id={id} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></radialGradient>;
  return <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
    <defs>
      {radial("art-stone", "#EEF1F5", "#8A95A8")}
      {radial("art-wood", "#F8DDB8", "#C07F45")}
      {radial("art-sky", "#FFFFFF", "#AFC2EC")}
      {radial("art-roof", "#9AA7BE", "#38435A")}
    </defs>
  </svg>;
}

const Ground = ({ rx = 46 }: { rx?: number }) => <ellipse cx="80" cy="146" rx={rx} ry="7" fill="#141C2B" opacity=".12" />;
const Spark = ({ x, y, s = 1, fill = "#F2B92F" }: { x: number; y: number; s?: number; fill?: string }) =>
  <path d={`M${x} ${y - 9 * s}l${2.6 * s} ${6.4 * s} ${6.4 * s} ${2.6 * s}-${6.4 * s} ${2.6 * s}-${2.6 * s} ${6.4 * s}-${2.6 * s}-${6.4 * s}-${6.4 * s}-${2.6 * s} ${6.4 * s}-${2.6 * s}z`} fill={fill} />;

export const objectsExtra: Record<ExtraObjectKey, React.ReactNode> = {
  /* ── 과학 ── */
  magnet: <>
    <Ground rx={44} />
    <path d="M34 34h28v54a18 18 0 0 0 36 0V34h28v54a46 46 0 0 1-92 0z" fill="url(#art-red)" />
    <rect x="34" y="22" width="28" height="24" rx="7" fill="url(#art-white)" />
    <rect x="98" y="22" width="28" height="24" rx="7" fill="url(#art-white)" />
    <path d="M42 58v30a38 38 0 0 0 10 24" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".55" />
    <g stroke="#F2B92F" strokeWidth="5" strokeLinecap="round"><path d="M48 6v8M80 14v10M112 6v8" /></g>
  </>,
  compass: <>
    <Ground rx={42} />
    <circle cx="80" cy="26" r="9" fill="none" stroke="#8490A3" strokeWidth="6" />
    <circle cx="80" cy="86" r="52" fill="url(#art-blue)" />
    <circle cx="80" cy="86" r="40" fill="url(#art-white)" />
    <path d="M80 52v8M80 112v8M46 86h8M106 86h8" stroke="#8490A3" strokeWidth="4" strokeLinecap="round" />
    <g transform="rotate(28 80 86)">
      <path d="M80 54l12 32H68z" fill="#E5484D" />
      <path d="M68 86h24l-12 32z" fill="#46536A" />
    </g>
    <circle cx="80" cy="86" r="6" fill="#fff" stroke="#46536A" strokeWidth="3" />
    <path d="M42 66a44 44 0 0 1 22-24" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".6" />
  </>,
  droplet: <>
    <Ground rx={38} />
    <path d="M76 16S34 66 34 96a42 42 0 0 0 84 0c0-30-42-80-42-80z" fill="url(#art-blue)" />
    <path d="M54 90c0 14 8 26 20 30" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".7" />
    <ellipse cx="94" cy="84" rx="7" ry="10" fill="#fff" opacity=".35" />
    <path d="M128 30s-12 14-12 22a12 12 0 0 0 24 0c0-8-12-22-12-22z" fill="#8FAAFF" />
  </>,
  cloud: <>
    <Ground rx={46} />
    <path d="M40 100a24 24 0 0 1 4-47 34 34 0 0 1 64-8 28 28 0 0 1 14 55z" fill="url(#art-sky)" />
    <path d="M50 62a22 22 0 0 1 20-14" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    <path d="M40 100h82" stroke="#AFC2EC" strokeWidth="4" strokeLinecap="round" />
    <g fill="url(#art-liquid)">
      <path d="M56 112s-8 10-8 15a8 8 0 0 0 16 0c0-5-8-15-8-15z" />
      <path d="M82 118s-8 10-8 15a8 8 0 0 0 16 0c0-5-8-15-8-15z" />
      <path d="M108 112s-8 10-8 15a8 8 0 0 0 16 0c0-5-8-15-8-15z" />
    </g>
  </>,
  rock: <>
    <Ground rx={56} />
    <path d="M24 138l8-34 26-26 34-6 28 14 14 30-6 22z" fill="url(#art-stone)" stroke="url(#art-stone)" strokeWidth="8" strokeLinejoin="round" />
    <path d="M58 80l34-6 26 13-22 11-30-3z" fill="#fff" opacity=".45" />
    <path d="M66 95l-8 43M96 98l12 40" stroke="#5E687A" strokeWidth="4" strokeLinecap="round" opacity=".25" />
    <path d="M38 104c4-10 10-18 18-24" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".7" />
    <path d="M112 142l6-18 16-9 14 8 4 19z" fill="url(#art-peach)" stroke="url(#art-peach)" strokeWidth="6" strokeLinejoin="round" />
    <ellipse cx="18" cy="140" rx="9" ry="6" fill="url(#art-butter)" />
  </>,
  fossil: <>
    <Ground rx={52} />
    <g transform="rotate(-6 80 88)"><rect x="20" y="36" width="120" height="104" rx="30" fill="url(#art-stone)" /></g>
    <circle cx="84" cy="88" r="34" fill="url(#art-butter)" />
    <path d="M80 88a4 4 0 0 1 8 0a8 8 0 0 1-16 0a12 12 0 0 1 24 0a16 16 0 0 1-32 0a20 20 0 0 1 40 0a24 24 0 0 1-48 0a28 28 0 0 1 56 0" fill="none" stroke="#B57A0C" strokeWidth="4" strokeLinecap="round" />
    <path d="M60 66a30 30 0 0 1 20-10" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".7" />
  </>,
  bulb: <>
    <Ground rx={32} />
    <g stroke="#F2B92F" strokeWidth="6" strokeLinecap="round"><path d="M24 58h-10M136 58h10M36 22l-7-7M124 22l7-7" /></g>
    <path d="M80 16a42 42 0 0 0-26 75c6 5 9 11 9 19h34c0-8 3-14 9-19a42 42 0 0 0-26-75z" fill="url(#art-butter)" />
    <path d="M68 96l6-18 6 12 6-12 6 18" fill="none" stroke="#C98A12" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="62" y="110" width="36" height="11" rx="5.5" fill="#8490A3" />
    <rect x="64" y="122" width="32" height="10" rx="5" fill="#46536A" />
    <path d="M72 134h16l-4 6h-8z" fill="#46536A" />
    <path d="M58 48c4-10 12-16 22-18" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".8" />
  </>,
  rocket: <>
    <Ground rx={30} />
    <Spark x={30} y={34} />
    <Spark x={134} y={110} s={0.7} fill="#8B74E0" />
    <g transform="rotate(32 80 80)">
      <path d="M66 98h28c0 18-6 30-14 40-8-10-14-22-14-40z" fill="url(#art-butter)" />
      <path d="M72 98h16c0 10-3 18-8 24-5-6-8-14-8-24z" fill="#F08A5D" />
      <path d="M58 70l-18 22v14l20-10zM102 70l18 22v14l-20-10z" fill="url(#art-red)" />
      <path d="M80 14c18 14 26 40 24 84H56c-2-44 6-70 24-84z" fill="url(#art-white)" />
      <path d="M80 14c8 6 14 14 18 24H62c4-10 10-18 18-24z" fill="url(#art-red)" />
      <circle cx="80" cy="60" r="13" fill="#fff" />
      <circle cx="80" cy="60" r="9" fill="url(#art-blue)" />
      <path d="M97 48c3 14 4 30 3 44" fill="none" stroke="#C7D1E3" strokeWidth="5" strokeLinecap="round" />
    </g>
  </>,
  moon: <>
    <Ground rx={40} />
    <circle cx="78" cy="78" r="48" fill="url(#art-lilac)" />
    <circle cx="62" cy="62" r="11" fill="#7A63CF" opacity=".35" />
    <circle cx="96" cy="94" r="15" fill="#7A63CF" opacity=".35" />
    <circle cx="66" cy="104" r="7" fill="#7A63CF" opacity=".35" />
    <circle cx="100" cy="56" r="6" fill="#7A63CF" opacity=".35" />
    <path d="M44 62c6-14 18-24 32-26" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".7" />
    <Spark x={136} y={26} />
    <Spark x={24} y={124} s={0.7} />
  </>,
  microscope: <>
    <Ground rx={48} />
    <rect x="34" y="128" width="92" height="14" rx="7" fill="#46536A" />
    <path d="M112 128V92a34 34 0 0 0-30-34" fill="none" stroke="url(#art-lilac)" strokeWidth="16" strokeLinecap="round" />
    <rect x="42" y="98" width="64" height="9" rx="4.5" fill="#46536A" />
    <rect x="54" y="92" width="38" height="6" rx="3" fill="#BFD3FF" />
    <g transform="rotate(-22 70 56)">
      <rect x="58" y="22" width="24" height="64" rx="9" fill="url(#art-blue)" />
      <rect x="54" y="12" width="32" height="15" rx="6" fill="#46536A" />
      <rect x="64" y="84" width="12" height="12" rx="3" fill="#46536A" />
      <rect x="63" y="32" width="6" height="40" rx="3" fill="#fff" opacity=".6" />
    </g>
  </>,
  bean: <>
    <Ground rx={56} />
    <g transform="rotate(-18 80 88)">
      <path d="M14 86c18-22 112-22 132 0-20 30-112 30-132 0z" fill="url(#art-green)" />
      <path d="M22 86c20-12 96-12 116 0-20 16-96 16-116 0z" fill="#E6F8EE" />
      <ellipse cx="50" cy="86" rx="15" ry="11" fill="url(#art-red)" />
      <ellipse cx="80" cy="86" rx="15" ry="11" fill="url(#art-red)" />
      <ellipse cx="110" cy="86" rx="15" ry="11" fill="url(#art-red)" />
      <g fill="#fff" opacity=".6"><ellipse cx="45" cy="82" rx="5" ry="3" /><ellipse cx="75" cy="82" rx="5" ry="3" /><ellipse cx="105" cy="82" rx="5" ry="3" /></g>
      <path d="M146 86c6 0 10-4 12-10" fill="none" stroke="#2FA36B" strokeWidth="5" strokeLinecap="round" />
      <path d="M30 104c30 10 70 10 100 0" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".45" />
    </g>
  </>,
  leaf: <>
    <Ground rx={44} />
    <path d="M30 128C28 70 64 30 134 24c4 68-36 106-104 104z" fill="url(#art-green)" />
    <path d="M34 124C60 96 90 64 124 34" fill="none" stroke="#1F7F50" strokeWidth="5" strokeLinecap="round" opacity=".45" />
    <path d="M60 96l-4-26M80 76l-2-28M100 58v-20M62 96l26 4M82 76l26 2M102 58l18 0" fill="none" stroke="#1F7F50" strokeWidth="4" strokeLinecap="round" opacity=".35" />
    <path d="M30 128l-10 12" stroke="#2FA36B" strokeWidth="6" strokeLinecap="round" />
    <path d="M46 96c8-24 28-44 54-52" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".5" />
  </>,
  ant: <>
    <Ground rx={54} />
    <g stroke="#46536A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d="M74 92l-14 22-8 18M84 94l2 24-6 16M92 90l18 20 4 22" />
      <path d="M78 82l-22-14-14 4M88 80l4-24 10-10" />
      <path d="M118 62c6-16 16-24 26-24M112 58c-2-18 4-30 14-36" />
    </g>
    <ellipse cx="46" cy="98" rx="30" ry="24" fill="url(#art-red)" />
    <ellipse cx="84" cy="86" rx="15" ry="13" fill="url(#art-red)" />
    <circle cx="112" cy="72" r="17" fill="url(#art-red)" />
    <circle cx="117" cy="68" r="5" fill="#fff" />
    <circle cx="118" cy="68" r="2.5" fill="#202D40" />
    <path d="M28 88c6-8 16-12 26-12" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".55" />
  </>,

  /* ── 사회 ── */
  map: <>
    <Ground rx={56} />
    <path d="M20 48l40-14v94l-40 14z" fill="url(#art-green)" />
    <path d="M60 34l40 14v94l-40-14z" fill="url(#art-butter)" />
    <path d="M100 48l40-14v94l-40 14z" fill="url(#art-green)" />
    <path d="M100 48v94" stroke="#141C2B" strokeWidth="2" opacity=".12" />
    <path d="M30 118c14-10 24 4 38-8s26-22 50-16" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 10" />
    <path d="M110 30a17 17 0 0 0-17 17c0 13 17 30 17 30s17-17 17-30a17 17 0 0 0-17-17z" fill="url(#art-red)" />
    <circle cx="110" cy="47" r="6" fill="#fff" />
  </>,
  coin: <>
    <Ground rx={54} />
    <g transform="rotate(-14 118 58)">
      <rect x="90" y="36" width="58" height="40" rx="9" fill="url(#art-blue)" />
      <rect x="90" y="46" width="58" height="8" fill="#202D40" opacity=".55" />
      <rect x="98" y="62" width="16" height="6" rx="3" fill="#fff" opacity=".7" />
    </g>
    {[126, 114, 102, 90].map(y => <g key={y}>
      <path d={`M22 ${y}v10a32 8 0 0 0 64 0v-10z`} fill="#D9A21E" />
      <ellipse cx="54" cy={y} rx="32" ry="8" fill="url(#art-butter)" />
    </g>)}
    <circle cx="110" cy="102" r="32" fill="#D9A21E" />
    <circle cx="106" cy="100" r="31" fill="url(#art-butter)" />
    <circle cx="106" cy="100" r="22" fill="none" stroke="#fff" strokeWidth="4" opacity=".6" />
    <path d="M92 86c4-5 10-8 16-8" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".8" />
  </>,
  bus: <>
    <Ground rx={62} />
    <rect x="16" y="44" width="128" height="80" rx="20" fill="url(#art-butter)" />
    <rect x="16" y="98" width="128" height="7" fill="#fff" opacity=".5" />
    <g fill="#BFD3FF">
      <rect x="26" y="56" width="22" height="26" rx="6" />
      <rect x="54" y="56" width="22" height="26" rx="6" />
      <rect x="82" y="56" width="22" height="26" rx="6" />
      <rect x="112" y="56" width="22" height="42" rx="6" />
    </g>
    <g fill="#fff" opacity=".7">
      <rect x="30" y="60" width="5" height="12" rx="2.5" /><rect x="58" y="60" width="5" height="12" rx="2.5" /><rect x="86" y="60" width="5" height="12" rx="2.5" /><rect x="116" y="60" width="5" height="18" rx="2.5" />
    </g>
    <circle cx="140" cy="112" r="5" fill="#fff" />
    <circle cx="46" cy="124" r="15" fill="#202D40" />
    <circle cx="46" cy="124" r="6" fill="#8490A3" />
    <circle cx="114" cy="124" r="15" fill="#202D40" />
    <circle cx="114" cy="124" r="6" fill="#8490A3" />
  </>,
  letter: <>
    <Ground rx={54} />
    <rect x="22" y="58" width="116" height="78" rx="12" fill="#D9744A" />
    <g transform="rotate(-4 80 60)">
      <rect x="38" y="24" width="84" height="76" rx="8" fill="#fff" />
      <path d="M50 42h60M50 56h60M50 70h40" stroke="#C7D1E3" strokeWidth="5" strokeLinecap="round" />
    </g>
    <path d="M22 78l58 34 58-34v46a12 12 0 0 1-12 12H34a12 12 0 0 1-12-12z" fill="url(#art-peach)" />
    <path d="M30 128l38-26M130 128l-38-26" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".45" />
    <circle cx="80" cy="110" r="10" fill="url(#art-red)" />
  </>,
  hanok: <>
    <Ground rx={60} />
    <rect x="24" y="128" width="112" height="12" rx="5" fill="url(#art-stone)" />
    <rect x="36" y="84" width="88" height="44" fill="url(#art-white)" />
    <g fill="url(#art-wood)">
      <rect x="34" y="82" width="8" height="46" rx="3" /><rect x="76" y="82" width="8" height="46" rx="3" /><rect x="118" y="82" width="8" height="46" rx="3" />
    </g>
    <g stroke="#C07F45" strokeWidth="3" opacity=".7">
      <rect x="48" y="94" width="22" height="30" rx="2" fill="#F8E7CC" />
      <rect x="90" y="94" width="22" height="30" rx="2" fill="#F8E7CC" />
      <path d="M59 94v30M48 109h22M101 94v30M90 109h22" />
    </g>
    <path d="M8 70c22 6 44-12 72-32 28 20 50 38 72 32-4 12-16 18-30 18H38c-14 0-26-6-30-18z" fill="url(#art-roof)" />
    <path d="M38 64c14-4 28-14 42-24" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".35" />
    <rect x="58" y="32" width="44" height="10" rx="5" fill="#38435A" />
  </>,
  factory: <>
    <Ground rx={58} />
    <circle cx="124" cy="20" r="10" fill="url(#art-sky)" />
    <circle cx="140" cy="14" r="7" fill="url(#art-sky)" />
    <rect x="110" y="28" width="18" height="70" rx="5" fill="url(#art-red)" />
    <rect x="110" y="40" width="18" height="7" fill="#fff" opacity=".7" />
    <path d="M22 70l30-22v22l30-22v22l30-22v92H22z" fill="#8FAAFF" />
    <rect x="22" y="76" width="116" height="66" rx="8" fill="url(#art-blue)" />
    <g fill="url(#art-butter)">
      <rect x="32" y="88" width="20" height="16" rx="4" /><rect x="60" y="88" width="20" height="16" rx="4" /><rect x="88" y="88" width="20" height="16" rx="4" />
    </g>
    <rect x="114" y="110" width="16" height="32" rx="4" fill="#202D40" opacity=".7" />
    <rect x="30" y="80" width="60" height="5" rx="2.5" fill="#fff" opacity=".45" />
  </>,
  ship: <>
    <Ground rx={60} />
    <rect x="96" y="54" width="26" height="40" rx="5" fill="url(#art-white)" />
    <rect x="101" y="60" width="16" height="8" rx="3" fill="#8FAAFF" />
    <rect x="106" y="40" width="8" height="16" rx="3" fill="#E5484D" />
    <rect x="22" y="76" width="30" height="20" rx="4" fill="url(#art-red)" />
    <rect x="54" y="76" width="30" height="20" rx="4" fill="url(#art-green)" />
    <rect x="36" y="56" width="30" height="20" rx="4" fill="url(#art-butter)" />
    <rect x="68" y="56" width="26" height="20" rx="4" fill="url(#art-peach)" />
    <path d="M10 96h140l-16 34a8 8 0 0 1-7 5H33a8 8 0 0 1-7-5z" fill="url(#art-blue)" />
    <path d="M18 106h124" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".6" />
  </>,

  /* ── 수학 ── */
  fraction: <>
    <Ground rx={58} />
    <rect x="20" y="110" width="120" height="28" rx="9" fill="url(#art-blue)" />
    <rect x="20" y="78" width="58" height="28" rx="9" fill="url(#art-green)" />
    <rect x="82" y="78" width="58" height="28" rx="9" fill="url(#art-green)" />
    <rect x="20" y="46" width="27" height="28" rx="8" fill="url(#art-peach)" />
    <rect x="51" y="46" width="27" height="28" rx="8" fill="url(#art-peach)" />
    <rect x="82" y="46" width="27" height="28" rx="8" fill="url(#art-peach)" />
    <rect x="113" y="46" width="27" height="28" rx="8" fill="none" stroke="#F08A5D" strokeWidth="3" strokeDasharray="5 5" />
    <rect x="116" y="14" width="27" height="28" rx="8" fill="url(#art-peach)" transform="rotate(14 129 28)" />
    <g fill="#fff" opacity=".55"><rect x="28" y="115" width="28" height="5" rx="2.5" /><rect x="28" y="83" width="18" height="5" rx="2.5" /><rect x="90" y="83" width="18" height="5" rx="2.5" /></g>
  </>,
  clock: <>
    <Ground rx={42} />
    <path d="M50 126l-10 14M110 126l10 14" stroke="#46536A" strokeWidth="7" strokeLinecap="round" />
    <circle cx="44" cy="40" r="15" fill="url(#art-butter)" />
    <circle cx="116" cy="40" r="15" fill="url(#art-butter)" />
    <circle cx="80" cy="86" r="50" fill="url(#art-red)" />
    <circle cx="80" cy="86" r="38" fill="url(#art-white)" />
    <path d="M80 54v7M80 111v7M48 86h7M105 86h7" stroke="#8490A3" strokeWidth="4" strokeLinecap="round" />
    <path d="M80 86V62M80 86l-16-10" stroke="#202D40" strokeWidth="6" strokeLinecap="round" />
    <circle cx="80" cy="86" r="5" fill="#E5484D" />
    <path d="M44 66a42 42 0 0 1 18-20" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".6" />
  </>,
  triangle: <>
    <Ground rx={54} />
    <path d="M114 70q6-8 12 0l20 44q4 10-6 10h-40q-10 0-6-10z" fill="url(#art-peach)" transform="rotate(16 120 100)" />
    <path d="M70 26q10-14 20 0l46 96q6 14-10 14H34q-16 0-10-14z" fill="url(#art-green)" />
    <path d="M64 50L42 98" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".55" />
  </>,
  gauge: <>
    <Ground rx={52} />
    <path d="M26 98a54 54 0 0 1 108 0v20a14 14 0 0 1-14 14H40a14 14 0 0 1-14-14z" fill="url(#art-blue)" />
    <path d="M38 98a42 42 0 0 1 84 0z" fill="url(#art-white)" />
    <path d="M46 98a34 34 0 0 1 10-24" fill="none" stroke="#2FA36B" strokeWidth="8" strokeLinecap="round" />
    <path d="M58 72a34 34 0 0 1 44 0" fill="none" stroke="#F2B92F" strokeWidth="8" strokeLinecap="round" />
    <path d="M104 74a34 34 0 0 1 10 24" fill="none" stroke="#E5484D" strokeWidth="8" strokeLinecap="round" />
    <path d="M80 98l16-26" stroke="#202D40" strokeWidth="6" strokeLinecap="round" />
    <circle cx="80" cy="98" r="8" fill="#202D40" />
    <rect x="62" y="112" width="36" height="8" rx="4" fill="#fff" opacity=".5" />
    <path d="M36 70a52 52 0 0 1 20-24" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".55" />
  </>,

  /* ── 통합(1·2학년) ── */
  trafficlight: <>
    <Ground rx={34} />
    <rect x="74" y="112" width="12" height="32" rx="4" fill="#8490A3" />
    <rect x="50" y="12" width="60" height="108" rx="20" fill="url(#art-roof)" />
    <circle cx="80" cy="40" r="15" fill="url(#art-red)" />
    <circle cx="80" cy="92" r="15" fill="url(#art-green)" opacity=".35" />
    <circle cx="80" cy="66" r="12" fill="#F2B92F" opacity=".3" />
    <path d="M64 34a16 16 0 0 1 16-12" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".8" />
    <rect x="56" y="20" width="5" height="60" rx="2.5" fill="#fff" opacity=".25" />
  </>,
  pencilcase: <>
    <Ground rx={58} />
    <g transform="rotate(-14 56 60)">
      <rect x="48" y="22" width="16" height="62" rx="4" fill="url(#art-butter)" />
      <path d="M48 22l8-16 8 16z" fill="#F7D9B8" /><path d="M53 12l3-6 3 6z" fill="#202D40" />
    </g>
    <g transform="rotate(10 96 60)">
      <rect x="88" y="16" width="16" height="66" rx="4" fill="url(#art-blue)" />
      <path d="M88 16l8-16 8 16z" fill="#F7D9B8" /><path d="M93 6l3-6 3 6z" fill="#202D40" />
    </g>
    <rect x="70" y="28" width="12" height="54" rx="3" fill="url(#art-green)" transform="rotate(-2 76 56)" />
    <rect x="18" y="70" width="124" height="66" rx="24" fill="url(#art-lilac)" />
    <path d="M30 82h100" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="3 7" />
    <rect x="118" y="78" width="10" height="20" rx="4" fill="#F2B92F" />
    <rect x="30" y="96" width="34" height="6" rx="3" fill="#fff" opacity=".5" />
  </>,
  flower: <>
    <Ground rx={38} />
    <path d="M80 142V84" stroke="#2FA36B" strokeWidth="7" strokeLinecap="round" />
    <path d="M80 122c-20 0-32-10-34-26 18 0 32 8 34 26z" fill="url(#art-green)" />
    <path d="M80 112c4-18 18-26 34-24-2 16-16 26-34 24z" fill="#7FDBA8" />
    <g fill="url(#art-peach)">
      {[0, 60, 120, 180, 240, 300].map(a => <ellipse key={a} cx="80" cy="30" rx="15" ry="22" transform={`rotate(${a} 80 56)`} />)}
    </g>
    <circle cx="80" cy="56" r="16" fill="url(#art-butter)" />
    <path d="M72 48a10 10 0 0 1 10-4" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
  </>,
  tadpole: <>
    <Ground rx={52} />
    <path d="M90 76c18-10 28 6 44-6 6-4 12 2 6 10-14 20-34 12-50 14z" fill="#7FDBA8" />
    <ellipse cx="62" cy="86" rx="38" ry="32" fill="url(#art-green)" />
    <circle cx="74" cy="76" r="10" fill="#fff" />
    <circle cx="77" cy="76" r="5" fill="#202D40" />
    <path d="M38 76c4-12 14-20 26-22" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".55" />
    <g fill="none" stroke="#8FAAFF" strokeWidth="4"><circle cx="118" cy="40" r="8" /><circle cx="136" cy="22" r="5" /><circle cx="104" cy="22" r="4" /></g>
  </>,
  yut: <>
    <Ground rx={56} />
    {([[-30, true], [-10, false], [10, true], [30, false]] as [number, boolean][]).map(([a, flat]) =>
      <g key={a} transform={`rotate(${a} 80 150)`}>
        <rect x="68" y="30" width="24" height="104" rx="12" fill={flat ? "#F8E7CC" : "url(#art-wood)"} />
        {flat
          ? <path d="M74 50l12 12M86 50L74 62M74 76l12 12M86 76L74 88M74 102l12 12M86 102l-12 12" stroke="#A9672F" strokeWidth="3.5" strokeLinecap="round" />
          : <rect x="72" y="40" width="5" height="70" rx="2.5" fill="#fff" opacity=".5" />}
      </g>)}
  </>,

  /* ── 예체능·도덕 ── */
  drum: <>
    <Ground rx={50} />
    <path d="M34 58v58a46 14 0 0 0 92 0V58a46 14 0 0 1-92 0z" fill="url(#art-red)" />
    <ellipse cx="80" cy="58" rx="46" ry="14" fill="url(#art-white)" />
    <g fill="url(#art-butter)">
      {[[44, 71], [62, 76], [80, 78], [98, 76], [116, 71], [44, 122], [62, 127], [80, 129], [98, 127], [116, 122]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="4" />)}
    </g>
    <path d="M42 84v24" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".5" />
    <path d="M40 16l50 36M120 16L70 52" stroke="url(#art-wood)" strokeWidth="7" strokeLinecap="round" />
    <circle cx="38" cy="14" r="8" fill="url(#art-butter)" />
    <circle cx="122" cy="14" r="8" fill="url(#art-butter)" />
  </>,
  palette: <>
    <Ground rx={54} />
    <path fillRule="evenodd" d="M78 30c36 0 62 20 62 46 0 18-14 22-26 20-10-2-16 6-12 16 4 12-6 24-24 24-38 0-62-24-62-54s26-52 62-52zM90 98a9 9 0 1 0 18 0a9 9 0 1 0-18 0z" fill="url(#art-wood)" />
    <circle cx="48" cy="72" r="10" fill="url(#art-blue)" />
    <circle cx="70" cy="50" r="10" fill="url(#art-red)" />
    <circle cx="100" cy="50" r="10" fill="url(#art-butter)" />
    <circle cx="56" cy="104" r="10" fill="url(#art-green)" />
    <path d="M38 52c6-8 14-12 22-14" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".55" />
    <g transform="rotate(38 112 64)">
      <rect x="106" y="2" width="12" height="70" rx="6" fill="url(#art-lilac)" />
      <rect x="105" y="68" width="14" height="12" rx="3" fill="#8490A3" />
      <path d="M105 80h14c0 12-4 18-7 22-3-4-7-10-7-22z" fill="#3157D5" />
    </g>
  </>,
  whistle: <>
    <Ground rx={48} />
    <path d="M46 70C22 52 26 14 56 14c20 0 30 14 30 34" fill="none" stroke="#E5484D" strokeWidth="6" strokeLinecap="round" />
    <rect x="66" y="56" width="74" height="30" rx="10" fill="url(#art-blue)" />
    <circle cx="66" cy="96" r="38" fill="url(#art-blue)" />
    <rect x="88" y="48" width="20" height="12" rx="4" fill="#202D40" opacity=".7" />
    <circle cx="66" cy="96" r="14" fill="#fff" opacity=".9" />
    <path d="M40 84c4-12 12-20 24-22" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".55" />
    <path d="M146 42l8-6M148 58h10" stroke="#F2B92F" strokeWidth="5" strokeLinecap="round" />
  </>,
  handshake: <>
    <Ground rx={60} />
    <rect x="4" y="66" width="44" height="46" rx="12" fill="url(#art-blue)" />
    <rect x="112" y="66" width="44" height="46" rx="12" fill="url(#art-butter)" />
    <rect x="38" y="70" width="66" height="40" rx="20" fill="url(#art-peach)" />
    <rect x="90" y="64" width="34" height="50" rx="16" fill="#E9A57D" />
    <g fill="#E9A57D" stroke="#F7C7A6" strokeWidth="3">
      <rect x="56" y="66" width="48" height="13" rx="6.5" /><rect x="52" y="78" width="52" height="13" rx="6.5" /><rect x="54" y="90" width="50" height="13" rx="6.5" /><rect x="60" y="102" width="44" height="12" rx="6" />
    </g>
    <path d="M44 68c6-12 20-18 34-14 6 2 4 10-2 10H60z" fill="url(#art-peach)" />
    <path d="M50 64c6-5 14-7 22-6" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".7" />
    <Spark x={80} y={30} />
  </>,
};

export function ObjectArtExtra({ name, title }: { name: ExtraObjectKey; title?: string }) {
  return <svg viewBox="0 0 160 160" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>{objectsExtra[name]}</svg>;
}

/*
 * 표지 소재 대응표. 위에서부터 먼저 맞는 것을 쓴다. 좁은 말을 넓은 말보다 앞에 둔다.
 * 교과 설명문 294편(data/curriculum_2022/passage_corpus.json, 개정 144 + 추가 150)의 제목만으로도 모두 소재 표지를 받게 맞췄다.
 * 앱은 "교과 개념 제목"을 이어 붙인 글로 찾으므로, 교과 이름 속 말(예: 순환경제, 기후)이 제목보다 먼저 걸리지 않게 순서를 정했다.
 * 확인: node webapp/scripts/check-cover-coverage.mjs
 */
// cover-keywords:start
export const coverKeywordsExtra: [RegExp, CoverObjectKey][] = [
  // 이름이 곧 소재인 것
  [/윷/, "yut"],
  [/올챙이|개구리/, "tadpole"],
  [/개미|매미|곤충/, "ant"],
  [/강낭콩|콩|음식/, "bean"],
  [/화석/, "fossil"],
  [/암석|퇴적|흙이 만들|자갈|모래/, "rock"],
  [/나침반/, "compass"],
  [/자석/, "magnet"],
  [/로켓|위성|우주항공/, "rocket"],
  [/달의|보름달|반달|초승달|달 모양/, "moon"],
  [/현미경|미생물|세포|모형의 조건/, "microscope"],
  [/회로|전구|전기|전력|인공지능/, "bulb"],
  [/분수|분모|분자/, "fraction"],
  [/시계|몇 시/, "clock"],
  [/삼각형|다른 모양이|도형/, "triangle"],
  [/속력|빠르기|멈추는 거리|재는 까닭/, "gauge"],
  [/신호|횡단보도|자전거/, "trafficlight"],
  [/필통|학용품|이름표|분실물/, "pencilcase"],
  [/꽃|개나리|민들레|무궁화|공원/, "flower"],
  [/악기|장구|타악기|리듬/, "drum"],
  [/미술|물감|색칠|그리기|팔레트/, "palette"],
  [/호루라기|체육|뼈와 근육|공놀이/, "whistle"],
  [/잎|낙엽|열대림|숲|자원 절약/, "leaf"],
  [/물방울|씻는|줄어든 물|증발|빗물/, "droplet"],
  [/반사율|얼음/, "globe"],
  [/순환하|구름|기후 자료|날씨/, "cloud"],
  [/의견|회의|협력|악수|약속/, "handshake"],
  [/무역|국경|항구|수출|수입|물건의 이동/, "ship"],
  [/생산|공장|자원 이용|온실|배출|쓰레기|재활용/, "factory"],
  [/화폐|결제|동전|비용|가격/, "coin"],
  [/버스|자동차|친환경차|맞는 차|옮기고/, "bus"],
  [/편지|소식|전하는|통신|스마트폰|전화|종이/, "letter"],
  [/한옥|옛 |집 모양|기와집|기왓/, "hanok"],
  [/지도|범례|고장|마을/, "map"],
  // 기존 오브제로 받는 소재(art.tsx의 objectRules와 겹쳐도 같은 답이 나오게 둔다)
  [/비율|분배|비를 동시에|원의 계산/, "pie"],
  [/평균|그래프|놀이 표|기울기|표가/, "bars"],
  [/행성|태양계|우주/, "planet"],
  [/헌법|권리|권력|저작권|출처|면역|안전/, "shield"],
  [/문화유산|석굴암|활자|목판|한글|상징|전해지는 기술/, "landmark"],
  [/지형|인구|국토|지역|교류/, "globe"],
  [/동물|코끼리|겨울을 나는|몸 색|먹이|생태 통로|움직이는 방법/, "paw"],
  [/식물|생물|생태|스마트팜|싹트기|뿌리|채소|씨앗/, "sprout"],
  [/온도|보온|열의 이동|열을 주/, "thermometer"],
  [/물질|액체|녹는|용해|지시약|소금|설탕|기체|연소|재료/, "beaker"],
  [/소리|소음|음악/, "speaker"],
  [/눈금|길이|자로|수평|어림|경계의 수|수 배열/, "ruler"],
  [/상자|모양|단추|놓는 방향|고리/, "blocks"],
  [/하루|아침|햇빛|계절|재생 에너지|알아차/, "sun"],
  [/교실|도서관|문단|내 말로|두 글|같은 말/, "book"],
  // 2026-12 개정으로 소재가 바뀐 글
  [/옛날 모습/, "hanok"],
  [/다시 쓰고/, "factory"],
  [/낮과 밤/, "planet"],
  [/지구의 물/, "globe"],
  [/용돈|돈은/, "coin"],
  [/화산/, "rock"],
  [/소화 기관/, "bean"],
  [/달리기/, "whistle"],
  [/난로|에어컨/, "thermometer"],
  // 2026-12-14 추가한 정규 수업 글 150편(data/curriculum_2022/additions/)
  [/초침|1시간/, "clock"],
  [/직각|수직|평행|사각형|원을|합동|각기둥|각뿔|원기둥|원뿔/, "triangle"],
  [/두 수|짝을 지어|풍선|받아올림|3254|남은 것|약수|배수|탁자|지레|막대/, "blocks"],
  [/솔방울|회전판|가능성|일정표/, "bars"],
  [/키를 견주는 낱말|스케치북|넓이/, "ruler"],
  [/무게/, "gauge"],
  [/들이|물을 부어/, "beaker"],
  [/물 아껴/, "droplet"],
  [/돋보기|렌즈/, "microscope"],
  [/지층/, "rock"],
  [/로봇|발명/, "bulb"],
  [/퍼 나르/, "letter"],
  [/기침|손 씻기|곰팡이|법은/, "shield"],
  [/공연|인형극/, "speaker"],
  [/줄넘기|비석치기|공기놀이|손을 잡고 둥글게/, "whistle"],
  [/접었다|하회탈|전시회|벽화|홈질|박음질|옷은/, "palette"],
  [/달력|설날|추석/, "sun"],
  [/의자|책상/, "pencilcase"],
  [/급식|차례를 지켜|우리 가족|인사|배려|봉사|있는 그대로|효와 우애|가정일|집 일|몫/, "handshake"],
];
// cover-keywords:end

/*
 * 제목 먼저 찾는 coverFor. art.tsx의 coverFor를 이것으로 바꾼다(합친 뒤 subjectRules·subjectObject는 art.tsx의 것을 쓰고 여기 사본은 지운다).
 *
 * 예전 coverFor(text)는 "교과 개념 제목"을 한 글로 이어 대응표 순서대로 찾아서, 교과·개념 이름 속 말
 * (예: 실과(친환경 자동차)의 '전기', 실과(순환경제))이 제목의 소재보다 먼저 걸렸다.
 * 이제 소재는 ① 제목 ② 제목에 없으면 text 전체 ③ 그래도 없으면 교과 기본 오브제 순서로 정한다. 교과 색은 예전처럼 text에서 정한다.
 *
 * title을 넘기지 않는 호출(coverFor(text), <Cover text>)은 예전과 똑같이 동작한다. 제목을 따로 아는 화면은 넘긴다:
 *   coverFor(`${p.subject} ${p.conceptNames.join(" ")} ${p.title}`, p.title)
 *   <Cover text={coverText} title={p.title} />   — Cover는 title을 coverFor에 그대로 넘기기만 하면 된다.
 */
export type CoverSubject = "science" | "social" | "math" | "art" | "lang" | typeof safetySubject.key;
const subjectRulesTitleFirst: [RegExp, CoverSubject][] = [
  [/과학/, "science"], [/수학/, "math"], [safetySubject.rule, safetySubject.key],
  [/사회|도덕|한국사|슬기로운|통합/, "social"], [/실과|미술|음악|예술|체육/, "art"], [/국어|문학/, "lang"],
];
const subjectObjectTitleFirst: Record<CoverSubject, CoverObjectKey> = {
  science: "beaker", math: "pie", social: "globe", art: "sprout", lang: "book", safety: safetySubject.defaultObject,
};
const findObject = (s: string) => coverKeywordsExtra.find(([re]) => re.test(s))?.[1];

/** 글의 교과와 소재를 보고 표지 색과 오브제를 고른다. 소재는 제목을 먼저 본다. 항상 값을 돌려준다. */
export function coverFor(text: string, title?: string): { subject: CoverSubject; object: CoverObjectKey } {
  // 교과: 글에서 가장 앞에 나오는 교과 이름. 다만 사회 묶음(통합 등)으로 정해졌는데 '안전'이 있으면 안전으로 본다
  // ("통합교과(하루·안전 1-1)"는 '통합'이 앞에 있어도 안전 교과).
  const found = subjectRulesTitleFirst
    .map(([re, s], i) => ({ s, i, at: text.search(re) }))
    .filter(x => x.at >= 0)
    .sort((a, b) => a.at - b.at || a.i - b.i)[0];
  const subject: CoverSubject = found?.s === "social" && safetySubject.rule.test(text) ? safetySubject.key : found?.s || "lang";
  const object = (title && findObject(title)) || findObject(text) || subjectObjectTitleFirst[subject];
  return { subject, object };
}

/* ───────────── 상황 그림 ───────────── */

const SceneGround = ({ cx = 120, rx = 88, cy = 146 }: { cx?: number; rx?: number; cy?: number }) =>
  <ellipse cx={cx} cy={cy} rx={rx} ry="8" fill="#141C2B" opacity=".1" />;

/** 첫 방문: 문이 열리고 빛이 들어온다. */
export function SceneFirstVisit() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <rect x="20" y="138" width="200" height="10" rx="5" fill="#D8DEE8" />
    <path d="M92 138h56l40 10H52z" fill="#FFE58A" opacity=".55" />
    <rect x="86" y="30" width="68" height="108" rx="34" fill="url(#art-blue)" />
    <rect x="94" y="38" width="52" height="100" rx="26" fill="#FFF3C4" />
    <path d="M94 64a26 26 0 0 1 12-22v96H94z" fill="url(#art-butter)" opacity=".7" />
    <path d="M106 42l-28 10v86l28 0z" fill="url(#art-peach)" />
    <circle cx="86" cy="96" r="4" fill="#fff" />
    <rect x="72" y="136" width="96" height="6" rx="3" fill="url(#art-lilac)" />
    <path d="M196 112v26" stroke="#2FA36B" strokeWidth="5" strokeLinecap="round" />
    <path d="M196 120c-12 0-18-8-18-18 12 0 18 8 18 18z" fill="url(#art-green)" />
    <path d="M196 112c0-12 6-20 18-20 0 12-6 20-18 20z" fill="#7FDBA8" />
    <path d="M184 138h24l-3 -14h-18z" fill="url(#art-peach)" />
    <Spark x={56} y={44} />
    <Spark x={186} y={40} s={0.8} fill="#3157D5" />
    <Spark x={40} y={104} s={0.6} fill="#8B74E0" />
  </svg>;
}

/** 피드백 도착: 말풍선이 날아와 닿았다. */
export function SceneFeedback() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <SceneGround rx={70} />
    <path d="M24 112c20-6 34-26 52-42" fill="none" stroke="#B4BDCB" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 8" />
    <path d="M30 102l18-22 6 18z" fill="url(#art-white)" />
    <path d="M30 102l24-4-6-18z" fill="#C7D1E3" />
    <path d="M96 28h96a22 22 0 0 1 22 22v40a22 22 0 0 1-22 22h-48l-24 20v-20H96a22 22 0 0 1-22-22V50a22 22 0 0 1 22-22z" fill="url(#art-lilac)" />
    <path d="M96 54h76M96 72h88M96 90h52" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".85" />
    <circle cx="206" cy="30" r="14" fill="url(#art-butter)" />
    <path d="M200 30l4 4 8-8" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    <Spark x={60} y={30} s={0.8} />
  </svg>;
}

/** 저장 실패: 종이가 구름까지 가지 못했다. */
export function SceneSaveFailed() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <SceneGround rx={90} />
    <g transform="rotate(-6 60 96)">
      <rect x="28" y="52" width="64" height="84" rx="10" fill="url(#art-white)" />
      <rect x="28" y="52" width="64" height="84" rx="10" fill="none" stroke="#C7D1E3" strokeWidth="3" />
      <path d="M40 72h40M40 86h40M40 100h26" stroke="#B4BDCB" strokeWidth="5" strokeLinecap="round" />
    </g>
    <path d="M150 88a20 20 0 0 1 4-39 28 28 0 0 1 52-6 22 22 0 0 1 8 45z" fill="url(#art-sky)" />
    <path d="M160 54a18 18 0 0 1 16-10" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
    <path d="M100 96h14M126 92l8-4" stroke="#8490A3" strokeWidth="5" strokeLinecap="round" strokeDasharray="1 0" />
    <path d="M114 96l6-6 2 8 6-8" fill="none" stroke="#8490A3" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="180" cy="118" r="20" fill="url(#art-butter)" />
    <rect x="177" y="104" width="6" height="16" rx="3" fill="#202D40" />
    <circle cx="180" cy="128" r="3.5" fill="#202D40" />
  </svg>;
}

/** 연결 끊김: 플러그가 콘센트에서 빠져 있다. */
export function SceneOffline() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <SceneGround rx={96} />
    <path d="M14 120c20 0 28-26 54-26h12" fill="none" stroke="#3157D5" strokeWidth="8" strokeLinecap="round" />
    <rect x="76" y="78" width="38" height="32" rx="10" fill="url(#art-blue)" />
    <rect x="112" y="84" width="16" height="6" rx="3" fill="#8490A3" />
    <rect x="112" y="98" width="16" height="6" rx="3" fill="#8490A3" />
    <rect x="82" y="83" width="6" height="14" rx="3" fill="#fff" opacity=".55" />
    <rect x="168" y="56" width="56" height="76" rx="16" fill="url(#art-white)" />
    <rect x="168" y="56" width="56" height="76" rx="16" fill="none" stroke="#C7D1E3" strokeWidth="3" />
    <rect x="180" y="82" width="10" height="6" rx="3" fill="#46536A" />
    <rect x="180" y="96" width="10" height="6" rx="3" fill="#46536A" />
    <g stroke="#F2B92F" strokeWidth="5" strokeLinecap="round"><path d="M146 70l6-10M150 94h12M146 118l6 10" /></g>
  </svg>;
}

/** 권한 없음: 잠긴 서류함. */
export function SceneNoPermission() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <SceneGround rx={80} />
    <path d="M44 48a10 10 0 0 1 10-10h34l12 12h66a10 10 0 0 1 10 10v70a10 10 0 0 1-10 10H54a10 10 0 0 1-10-10z" fill="url(#art-blue)" />
    <path d="M44 66h132" stroke="#fff" strokeWidth="4" opacity=".35" />
    <rect x="54" y="74" width="36" height="6" rx="3" fill="#fff" opacity=".5" />
    <path d="M138 98V84a20 20 0 0 1 40 0v14" fill="none" stroke="#8490A3" strokeWidth="9" strokeLinecap="round" />
    <rect x="126" y="94" width="64" height="50" rx="14" fill="url(#art-butter)" />
    <circle cx="158" cy="114" r="7" fill="#202D40" />
    <rect x="155" y="116" width="6" height="14" rx="3" fill="#202D40" />
    <rect x="134" y="100" width="6" height="24" rx="3" fill="#fff" opacity=".6" />
  </svg>;
}

/** 학부모: 아직 남긴 생각이 없다. 빈 말풍선과 연필. */
export function SceneNoThoughts() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <SceneGround rx={84} />
    <path d="M70 30h100a20 20 0 0 1 20 20v38a20 20 0 0 1-20 20h-58l-22 18v-18H70a20 20 0 0 1-20-20V50a20 20 0 0 1 20-20z" fill="#fff" stroke="#B4BDCB" strokeWidth="3" strokeDasharray="7 7" />
    <circle cx="96" cy="70" r="5" fill="#C7D1E3" /><circle cx="120" cy="70" r="5" fill="#C7D1E3" /><circle cx="144" cy="70" r="5" fill="#C7D1E3" />
    <g transform="rotate(-28 170 126)">
      <rect x="120" y="118" width="80" height="16" rx="5" fill="url(#art-butter)" />
      <path d="M200 118l16 8-16 8z" fill="#F7D9B8" /><path d="M210 123l6 3-6 3z" fill="#202D40" />
      <rect x="112" y="118" width="14" height="16" rx="5" fill="#F08A5D" />
      <rect x="130" y="121" width="56" height="4" rx="2" fill="#fff" opacity=".55" />
    </g>
    <path d="M30 136v-20" stroke="#2FA36B" strokeWidth="5" strokeLinecap="round" />
    <path d="M30 124c-10 0-16-6-16-16 10 0 16 6 16 16z" fill="url(#art-green)" />
    <path d="M30 116c0-10 6-16 16-16 0 10-6 16-16 16z" fill="#7FDBA8" />
  </svg>;
}

/** 교사: 배정이 없다. 빈 확인 칸이 있는 기록판. */
export function SceneNoAssignment() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <SceneGround rx={70} />
    <rect x="70" y="22" width="100" height="122" rx="14" fill="url(#art-wood)" />
    <rect x="80" y="36" width="80" height="100" rx="8" fill="#fff" />
    <rect x="98" y="14" width="44" height="18" rx="8" fill="url(#art-blue)" />
    <g fill="none" stroke="#B4BDCB" strokeWidth="3" strokeDasharray="4 4">
      <rect x="90" y="52" width="16" height="16" rx="4" /><rect x="90" y="78" width="16" height="16" rx="4" /><rect x="90" y="104" width="16" height="16" rx="4" />
    </g>
    <path d="M114 60h34M114 86h34M114 112h24" stroke="#E1E6EE" strokeWidth="6" strokeLinecap="round" />
    <rect x="186" y="86" width="40" height="40" rx="12" fill="none" stroke="#B4BDCB" strokeWidth="3" strokeDasharray="6 6" />
    <path d="M206 96v20M196 106h20" stroke="#B4BDCB" strokeWidth="3" strokeLinecap="round" />
    <Spark x={36} y={46} />
  </svg>;
}

/** 검색 결과 없음: 돋보기 아래가 비어 있다. */
export function SceneNoResults() {
  return <svg viewBox="0 0 240 160" aria-hidden="true">
    <SceneGround rx={88} />
    <rect x="26" y="108" width="34" height="30" rx="9" fill="url(#art-green)" opacity=".9" />
    <circle cx="200" cy="122" r="16" fill="url(#art-peach)" />
    <rect x="84" y="96" width="60" height="42" rx="12" fill="none" stroke="#B4BDCB" strokeWidth="3" strokeDasharray="6 6" />
    <path d="M150 92l40 36" stroke="#46536A" strokeWidth="14" strokeLinecap="round" />
    <circle cx="118" cy="62" r="44" fill="url(#art-blue)" />
    <circle cx="118" cy="62" r="32" fill="#EEF3FF" />
    <circle cx="118" cy="62" r="32" fill="url(#art-glass)" opacity=".6" />
    <path d="M96 50a24 24 0 0 1 16-14" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
  </svg>;
}

export const scenesExtra = { SceneFirstVisit, SceneFeedback, SceneSaveFailed, SceneOffline, SceneNoPermission, SceneNoThoughts, SceneNoAssignment, SceneNoResults };
