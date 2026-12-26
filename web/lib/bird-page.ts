/** `/join/K7M-2QX`: kuşun mektubu ve "412 Gün" rozeti (`bird.ts`). */

import type { Account } from "./accounts.js";
import { action, page } from "./account-pages.js";
import { BIRD_BADGE, BIRD_TEXT } from "./bird.js";
import { SPECIALS } from "./emblems-data.js";
import { specialArt } from "./emblems.js";
import type { Lang } from "./i18n.js";
import { DOWNLOAD_PATH, esc as e } from "./theme.js";

export interface BirdPageView {
  lang: Lang;
  origin: string;
  me: Account | null;
  /** Rozet hesapta var. */
  has: boolean;
  /** Az önce alındı. */
  fresh: boolean;
}

const STYLE = `
.card.bird{padding:0;overflow:hidden;gap:0}
.bird-img{height:270px;overflow:hidden}
.bird-img img{display:block;width:100%;height:100%;object-fit:cover;object-position:60% 100%}
.bird-in{display:grid;gap:12px;padding:0 30px 30px}
.bird-badge{position:relative;width:92px;margin-top:-60px}
.bird-badge svg{display:block;width:100%;height:auto;filter:drop-shadow(0 6px 10px rgba(0,0,0,.5))}
.card.bird h1{font-size:26px;line-height:1.2}
.bird-act{display:grid;gap:10px;margin-top:12px}
.bird-act form{display:block}
@media (prefers-reduced-motion:no-preference){
.bird-img img{animation:birdfly 1.4s cubic-bezier(.22,1,.36,1) both}
.bird-badge{animation:birdbadge .6s .35s cubic-bezier(.22,1.4,.36,1) both}
}
@keyframes birdfly{from{transform:scale(1.14) translate(3%,-3%)}}
@keyframes birdbadge{from{opacity:0;transform:translateY(-26px) rotate(-8deg)}}
@media (max-width:520px){.bird-img{height:230px}.bird-in{padding:0 20px 22px}}
`;

export function birdPage(v: BirdPageView): string {
  const t = BIRD_TEXT[v.lang];
  const badge = SPECIALS.find((s) => s.id === BIRD_BADGE)!;
  const title = v.has ? (v.fresh ? t.gotTitle : t.hadTitle) : t.title;
  const text = v.has ? (v.fresh ? t.gotText : t.hadText) : t.text;
  const own = (primary: boolean) => `<a class="btn full${primary ? " primary" : ""}" href="${DOWNLOAD_PATH}">${e(t.ownWorld)}</a>`;
  const acts =
    v.has && v.me
      ? `${own(true)}<a class="btn full" href="/u/${e(v.me.handle)}">${e(t.profile)}</a>`
      : `<form method="post" action="${action("bird.take")}"><button class="btn primary full" type="submit">${e(t.take)}</button></form>${own(false)}`;
  return page(
    { ...v, path: "/join/K7M-2QX" },
    title,
    `<section class="card bird"><div class="bird-img"><img src="/site/kus.webp" width="920" height="564" alt="${e(t.alt)}"></div>
<div class="bird-in"><div class="bird-badge">${specialArt(badge)}</div>
<h1>${e(title)}</h1><p${v.fresh ? ' role="status"' : ""}>${e(text)}</p>${v.me ? "" : `<p>${e(t.needAccount)}</p>`}
<div class="bird-act">${acts}</div></div></section>`,
    undefined,
    true,
    STYLE,
  );
}
