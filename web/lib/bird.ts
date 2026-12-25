/**
 * Videolarda ve örneklerde görünen davet kodu (`K7M-2QX`): hiçbir dünyaya verilmez, yazana kuşun
 * mektubunu ve bir kez "412 Gün" rozetini getirir. Site ve uygulama aynı metinleri kullanır.
 */

import type { Lang } from "./i18n.js";

export const BIRD_CODE = "K7M2QX";
/** Rozetin kimliği (`emblem_specials.special`). Kalıcı. */
export const BIRD_BADGE = "412";
/** Karşılama sayfası; başka yazılışlar (`/join/k7m2qx`) buraya yönlenir. */
export const BIRD_PATH = "/join/K7M-2QX";

const tr = {
  title: "Bu kodu nereden bulduğunu biliyoruz.",
  text: "Kuş uzun yoldan geldi, sana da küçük bir şey getirdi.",
  needAccount: "Rozet Cubby hesabına yazılır. Hesabın yoksa hemen açabilirsin.",
  take: "Rozeti al",
  gotTitle: "412 Gün rozeti senin",
  gotText: "100 CC de hesabına eklendi. Rozeti profilindeki vitrine koyabilirsin.",
  hadTitle: "Kuş seni hatırlıyor.",
  hadText: "412 Gün rozeti zaten sende.",
  toShelf: "Vitrine koy",
  ownWorld: "Kendi dünyanı aç",
  profile: "Profilimi gör",
  failed: "Rozet şu an alınamadı. İnternetini kontrol edip tekrar dene; kuş bekler.",
  alt: "Gün batımında, ayağında bir mektupla uçan yeşil kuş",
};

export const BIRD_TEXT: Record<Lang, typeof tr> = {
  tr,
  en: {
    title: "We know where you found this code.",
    text: "The bird came a long way, and it brought you a little something.",
    needAccount: "The badge goes to your Cubby account. If you don't have one, you can create it right away.",
    take: "Get the badge",
    gotTitle: "The 412 Days badge is yours",
    gotText: "100 CC is in your account too. You can put the badge in your profile showcase.",
    hadTitle: "The bird remembers you.",
    hadText: "You already have the 412 Days badge.",
    toShelf: "Put it in my showcase",
    ownWorld: "Open your own world",
    profile: "See my profile",
    failed: "Couldn't get the badge right now. Check your internet and try again; the bird will wait.",
    alt: "A green bird flying at sunset with a letter in its feet",
  },
};
