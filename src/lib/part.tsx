import { lazy, useState, type ComponentType } from "react";

type Load = () => Promise<ComponentType>;

const waiting: Load[] = [];

/**
 * Kodu ayrı parçada duran ekran: açılışı yavaşlatmaz. `preloadParts` onu boş zamanda önden getirir;
 * gelmişse ilk çizimde hazırdır (yalın `lazy` hazır parçayı da bir kez boş çizer).
 */
export function part(load: Load): ComponentType {
  let ready: ComponentType | null = null;
  const get: Load = () => load().then((c) => (ready = c));
  const Late = lazy(() => get().then((c) => ({ default: c })));
  waiting.push(get);
  return function Part() {
    // Ekran bir kez seçilir: kod sonradan gelince yeniden kurulmasın.
    const [Screen] = useState<ComponentType>(() => ready ?? Late);
    return <Screen />;
  };
}

/** Parçaları birer birer, uygulama boştayken getirir; sayfaya ilk basışta beklenmez. */
export function preloadParts() {
  const idle = "requestIdleCallback" in window ? (f: () => void) => requestIdleCallback(f, { timeout: 4000 }) : (f: () => void) => setTimeout(f, 200);
  const next = () => {
    const get = waiting.shift();
    // Gelmezse sayfa açılınca yeniden denenir.
    if (get) idle(() => void get().catch(() => null).then(next));
  };
  next();
}
