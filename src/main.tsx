import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { reportError } from "./lib/api";
import { blockBrowserDefaults } from "./shell/browserDefaults";
import { showWindow } from "./shell/splash";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import "./styles/global.css";

// Yakalanmayan hatalar: hata raporu (izin varsa).
window.addEventListener("error", (e) => {
  // Tarayıcının zararsız uyarısı, hata değil.
  if (e.message.startsWith("ResizeObserver loop")) return;
  reportError(false, "window", e.message, e.error instanceof Error ? e.error.stack : undefined);
});
window.addEventListener("unhandledrejection", (e) => {
  // Komut hataları (metin) `invoke`'ta zaten raporlandı.
  if (e.reason instanceof Error) reportError(false, "promise", e.reason.message, e.reason.stack);
});

blockBrowserDefaults();

// Pencere gizli açılır; koyu açılış ekranı boyanmışken gösterilir (beyaz kare görünmez).
showWindow();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
