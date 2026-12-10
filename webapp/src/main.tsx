import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { firebaseMode } from "./services/appMode";
import "./ui";

// Firebase 빌드에서만 SDK를 불러오고, 계정 확인을 마친 뒤 화면을 보여 준다.
const AuthGate = firebaseMode
  ? React.lazy(() => import("./components/auth/FirebaseAuthGate"))
  : null;

// 개발 중 파일을 고쳐 다시 불러올 때도 뿌리를 한 번만 만든다.
const host = document.getElementById("root") as HTMLElement & { readxRoot?: ReturnType<typeof ReactDOM.createRoot> };
(host.readxRoot ||= ReactDOM.createRoot(host)).render(
  <React.StrictMode>
    <ErrorBoundary>
      {AuthGate ? (
        <React.Suspense fallback={null}>
          <AuthGate>
            <App />
          </AuthGate>
        </React.Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </React.StrictMode>,
);
