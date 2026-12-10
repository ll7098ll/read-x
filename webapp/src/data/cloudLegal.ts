/**
 * Firebase 서비스에 게시하는 개인정보 처리방침과 이용조건.
 *
 * 검토를 마친 확정 본문만 넣는다. 본문을 임의로 지어 넣지 않는다.
 * 확정 본문을 받기 전에는 `null`로 두며, 그동안 문서 화면(`next/CloudLegal.tsx`)은 '게시 전'이라고 알린다.
 * 로컬 계정 서버의 게시 문서(`shared/privacy.mjs`의 `documents`)와 같은 구성이다. 본문은 줄바꿈을 그대로 보여 준다.
 */
export type CloudLegalDocuments = {
  /** 문서 버전. 예: '1.0' */
  version: string;
  /** 시행일. 예: '2027-01-01' */
  effectiveDate: string;
  /** 개인정보 처리방침 전문 */
  privacyPolicy: string;
  /** 이용조건 가운데 먼저 알려야 하는 중요 조건. 없으면 생략한다. */
  importantTerms?: string;
  /** 이용조건 전문 */
  terms: string;
};

export const cloudLegal: CloudLegalDocuments | null = null;
