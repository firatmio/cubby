type Key = Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

/** Ctrl ile: yenile, yazdır, bul, kaydet, kaynağı gör, indirilenler, geçmiş, dosya aç, yakınlaştır… */
const CTRL = new Set(["r", "p", "f", "g", "s", "u", "j", "h", "o", "d", "e", "k", "l", "n", "t", "w", "+", "-", "=", "0", "f5"]);
const CTRL_SHIFT = new Set(["r", "p", "g", "s", "o", "n", "t", "w", "b", "delete", "+", "-", "=", "0", "f5"]);
const PLAIN = new Set(["f3", "f5", "f7", "browserback", "browserforward", "browserrefresh", "browsersearch", "browserhome", "browserfavorites"]);

/**
 * WebView'in kendi kısayolu mu (uygulamada işi yok). Geliştirici araçları yalnız geliştirirken açık.
 * Yalnız tarayıcının davranışı kapanır; aynı tuşu dinleyen uygulama kodu çalışmaya devam eder.
 */
export function isBrowserKey(e: Key, dev: boolean): boolean {
  const key = e.key.toLowerCase();
  if (key === "f12") return !dev;
  // AltGr = Ctrl+Alt: Türkçe klavyede @, #, € yazarken; dokunulmaz.
  if (e.ctrlKey && e.altKey) return false;
  if (e.ctrlKey) {
    if (e.shiftKey && (key === "i" || key === "j" || key === "c")) return !dev;
    return (e.shiftKey ? CTRL_SHIFT : CTRL).has(key);
  }
  if (e.altKey) return key === "arrowleft" || key === "arrowright" || key === "home";
  return PLAIN.has(key);
}
