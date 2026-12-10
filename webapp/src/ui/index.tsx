import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import "./tokens.css";
import "./base.css";
import "./components.css";
import "./shell.css";

/** Read X 새 디자인 시스템의 공통 부품. 화면은 이 파일의 부품만 조립해서 만든다. */

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
const brandBase = `${import.meta.env.BASE_URL || "/"}brand/`;

export type Band = "12" | "34" | "56";
export const bandOfGrade = (grade: number): Band => (grade <= 2 ? "12" : grade <= 4 ? "34" : "56");

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "soft" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  block?: boolean;
};
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", block, className, type = "button", ...rest }, ref) {
  return <button ref={ref} type={type}
    className={cx("ui-btn", `ui-btn--${variant}`, size === "lg" && "ui-btn--lg", size === "sm" && "ui-btn--sm", block && "ui-btn--block", className)} {...rest} />;
});

export function IconButton({ label, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} className={cx("ui-iconbtn", className)} {...rest}>{children}</button>;
}

export type ChipTone = "action" | "ink" | "ok" | "warn" | "danger" | "science" | "social" | "math" | "art" | "lang" | "integrated" | "sample";
export function Chip({ tone, className, children }: { tone?: ChipTone; className?: string; children: React.ReactNode }) {
  return <span className={cx("ui-chip", className)} data-tone={tone}>{children}</span>;
}
/** 시안 단계에서 실제 기록이 아닌 예시 자료임을 알리는 표시. */
export const SampleMark = () => <Chip tone="sample">예시</Chip>;

/** 학습 자료 글에 들어 있는 **강조** 표시를 굵은 글자로 바꿔 보여 준다. */
export const withBold = (text?: string | null): React.ReactNode =>
  typeof text === "string" ? text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part)) : text;

export function Card({ title, aside, className, children, ...rest }: Omit<React.HTMLAttributes<HTMLElement>, "title"> & { title?: React.ReactNode; aside?: React.ReactNode }) {
  return <section className={cx("ui-card", className)} {...rest}>
    {(title || aside) && <header className="ui-card__head">{title && <h2 className="ui-card__title">{title}</h2>}{aside}</header>}
    {children}
  </section>;
}

const avatarTones = ["peach", "mint", "sky", "lilac", "butter"] as const;
export function Avatar({ name, size, tone }: { name: string; size?: "sm"; tone?: typeof avatarTones[number] }) {
  const auto = avatarTones[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % avatarTones.length];
  return <span className="ui-avatar" data-size={size} data-tone={tone || auto} aria-hidden="true">{/^[가-힣]{2,4}$/.test(name) ? name[1] : name[0]}</span>;
}

export type StageState = "done" | "now" | "todo";
export function Stages({ steps, on, label = "읽기 단계" }: { steps: { label: string; state: StageState; detail?: string }[]; on?: "today"; label?: string }) {
  return <ol className="ui-stages" data-on={on} aria-label={label}>
    {steps.map((s, i) => <li key={s.label} className="ui-stage" data-state={s.state} aria-current={s.state === "now" ? "step" : undefined}>
      <span className="ui-stage__dot" aria-hidden="true">{s.state === "done" ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
      {s.label}{s.detail && <span className="num"> {s.detail}</span>}
      {s.state === "done" && <span className="sr-only"> 끝냄</span>}
    </li>)}
  </ol>;
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  return <div className="ui-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
    <i style={{ width: `${max ? Math.round(value / max * 100) : 0}%` }} />
  </div>;
}

/* 값의 타입은 value에서 정한다. options의 값은 그 가운데 하나여야 한다. */
/** 몇 가지 중 하나를 고르는 붙은 버튼. block이면 줄 너비를 똑같이 나눈다(좁은 화면의 글·활동 전환 등). */
export function Segmented<T extends string>({ label, options, value, onChange, block }: { label: string; options: { value: string; label: React.ReactNode }[]; value: T; onChange: (v: NoInfer<T>) => void; block?: boolean }) {
  return <div className={cx("ui-seg", block && "ui-seg--block")} role="group" aria-label={label}>
    {options.map(o => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value as T)}>{o.label}</button>)}
  </div>;
}

/** 최근 흐름을 보여 주는 작은 선. 오르내림이 보이도록 값의 범위에 맞춰 그리고, 마지막 점을 강조한다. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const w = 96, h = 36, pad = 6;
  // 작은 오르내림이 크게 보이지 않도록 범위는 적어도 30으로 잡는다.
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = Math.max(30, hi - lo), low = (lo + hi) / 2 - span / 2;
  const x = (i: number) => pad + i * (w - pad * 2) / Math.max(1, values.length - 1);
  const y = (v: number) => h - pad - (v - low) / span * (h - pad * 2);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const last = values.length - 1;
  const falling = values[last] < values[0];
  const color = falling ? "var(--warn)" : "var(--action)";
  return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={label}>
    <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={x(last)} cy={y(values[last])} r="4" fill={color} stroke="#fff" strokeWidth="2" />
  </svg>;
}

/** 비어 있음 안내. 화면 전체가 이 안내뿐이면 page를 주어 제목을 h1로 둔다. */
export function EmptyState({ art, title, children, action, page }: { art?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode; page?: boolean }) {
  const Heading = page ? "h1" : "h2";
  return <div className="ui-empty">{art}<Heading>{title}</Heading>{children && <p>{children}</p>}{action}</div>;
}

/** 바깥을 누르거나 Esc를 누르면 닫히는 작은 창. */
export function Popover({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", esc); };
  }, [open, onClose]);
  return open ? <div ref={ref} className="ui-pop" role="dialog" aria-label={label}>{children}</div> : null;
}

export function PageHeader({ title, sub, aside }: { title: string; sub?: React.ReactNode; aside?: React.ReactNode }) {
  return <header className="ui-pagehead"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{aside && <div className="ui-pagehead__aside">{aside}</div>}</header>;
}

export function SearchField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <label className="ui-search">
    <Search size={18} aria-hidden="true" />
    <span className="sr-only">{label}</span>
    <input type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder || label} spellCheck={false} />
  </label>;
}

/** 하나만 고르는 거르기 칩. 좁은 화면에서는 옆으로 민다. */
export function FilterChips<T extends string>({ label, options, value, onChange }: { label: string; options: { value: string; label: string; count?: number }[]; value: T; onChange: (v: NoInfer<T>) => void }) {
  return <div className="ui-filters" role="group" aria-label={label}>
    {options.map(o => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value as T)}>
      {o.label}{o.count !== undefined && <span className="num">{o.count}</span>}
    </button>)}
  </div>;
}

/* 떠 있는 창이 열려 있는 동안 초점을 창 안에 가두고, 닫히면 원래 자리로 돌려준다. */
function useModal(open: boolean, onClose?: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close.current?.(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const items = panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex='0']");
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, [open]);
  return panel;
}

/** 옆에서 나오는 서랍. 좁은 화면에서는 아래에서 올라온다. Esc, 바깥 누르기, 닫기 버튼으로 닫는다. */
export function Drawer({ open, onClose, title, footer, children }: { open: boolean; onClose: () => void; title: string; footer?: React.ReactNode; children: React.ReactNode }) {
  const panel = useModal(open, onClose);
  if (!open) return null;
  return <div className="ui-drawer">
    <div className="ui-drawer__scrim" onClick={onClose} />
    <div ref={panel} className="ui-drawer__panel" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
      <header className="ui-drawer__head"><h2>{title}</h2><IconButton label="닫기" onClick={onClose}><X size={22} /></IconButton></header>
      <div className="ui-drawer__body">{children}</div>
      {footer && <footer className="ui-drawer__foot">{footer}</footer>}
    </div>
  </div>;
}

/** 화면 가운데에 뜨는 대화창. 꼭 답해야 하는 창은 onClose를 주지 않는다. */
export function Dialog({ open, onClose, title, footer, size, children }: { open: boolean; onClose?: () => void; title: string; footer?: React.ReactNode; size?: "wide"; children: React.ReactNode }) {
  const panel = useModal(open, onClose);
  if (!open) return null;
  return <div className="ui-dialog">
    <div className="ui-drawer__scrim" onClick={onClose} />
    <div ref={panel} className="ui-dialog__panel" data-size={size} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
      <header className="ui-drawer__head"><h2>{title}</h2>{onClose && <IconButton label="닫기" onClick={onClose}><X size={22} /></IconButton>}</header>
      <div className="ui-drawer__body">{children}</div>
      {footer && <footer className="ui-drawer__foot">{footer}</footer>}
    </div>
  </div>;
}

/** 잠깐 떴다 사라지는 알림 띠. [띠, 띄우기]를 돌려준다. */
export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4200);
    return () => clearTimeout(timer);
  }, [message]);
  return [message ? <div className="ui-toast" role="status">{message}</div> : null, setMessage] as const;
}

/** 이름표가 붙은 입력 칸. 안에 TextInput, Select, TextArea 가운데 하나를 넣는다. */
export function Field({ label, hint, error, className, children }: { label: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return <label className={cx("ui-field", className)}>
    <span className="ui-field__label">{label}</span>
    {children}
    {hint && <span className="ui-field__hint">{hint}</span>}
    {error && <span className="ui-field__error" role="alert">{error}</span>}
  </label>;
}
export const TextInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function TextInput({ className, ...rest }, ref) {
  return <input ref={ref} className={cx("ui-input", className)} {...rest} />;
});
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={cx("ui-input ui-select", className)} {...rest} />;
});
export const TextArea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx("ui-textarea", className)} {...rest} />;
});
export function Checkbox({ label, className, ...rest }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & { label: React.ReactNode }) {
  return <label className={cx("ui-check", className)}><input type="checkbox" {...rest} /><span>{label}</span></label>;
}

/** 화면 안에 놓는 안내 띠. 알림(info), 잘됨(ok), 주의(warn), 문제(danger). */
export function Notice({ tone = "info", title, action, icon, role, className, children }: { tone?: "info" | "ok" | "warn" | "danger" | "sample"; title?: React.ReactNode; action?: React.ReactNode; icon?: React.ReactNode; role?: "status" | "alert" | "note"; className?: string; children?: React.ReactNode }) {
  return <div className={cx("ui-notice", className)} data-tone={tone} role={role || (tone === "danger" ? "alert" : undefined)}>
    {icon && <span className="ui-notice__icon" aria-hidden="true">{icon}</span>}
    <div className="ui-notice__text">{title && <b>{title}</b>}{children && <p>{children}</p>}</div>
    {action && <div className="ui-notice__action">{action}</div>}
  </div>;
}

/**
 * 한 화면 안에서 묶음을 바꾸는 탭. 메뉴 아래 한 단까지만 쓴다.
 * 고른 탭만 Tab 키로 들어가고, 화살표·Home·End로 옮기면 바로 바뀐다.
 * `idBase`를 주면 탭에 `{idBase}-tab-{값}` id와 `aria-controls="{idBase}-panel"`이 붙는다(패널은 `TabPanel`).
 */
export function Tabs<T extends string>({ label, options, value, onChange, idBase }: { label: string; options: { value: string; label: React.ReactNode; count?: number }[]; value: T; onChange: (v: NoInfer<T>) => void; idBase?: string }) {
  const list = useRef<HTMLDivElement>(null);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const last = options.length - 1;
    const next = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next].value as T);
    // 탭을 바꾸면 주소가 바뀌어 화면이 새로 그려지는 곳(학생 서재 등)도 있다. 그때는 옛 목록이 사라지므로
    // 같은 이름의 새 목록을 찾아, 새 탭이 골라진 뒤에 초점을 옮긴다.
    const focusTab = (tries: number) => requestAnimationFrame(() => {
      const root = list.current?.isConnected ? list.current : document.querySelector(`[role=tablist][aria-label="${CSS.escape(label)}"]`);
      const tab = root?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next];
      if (tab?.getAttribute("aria-selected") === "true" || tries === 0) tab?.focus();
      else focusTab(tries - 1);
    });
    focusTab(5);
  };
  return <div ref={list} className="ui-tabs" role="tablist" aria-label={label}>
    {options.map((o, i) => <button key={o.value} type="button" role="tab" aria-selected={o.value === value} tabIndex={o.value === value || (i === 0 && !options.some(x => x.value === value)) ? 0 : -1}
      id={idBase ? `${idBase}-tab-${o.value}` : undefined} aria-controls={idBase ? `${idBase}-panel` : undefined}
      onClick={() => onChange(o.value as T)} onKeyDown={e => onKey(e, i)}>
      {o.label}{o.count !== undefined && <span className="num">{o.count}</span>}
    </button>)}
  </div>;
}
/** `Tabs`의 `idBase`와 짝을 이루는 패널. 지금 고른 탭의 이름으로 읽힌다. */
export function TabPanel({ idBase, value, className, children }: { idBase: string; value: string; className?: string; children: React.ReactNode }) {
  return <div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-tab-${value}`} tabIndex={0} className={className}>{children}</div>;
}

/** 숫자 하나를 크게 보여 주는 칸. 여러 개는 <div className="ui-stats">로 묶는다. */
export function Stat({ value, label, hint, tone }: { value: React.ReactNode; label: React.ReactNode; hint?: React.ReactNode; tone?: "today" | "warn" | "danger" }) {
  return <div className="ui-stat" data-tone={tone}><b className="num">{value}</b>{label}{hint && <small>{hint}</small>}</div>;
}

/** 표가 화면보다 넓을 때 표만 옆으로 밀리게 하는 틀. 안에 <table className="ui-table">을 넣는다. */
export function TableWrap({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="ui-tablewrap" role="region" aria-label={label} tabIndex={0}>{children}</div>;
}

/** 이름과 값을 나란히 적는 목록. */
export function KeyValues({ items, className }: { items: { k: React.ReactNode; v: React.ReactNode }[]; className?: string }) {
  return <dl className={cx("ui-kv", className)}>{items.map((it, i) => <div key={i}><dt>{it.k}</dt><dd>{it.v}</dd></div>)}</dl>;
}

/** 눌러서 펼치는 묶음. heading을 주면 제목을 그 단계의 제목 태그로 둔다(화면에 바로 놓는 카드 묶음).
 *  열릴 때 내용을 불러와야 하면 onToggle을 쓴다. */
export function Disclosure({ summary, aside, open, hidden, heading, onToggle, className, titleClassName, children, ...rest }: {
  summary: React.ReactNode; aside?: React.ReactNode; open?: boolean; hidden?: boolean; heading?: "h2" | "h3";
  onToggle?: React.ReactEventHandler<HTMLDetailsElement>; className?: string; titleClassName?: string; children?: React.ReactNode;
} & { "data-level"?: string }) {
  const Title = heading || "span";
  return <details className={cx("ui-disc", className)} open={open} hidden={hidden} onToggle={onToggle} {...rest}>
    <summary><Title className={cx("ui-disc__title", titleClassName)}>{summary}</Title>{aside}<ChevronDown className="ui-disc__chev" size={20} aria-hidden="true" /></summary>
    <div className="ui-disc__body">{children}</div>
  </details>;
}

/** 기다리는 동안 보여 주는 표시. */
export function Busy({ label = "불러오는 중이에요" }: { label?: string }) {
  return <p className="ui-busy" role="status"><i aria-hidden="true" />{label}</p>;
}

/**
 * 실제 화면 부품을 가상 자료로 그려 작게 줄여 보여 주는 틀(소개 화면용).
 * 안쪽은 `width`×`height` 크기로 그린 뒤 틀 너비에 맞춰 transform으로 줄이고, 틀 높이는 비율로 정해 바깥 레이아웃을 밀지 않는다.
 * 안쪽은 inert·aria-hidden이라 누르거나 읽히지 않는다. 대신 `description`이 그림 설명으로 옆(아래)에 붙는다.
 * `defer`(기본)이면 화면 가까이 올 때 처음 그린다. `overlay`는 축소된 화면 위에 겹치는 층(누를 수 있음)으로, 위치는 퍼센트로 잡는다.
 */
export function ScreenPreview({ description, width = 720, height = 540, defer = true, className, overlay, children }: {
  description: React.ReactNode; width?: number; height?: number; defer?: boolean; className?: string; overlay?: React.ReactNode; children: React.ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const [shown, setShown] = useState(!defer);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / width);
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    let io: IntersectionObserver | null = null;
    if (!shown) {
      if (typeof IntersectionObserver === "undefined") setShown(true);
      else {
        io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setShown(true); io?.disconnect(); } }, { rootMargin: "200px 0px" });
        io.observe(el);
      }
    }
    return () => { ro?.disconnect(); io?.disconnect(); };
  }, [width, shown]);
  // React 18은 inert 속성을 모르므로 직접 단다.
  useEffect(() => { screen.current?.setAttribute("inert", ""); }, [shown]);
  return <figure className={cx("ui-preview", className)}>
    <div ref={frame} className="ui-preview__frame" style={{ aspectRatio: `${width} / ${height}` }}>
      {shown && <div ref={screen} className="ui-preview__screen" aria-hidden="true"
        style={{ width, height, transform: `scale(${scale || 0})`, visibility: scale ? undefined : "hidden" }}>{children}</div>}
      {shown && overlay && <div className="ui-preview__overlay">{overlay}</div>}
    </div>
    <figcaption className="ui-preview__caption">{description}</figcaption>
  </figure>;
}

/** Read X 로고(심볼과 글자가 한 그림). 밝은 바탕에서는 기본, 짙은 바탕에서는 reverse. */
export function Brand({ reverse, height = 32 }: { reverse?: boolean; height?: number }) {
  return <span className="ui-brand">
    <img src={`${brandBase}${reverse ? "read-x-wordmark-reverse.svg" : "read-x-wordmark.svg"}`} alt="Read X" height={height} style={{ height }} />
  </span>;
}

/** 메뉴가 없는 공개 화면(첫 화면, 로그인, 안내문)의 틀. */
export function PublicShell({ home = "#/", nav, actions, footer, narrow, children }: { home?: string; nav?: React.ReactNode; actions?: React.ReactNode; footer?: React.ReactNode; narrow?: boolean; children: React.ReactNode }) {
  return <div className="ui-public">
    <header className="ui-public__bar">
      <a href={home} aria-label="Read X 첫 화면"><Brand /></a>
      {nav}
      {actions && <div className="ui-public__actions">{actions}</div>}
    </header>
    <main className="ui-public__main" data-narrow={narrow || undefined} id="main-content" tabIndex={-1}>{children}</main>
    {footer && <footer className="ui-public__foot">{footer}</footer>}
  </div>;
}

/** href를 주면 주소가 있는 링크로, 없으면 onNavigate를 부르는 버튼으로 그린다. */
export type NavItem = { id: string; label: string; icon: React.ReactNode; badge?: number; href?: string };
/** 메뉴가 있는 화면의 틀. 넓으면 왼쪽 메뉴, 세로 태블릿이면 아래 탭. */
const badge = (item: NavItem) => !!item.badge && <b className="ui-nav__badge num" aria-label={`${item.badge}개`}>{item.badge}</b>;
export function AppShell({ tone = "student", band, items, current, onNavigate, home, profile, menu, banner, children }: {
  tone?: "student" | "adult"; band?: Band; items: NavItem[]; current: string; onNavigate?: (id: string) => void; home?: string;
  profile: { name: string; sub: string }; menu: React.ReactNode; banner?: React.ReactNode; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <div className="ui-shell" data-tone={tone} data-band={band}>
    <nav className="ui-nav" aria-label="주 메뉴">
      <a className="ui-nav__logo" href={home || "#/"} aria-label="Read X 리드엑스">
        <img className="ui-nav__symbol" src={`${brandBase}readx-symbol.svg`} alt="" width={44} height={44} />
        <img className="ui-nav__wordmark" src={`${brandBase}read-x-wordmark-reverse.svg`} alt="" height={34} />
      </a>
      <ul className="ui-nav__items">
        {items.map(item => <li key={item.id}>
          {item.href
            ? <a className="ui-nav__item" href={item.href} aria-current={item.id === current ? "page" : undefined}>{item.icon}<span>{item.label}</span>{badge(item)}</a>
            : <button type="button" className="ui-nav__item" aria-current={item.id === current ? "page" : undefined} onClick={() => onNavigate?.(item.id)}>{item.icon}<span>{item.label}</span>{badge(item)}</button>}
        </li>)}
      </ul>
      <div className="ui-nav__me">
        <button type="button" className="ui-nav__mebtn" aria-haspopup="dialog" aria-expanded={open} aria-label={`${profile.name} 메뉴 열기`} onClick={() => setOpen(v => !v)}>
          <Avatar name={profile.name} />
          <span className="ui-nav__metext">{profile.name}<small>{profile.sub}</small></span>
        </button>
        <Popover open={open} onClose={() => setOpen(false)} label="내 메뉴">{menu}</Popover>
      </div>
    </nav>
    <main className="ui-main" id="main-content" tabIndex={-1}><div className="ui-page">{banner}{children}</div></main>
  </div>;
}

/** 메뉴가 있는 틀 안에서 잠시 메뉴를 숨기고 한 가지에 집중하게 한다(시험 응시, 진단 등). */
export function useImmersive(on: boolean) {
  useEffect(() => {
    if (!on) return;
    document.documentElement.dataset.immersive = "true";
    return () => { delete document.documentElement.dataset.immersive; };
  }, [on]);
}

/** 읽기 수업, 모의고사, 진단처럼 한 가지에 집중하는 화면의 틀. */
export function FocusShell({ band, left, center, right, children }: { band?: Band; left: React.ReactNode; center?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  return <div className="ui-focus" data-band={band}>
    <header className="ui-focus__bar">
      <div className="ui-focus__left">{left}</div>
      <div>{center}</div>
      <div className="ui-focus__right">{right}</div>
    </header>
    <main className="ui-focus__body" id="main-content" tabIndex={-1}>{children}</main>
  </div>;
}
