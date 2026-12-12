import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { showWindow } from "./shell/splash";
import "./styles/global.css";

// Pencere gizli açılır; koyu açılış ekranı boyanmışken gösterilir (beyaz kare görünmez).
showWindow();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
