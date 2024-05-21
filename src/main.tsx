import "react-widgets/styles.css";
import "./index.css";

import React from "react";
import ReactDOM from "react-dom/client";

import Builder from "./builder.tsx";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Builder />
  </React.StrictMode>,
);
