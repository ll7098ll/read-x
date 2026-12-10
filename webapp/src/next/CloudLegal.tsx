import React from "react";
import { Card, Chip, Notice, PageHeader, PublicShell } from "../ui";
import { cloudLegal, type CloudLegalDocuments } from "../data/cloudLegal";
import "./cloud.css";

/**
 * Firebase 서비스의 개인정보 처리방침·이용조건 화면(`#/legal`). 로그인 전에도, 프로필을 만들기 전에도 열린다.
 * 본문은 `data/cloudLegal.ts`의 확정 문서만 보여 주고, 아직 없으면 '게시 전'이라고 알린다.
 */
export function CloudLegal({ documents = cloudLegal, back = { href: "#/", label: "첫 화면으로" } }: {
  documents?: CloudLegalDocuments | null; back?: { href: string; label: string };
}) {
  const pending = <Chip tone="warn">게시 전</Chip>;
  return <PublicShell narrow actions={<a className="ui-btn ui-btn--ghost" href={back.href}>{back.label}</a>}>
    <PageHeader title="개인정보 처리방침과 이용조건"
      sub={documents ? <span className="num">버전 {documents.version} · 시행일 {documents.effectiveDate}</span> : undefined} />
    {!documents && <Notice tone="warn" title="아직 게시 전입니다">
      개인정보 처리방침과 이용조건 전문을 준비하고 있습니다. 전문을 게시하기 전에는 실제 학생의 이름·연락처 같은 개인정보를 입력하지 마세요.
    </Notice>}
    <Card title="개인정보 처리방침" aside={documents ? undefined : pending}>
      {documents ? <p className="cl-doc">{documents.privacyPolicy}</p> : <p className="cl-doc__empty">게시된 처리방침이 없습니다.</p>}
    </Card>
    <Card title="이용조건" aside={documents ? undefined : pending}>
      {documents ? <>
        {documents.importantTerms && <>
          <h3 className="cl-doc__part">중요 이용조건</h3>
          <p className="cl-doc"><strong>{documents.importantTerms}</strong></p>
          <h3 className="cl-doc__part">이용조건 전문</h3>
        </>}
        <p className="cl-doc">{documents.terms}</p>
      </> : <p className="cl-doc__empty">게시된 이용조건이 없습니다.</p>}
    </Card>
  </PublicShell>;
}
