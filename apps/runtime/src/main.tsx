import ReactDOM from "react-dom/client";
import { StrictMode } from "react";
import { RuntimeApp } from "./runtime-app";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <RuntimeApp />
  </StrictMode>
);
