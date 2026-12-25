import { Component, type ErrorInfo, type ReactNode } from "react";
import { getT } from "../i18n";
import { reportError } from "../lib/api";
import { hideSplash } from "../shell/splash";
import { Button } from "./Button";
import styles from "./ErrorBoundary.module.css";

/** Çizim hatası boş pencere bırakmasın: hata raporlanır, oyuncu tek düğmeyle devam eder. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    hideSplash();
    reportError(false, "react", String(error?.message ?? error), `${error?.stack ?? ""}\n${info.componentStack ?? ""}`);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const t = getT().crash;
    return (
      <main className={styles.page} role="alert" data-tauri-drag-region>
        <h1>{t.title}</h1>
        <p>{t.text}</p>
        <Button onClick={() => window.location.reload()}>{t.reload}</Button>
      </main>
    );
  }
}
