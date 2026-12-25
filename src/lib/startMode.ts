import type { Instance } from "./api";

export type StartMode = "start" | "join" | "solo";

/** Tek başına oynanabilir mi: eklentiler (Paper) yalnız sunucuda çalışır, ortak dünyanın kirası var. */
export const canSolo = (i: Instance) => i.loader !== "paper" && !i.shared;

/** Dünya başına son seçilen başlatma şekli; yoksa "Yalnız ben" dünyalarda tek başına, ötekilerde
 *  "Başlat ve katıl". */
export function loadStartMode(instance: Instance): StartMode {
  const fallback: StartMode = instance.solo && canSolo(instance) ? "solo" : "join";
  try {
    const v = localStorage.getItem(`startMode:${instance.id}`);
    if (v === "solo") return canSolo(instance) ? "solo" : "join";
    return v === "start" || v === "join" ? v : fallback;
  } catch {
    return fallback;
  }
}

export function saveStartMode(id: string, mode: StartMode) {
  try {
    localStorage.setItem(`startMode:${id}`, mode);
  } catch {
    // Kaydedilemezse yalnız bu oturumda hatırlanır.
  }
}
