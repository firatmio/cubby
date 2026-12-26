/**
 * Davet (`/join/:code`), Katıl (`/join`) ve indirme (`/download`) sayfalarının 3B sahneleri: ilk ikisinde sen, köprü
 * ve dünyayı açanın adası (`public/site/kopru.js`), indirmede kurulan ev (`insa.js`), profilde (`/u/ad`) kişinin adası (`ada.js`), girişte karlı bahçe kapısı (`kapi.js`). Ortak çizim `motor.js`te.
 * Sahne açılabiliyorsa `<html>` `k3` sınıfını alır ve yerleşim ona göre
 * değişir; betik, WebGL2 ya da ekran kartı yoksa sayfalar eski görünümünde (kapak, maden) kalır.
 */

import { esc } from "./theme.js";

/** `<head>`e: sahnenin açılıp açılamayacağına sayfa çizilmeden bakar, görünüm sonradan zıplamasın. */
export const kopruHead = (nonce: string) => `
<script nonce="${nonce}">try{if(document.createElement("canvas").getContext("webgl2",{failIfMajorPerformanceCaveat:true}))document.documentElement.classList.add("k3")}catch(e){}</script>`;

/** `ben`: bakan kişinin skini (yalnız `kopru`). */
export const kopruHtml = (nonce: string, sahne: "kopru" | "insa" | "ada" | "kapi" = "kopru", ben?: string | null) =>
  `<div class="k3d ${sahne}" aria-hidden="true"${ben ? ` data-ben="${esc(ben)}"` : ""}><canvas id="${sahne}"></canvas></div><script nonce="${nonce}" src="/site/motor.js" defer></script><script nonce="${nonce}" src="/site/${sahne}.js" defer></script>`;

export const KOPRU_CSS = `
.k3d{display:none}
.k3 .k3d{display:block;position:absolute;inset:0 0 auto;z-index:-1;height:100svh;overflow:hidden;background:linear-gradient(#0d1526,#2b3a58 60%,#151c2a)}
.k3d canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .7s}.k3d.on canvas{opacity:1}
.k3d::before{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(90deg,rgba(18,22,34,.82),rgba(18,22,34,.5) 34%,rgba(18,22,34,0) 58%)}
.k3d::after{content:"";position:absolute;inset:auto 0 0;z-index:1;height:24svh;background:linear-gradient(rgba(32,32,32,0),var(--bg))}
.k-ad{position:absolute;left:0;top:0;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,.42);color:#fff;font-size:13px;font-weight:600;white-space:nowrap;opacity:0;transition:opacity .3s}.k-ad.on{opacity:1}
.k-zz{position:absolute;left:0;top:0;color:#fff;font-weight:700;font-size:15px;opacity:0;transition:opacity .4s}.k-zz.on{opacity:.9}
.k-zz i{display:inline-block;margin-right:3px;font-style:normal;animation:kzz 2.4s ease-in-out infinite}.k-zz i:nth-child(2){font-size:19px;animation-delay:.3s}.k-zz i:nth-child(3){font-size:24px;animation-delay:.6s}
@keyframes kzz{0%{opacity:0;transform:translateY(6px)}40%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}
.k3 .bar{position:absolute;inset:0 0 auto;background:none}.k3 .bar .links,.k3 .bar .login,.k3 .bar .swap{color:rgba(255,255,255,.86)}
@media (max-width:900px){.k3 .k3d{height:46svh}.k3d::before{background:linear-gradient(rgba(18,22,34,.5),rgba(18,22,34,0) 30%)}.k3d::after{height:12svh}}
@media (prefers-reduced-motion:reduce){.k-zz i{animation:none}.k3d canvas{transition:none}}
`;
