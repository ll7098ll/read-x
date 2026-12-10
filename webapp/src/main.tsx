import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { firebaseMode } from "./services/appMode";
import "./index.css";
import "./brand.css";
import "./learning-journey.css";

// Only the firebase build loads the SDK and requires an account before showing the product.
const AuthGate = firebaseMode
  ? React.lazy(() => import("./components/auth/FirebaseAuthGate"))
  : null;

ReactDOM.createRoot(document.getElementById("root")!).render(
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
import "./readability.css";
import "./curriculum.css";
import "./reading-scaffold.css";
import "./progressive-reading.css";
import "./academy-demo.css";
import "./report.css";
import "./student-assessment.css";
import "./thinking-experience.css";
import "./reading-garden.css";
import "./read-x-tokens.css";
import "./read-x.css";
import "./product-ui.css";
