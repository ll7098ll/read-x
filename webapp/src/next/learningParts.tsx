import React from "react";
import { Notice, cx } from "../ui";
import "./learning.css";

/** 로그인한 읽기 학습 화면(수업, 진단, 코스, 파일럿)이 함께 쓰는 작은 조각. */

/** 화면 맨 위로. 메뉴가 있는 틀에서는 본문 칸이 따로 스크롤된다. */
export const toTop = () => {
  window.scrollTo(0, 0);
  document.getElementById("main-content")?.scrollTo({ top: 0 });
};

/** 하나(radio) 또는 여럿(checkbox)을 고르는 선택지 한 줄. */
export function Choice({ type = "radio", className, children, ...rest }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & { type?: "radio" | "checkbox"; children: React.ReactNode }) {
  return <label className={cx("ln-choice", className)}><input type={type} {...rest} /><span>{children}</span></label>;
}

/** 문단 번호가 붙은 지문. 조용한 흰 면에 잉크 글자만 쓴다. */
export function Passage({ title, paragraphs, className }: { title?: React.ReactNode; paragraphs: React.ReactNode[]; className?: string }) {
  return <article className={cx("ln-passage", className)}>
    {title && <h3>{title}</h3>}
    {paragraphs.map((text, i) => <p key={i}><b className="num">{i + 1}</b>{text}</p>)}
  </article>;
}

/** 카드 안의 작은 소제목. */
export function Sub({ as: Tag = "h3", children }: { as?: "h3" | "h4" | "h5"; children: React.ReactNode }) {
  return <Tag className="ln-h">{children}</Tag>;
}

/** 요청이 안 됐을 때의 안내. */
export function Fail({ message, action }: { message?: string; action?: React.ReactNode }) {
  return message ? <Notice tone="danger" action={action}>{message}</Notice> : null;
}

/** 이름표가 붙은 선택 묶음(fieldset). */
export function Group({ legend, className, children, ...rest }: React.FieldsetHTMLAttributes<HTMLFieldSetElement> & { legend: React.ReactNode }) {
  return <fieldset className={cx("ln-group", className)} {...rest}><legend>{legend}</legend>{children}</fieldset>;
}
