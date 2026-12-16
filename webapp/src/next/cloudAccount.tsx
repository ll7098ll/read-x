import { createContext, useContext } from "react";

/**
 * Firebase 계정으로 들어온 사람의 표시 정보. 체험판과 로컬 계정 서버 빌드에서는 값이 없다(null).
 * Firebase SDK를 불러오지 않는 파일이라 어느 빌드에서나 가져와도 번들이 커지지 않는다.
 * 값은 components/auth/FirebaseAuthGate가 채우고, 틀(next/shell)이 읽어 메뉴와 배너를 바꾼다.
 */
export type CloudRole = "student" | "parent" | "teacher" | "director";
export type CloudAccount = {
  name: string;
  role: CloudRole;
  grade: number | null;
  /** 소속 학원 이름. 아직 없으면 null. */
  academyName: string | null;
  /** 학원 소속을 다 확인했는지. 확인 전에는 '학원 연결하기'를 권하지 않는다. */
  academyReady: boolean;
  /** 학습 기록을 계정에 올리는 상태. 기록을 불러오기 전에는 null. */
  sync: { state: "idle" | "saving" | "saved" | "error"; message: string } | null;
  signOut: () => void;
};

const CloudAccountContext = createContext<CloudAccount | null>(null);
export const CloudAccountProvider = CloudAccountContext.Provider;
export const useCloudAccount = () => useContext(CloudAccountContext);

export const cloudRoleLabels: Record<CloudRole, string> = { student: "학생", parent: "보호자", teacher: "교사", director: "원장" };
export const cloudPaths = { login: "#/login", academy: "#/academy", assignments: "#/assignments", reports: "#/reports", billing: "#/billing" } as const;
