/**
 * `/join`: davet koduyla katılma sayfası. Arka planda maden (meşaleler, cevherler, sırada bekleyen
 * kafalar); ortada ana sayfadakinin aynısı kod kutuları ve davet kartı (`join-widget.ts`). Betik yoksa
 * form davet sayfasına gider.
 */

import type { Lang } from "./i18n.js";
import { JOIN_CSS, JOIN_SCRIPT, JOIN_TEXT, joinData, joinWidgetHtml } from "./join-widget.js";
import { SCENE_CSS, sceneHtml } from "./scene.js";
import { DOWNLOAD_PATH, documentHtml, esc as e, type HeaderUser } from "./theme.js";

const TEXT = {
  tr: {
    title: "Davet koduyla katıl",
    desc: "Arkadaşının attığı 6 karakterlik kodu yaz; dünyayı, açık olup olmadığını ve seni kimin çağırdığını gör.",
    noCubby: "Cubby'n yok mu?",
    get: "Bir dakikada kur",
  },
  en: {
    title: "Join with an invite code",
    desc: "Type the 6-character code your friend sent and see the world, whether it's open and who's inviting you.",
    noCubby: "No Cubby yet?",
    get: "Install it in a minute",
  },
};

/** Kod kutuları ve davet kartı ana sayfadakinin aynısı; yalnız yerleşim ve okunurluk burada. */
const STYLE = `
.auth>.page.jp{display:grid;grid-template-columns:minmax(0,640px);justify-content:center;align-content:center;padding:72px var(--m,24px) 170px;text-align:center}
.jp h1{margin:0;font-size:clamp(38px,5vw,64px);line-height:1.02;letter-spacing:-.035em;text-shadow:0 4px 30px rgba(0,0,0,.5)}
.jp .lead{max-width:52ch;margin:14px auto 0;color:rgba(255,255,255,.85);font-size:17px;text-shadow:0 1px 12px rgba(0,0,0,.5)}
.jp #join{margin-top:34px;text-align:left}
.jp .cells span{box-shadow:0 12px 30px rgba(0,0,0,.35)}
.jp .cells span.c{box-shadow:inset 0 0 0 2px var(--accent),0 12px 30px rgba(0,0,0,.35)}
.jp .jmsg,.jp .try{color:rgba(255,255,255,.85);text-align:center;text-shadow:0 1px 10px rgba(0,0,0,.6)}
.jp .found{box-shadow:0 24px 60px rgba(0,0,0,.45)}
.jp .get{margin-top:26px;color:rgba(255,255,255,.85);font-size:15px;text-shadow:0 1px 10px rgba(0,0,0,.6)}
.jp .get a{color:#fff;font-weight:650}
@media (max-width:640px){.auth>.page.jp{padding-top:40px}}
`;

export function joinPage(lang: Lang, origin: string, nonce: string, user: HeaderUser = null): string {
  const t = TEXT[lang];
  const j = JOIN_TEXT[lang];
  const body = `<div class="auth">${sceneHtml("mine", lang)}<main class="page jp">
<section>
<h1>${e(j.joinTitle)}</h1>
<p class="lead">${e(j.joinLead)}</p>
<div id="join" data-ui>${joinWidgetHtml(lang)}</div>
<p class="get">${e(t.noCubby)} <a href="${DOWNLOAD_PATH}">${e(t.get)} →</a></p>
</section>
</main></div>
<script type="application/json" id="jtext">${JSON.stringify(joinData(lang)).replace(/</g, "\\u003c")}</script>`;
  return documentHtml(
    {
      lang,
      head: { title: `${t.title} • Cubby`, desc: t.desc, url: `${origin}/join`, image: `${origin}/icon.png` },
      path: "/join",
      header: { user, active: "join" },
      style: JOIN_CSS + SCENE_CSS + STYLE,
      script: { nonce, code: `${JOIN_SCRIPT}initJoin(document.getElementById("join"),JSON.parse(document.getElementById("jtext").textContent));` },
    },
    body,
  );
}
