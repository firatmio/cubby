import { ClipboardPaste, Copy, Scissors, TextSelect } from "lucide-react";
import { getT } from "../i18n";
import { api } from "../lib/api";
import { isBrowserKey } from "../lib/browserKeys";
import { useContextMenu, type MenuItem } from "../ui/menuStore";

type Field = HTMLInputElement | HTMLTextAreaElement;

const TEXT_TYPES = new Set(["text", "search", "url", "email", "tel", "password", "number"]);

function fieldOf(target: EventTarget | null): Field | null {
  if (target instanceof HTMLTextAreaElement) return target;
  return target instanceof HTMLInputElement && TEXT_TYPES.has(target.type) ? target : null;
}

/** Panodaki yazı, Ctrl+V ile yapıştırılmış gibi: önce alanın kendi `paste`'i (kod kutuları) çalışır. */
async function paste(field: Field) {
  const text = await api.clipboardText();
  if (!text) return;
  field.focus({ preventScroll: true });
  const data = new DataTransfer();
  data.setData("text/plain", text);
  const own = !field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  // `insertText` geri alınabilir kalır ve React'in `onChange`'ini çalıştırır.
  if (!own) document.execCommand("insertText", false, text);
}

/** Yazı alanında ya da seçili yazıda Kes/Kopyala/Yapıştır; başka yerde menü yok. */
function openTextMenu(e: MouseEvent) {
  const t = getT().contextMenu;
  const field = fieldOf(e.target);
  const selected = field
    ? field.selectionStart !== null && field.selectionStart !== field.selectionEnd
    : !!window.getSelection()?.toString().trim();
  if (!field && !selected) return;
  const copy: MenuItem = {
    label: t.copy,
    icon: Copy,
    disabled: !selected,
    onSelect: () => void document.execCommand("copy"),
  };
  const locked = !!field && (field.readOnly || field.disabled);
  if (field && !field.disabled) field.focus({ preventScroll: true });
  useContextMenu.getState().open({
    x: e.clientX,
    y: e.clientY,
    label: t.textLabel,
    keepFocus: true,
    groups: !field
      ? [[copy]]
      : [
          [
            { label: t.cut, icon: Scissors, disabled: !selected || locked, onSelect: () => void document.execCommand("cut") },
            copy,
            { label: t.paste, icon: ClipboardPaste, disabled: locked, onSelect: () => paste(field).catch(console.error) },
          ],
          [{ label: t.selectAll, icon: TextSelect, disabled: !field.value, onSelect: () => field.select() }],
        ],
  });
}

/**
 * Uygulama bir tarayıcı penceresi gibi davranmasın: WebView'in sağ tık menüsü, yenile/yazdır/bul gibi
 * kısayolları, yakınlaştırma, orta tuşla kaydırma, resim/bağlantı sürükleme ve yazım denetimi kapalı.
 */
export function blockBrowserDefaults() {
  document.documentElement.spellcheck = false;

  window.addEventListener("contextmenu", (e) => {
    // Kendi menüsünü açan yer (dünya satırı) olayı zaten üstlendi.
    const handled = e.defaultPrevented;
    e.preventDefault();
    if (handled || (e.target as Element).closest?.("[data-context-menu]")) return;
    openTextMenu(e);
  });
  window.addEventListener("keydown", (e) => isBrowserKey(e, import.meta.env.DEV) && e.preventDefault(), true);
  window.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), { capture: true, passive: false });

  // Orta tuş: kaydırma imleci ve bağlantıyı yeni pencerede açma. 3/4: farenin geri/ileri tuşları.
  window.addEventListener("mousedown", (e) => e.button !== 0 && e.button !== 2 && e.preventDefault(), true);
  window.addEventListener("mouseup", (e) => e.button > 2 && e.preventDefault(), true);
  window.addEventListener("auxclick", (e) => e.button !== 2 && e.preventDefault(), true);

  // Sürükle-bırak uygulamada kullanılmıyor; bırakılan dosya ya da bağlantı sayfayı değiştirmesin.
  for (const type of ["dragstart", "dragover", "drop"] as const) window.addEventListener(type, (e) => e.preventDefault());
}
