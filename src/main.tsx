import "./index.css";

import React from "react";
import ReactDOM from "react-dom/client";

import Builder from "./builder.tsx";
import CrashPage from "./components/crash.tsx";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <CrashPage>
      <Builder />
    </CrashPage>
  </React.StrictMode>,
);
