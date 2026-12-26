/** Sürüm notları: yayın betiği, Discord duyurusu, botun `/sürüm` cevabı ve uygulamadaki "Neler yeni" ortak kullanır. */

/** GitHub'da tek metin durur: önce İngilizce, bu başlığın altında Türkçe. */
const TURKISH = "### Türkçe";

export const joinNotes = (en: string, tr: string) => [en.trim(), tr.trim() && `${TURKISH}\n\n${tr.trim()}`].filter(Boolean).join("\n\n");

/** Notların o dildeki yarısı. Tek dilde yazılmış eski sürümlerde metnin tamamı. */
export function notesIn(lang: "tr" | "en", notes: string): string {
  const text = notes.replace(/\r\n/g, "\n").trim();
  const at = text.split("\n").findIndex((l) => l.trim() === TURKISH);
  if (at < 0) return text;
  const lines = text.split("\n");
  return (lang === "tr" ? lines.slice(at + 1) : lines.slice(0, at)).join("\n").trim();
}

/** Tek paragraf yazılmış notları cümle cümle maddeler; satırlara bölünmüş notlara dokunmaz. */
export function bullets(notes: string): string {
  const text = notes.trim();
  if (text.includes("\n")) return text;
  return text
    .split(/(?<=[.!])\s+(?=\p{Lu})/u)
    .map((s) => `- ${s}`)
    .join("\n");
}

/** Maddelenmiş notlar; Discord bir mesajda en çok 4000 karakter alıyor, uzunsa tam satırdan kesilir. */
export function shortNotes(notes: string, max = 3000): string {
  const list = bullets(notes);
  if (list.length <= max) return list;
  const cut = list.lastIndexOf("\n", max);
  return `${list.slice(0, cut > 0 ? cut : max)}\n- …`;
}
