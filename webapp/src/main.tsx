import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import "./ui";

// 개발 중 파일을 고쳐 다시 불러올 때도 뿌리를 한 번만 만든다.
const host = document.getElementById("root") as HTMLElement & { readxRoot?: ReturnType<typeof ReactDOM.createRoot> };
(host.readxRoot ||= ReactDOM.createRoot(host)).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
