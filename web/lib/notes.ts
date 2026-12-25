/** Sürüm notları: Discord duyurusu (`scripts/discord.ts`) ve botun `/sürüm` cevabı ortak kullanır. */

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
