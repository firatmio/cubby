/**
 * `/download`: Cubby'yi indirme sayfası. İndirmeye basınca 3B sahnede boş adaya ev kurulur (`kopru.ts`, `insa.js`);
 * sahne açılamazsa sabah çayırı: kafalar zeminde sıra bekler, ortada tek bir büyük indirme düğmesi ve kurulumun üç adımı. Dosyanın kendisi
 * `/download/windows`'tan (`api/download.ts`, sabit küçük indiriciye yönlendirir); altındaki küçük
 * bağlantı `/download/windows/full` ile son tam kurulum dosyasını verir.
 *
 * Telefon ve tablette Cubby çalışmaz: `<html>` `mob` sınıfını alır, indirme düğmesinin yerine bağlantıyı bilgisayara
 * gönderme (paylaşma, e-posta, kopyalama) gelir. Ayrım tarayıcıda yapılır, çünkü iPad kendini sunucuya Mac diye tanıtır.
 */

import type { Lang } from "./i18n.js";
import { KOPRU_CSS, kopruHead, kopruHtml } from "./kopru.js";
import { formatSize, type LatestRelease } from "./release.js";
import { SCENE_CSS, sceneHtml } from "./scene.js";
import { DOWNLOAD_FILE, DOWNLOAD_FULL, documentHtml, JOIN_PATH, esc as e, LOGO, RELEASES_URL, type HeaderUser } from "./theme.js";

const TEXT = {
  tr: {
    title: "Cubby'yi indir",
    desc: "Windows için Cubby: arkadaşlarınla Minecraft, kendi bilgisayarında. Ücretsiz ve açık kaynak.",
    lede: "Arkadaşlarınla Minecraft, kendi bilgisayarında.",
    button: "Windows için indir",
    facts: ["Windows 10 / 11", "Ücretsiz", "Açık kaynak", "Reklam yok"],
    version: (v: string) => `Sürüm ${v}`,
    stepsTitle: "Üç adımda hazır",
    steps: [
      ["İndir ve aç", "Windows \"bilinmeyen yayımcı\" derse: Ek bilgi › Yine de çalıştır."],
      ["Kur", "Bir dakika sürer. Sonra Cubby kendini kendisi günceller."],
      ["Dünyanı aç ya da katıl", "Yeni dünya kur, ya da arkadaşının 6 karakterlik koduyla gir."],
    ] as [string, string][],
    started: ["İndirme başlıyor", "Bitince inen dosyayı aç.", "Adan o sırada kuruluyor."],
    retry: "İnmediyse tekrar dene",
    full: "Tam kurulum dosyası",
    releases: "Tüm sürümler",
    haveCode: "Davet kodum var",
    mob: {
      lede: "Cubby Windows bilgisayarda çalışır. Bağlantıyı bilgisayarına gönder, oradan indir.",
      send: "Bilgisayarıma gönder",
      mail: "E-postayla gönder",
      copy: "Bağlantıyı kopyala",
      type: "Ya da bilgisayarında şu adresi aç:",
      subject: "Cubby'yi bilgisayarına indir",
      message: "Cubby'yi indirmek için bu bağlantıyı Windows bilgisayarında aç:",
      shared: ["Sıra bilgisayarında", "Gönderdiğin bağlantıyı orada aç ve Cubby'yi indir."],
      mailed: ["E-postan hazırlanıyor", "Kendi adresine yolla, sonra bilgisayarında aç."],
      copied: ["Bağlantı kopyalandı", "Kendine mesaj olarak at, sonra bilgisayarında aç."],
      failed: ["Kopyalanamadı", "Yukarıdaki adresi bilgisayarında elle yazabilirsin."],
      anyway: "Dosyayı yine de bu cihaza indir",
      steps: [
        ["Bağlantıyı gönder", "Kendine mesaj ya da e-posta at. Arkadaşına da gönderebilirsin."],
        ["Bilgisayarında aç ve kur", "Bir dakika sürer. Windows \"bilinmeyen yayımcı\" derse: Ek bilgi › Yine de çalıştır."],
        ["Dünyanı aç ya da katıl", "Yeni dünya kur, ya da arkadaşının 6 karakterlik koduyla gir."],
      ] as [string, string][],
    },
  },
  en: {
    title: "Download Cubby",
    desc: "Cubby for Windows: Minecraft with your friends, on your own computer. Free and open source.",
    lede: "Minecraft with your friends, on your own computer.",
    button: "Download for Windows",
    facts: ["Windows 10 / 11", "Free", "Open source", "No ads"],
    version: (v: string) => `Version ${v}`,
    stepsTitle: "Ready in three steps",
    steps: [
      ["Download and open", "If Windows says \"unknown publisher\": More info › Run anyway."],
      ["Install", "Takes a minute. After that, Cubby keeps itself up to date."],
      ["Open your world or join", "Create a new world, or join with your friend's 6-character code."],
    ] as [string, string][],
    started: ["Your download is starting", "When it's done, open the file.", "Your island is being built meanwhile."],
    retry: "Didn't start? Try again",
    full: "Full installer",
    releases: "All releases",
    haveCode: "I have a code",
    mob: {
      lede: "Cubby runs on Windows computers. Send the link to your computer and download it there.",
      send: "Send to my computer",
      mail: "Send by email",
      copy: "Copy link",
      type: "Or open this address on your computer:",
      subject: "Download Cubby on your computer",
      message: "Open this link on your Windows computer to download Cubby:",
      shared: ["Now over to your computer", "Open the link you sent there and download Cubby."],
      mailed: ["Your email is being prepared", "Send it to yourself, then open it on your computer."],
      copied: ["Link copied", "Message it to yourself, then open it on your computer."],
      failed: ["Couldn't copy", "You can type the address above on your computer."],
      anyway: "Download the file to this device anyway",
      steps: [
        ["Send the link", "Message or email it to yourself. You can send it to a friend too."],
        ["Open it on your computer and install", "Takes a minute. If Windows says \"unknown publisher\": More info › Run anyway."],
        ["Open your world or join", "Create a new world, or join with your friend's 6-character code."],
      ] as [string, string][],
    },
  },
};

const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12m0 0-5-5m5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const SEND = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5h18v11H3zM8.5 20.5h7M12 13.5V8.3m0 0-2.3 2.3M12 8.3l2.3 2.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const STYLE = `
.auth>.page.dlp{display:grid;grid-template-columns:minmax(0,880px);justify-content:center;align-content:center;padding:100px var(--m,24px) 150px}
.dlcard{justify-self:center;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);width:min(880px,100%);overflow:hidden;border:1px solid rgba(255,255,255,.1);border-radius:32px;background:rgba(30,30,30,.86);backdrop-filter:blur(22px) saturate(1.2);box-shadow:0 40px 100px rgba(20,10,30,.45)}
.dlmain{display:grid;align-content:start;gap:18px;padding:40px}
.dlmain .mark{width:56px;height:56px}.dlmain .mark svg{width:56px;height:56px}
.dlmain h1{margin:0;font-size:44px;line-height:1.05;letter-spacing:-.03em}
.dlmain p{margin:0;color:var(--text-2);font-size:17px}
.dlbtn{display:flex;align-items:center;gap:14px;height:64px;margin-top:6px;padding:0 26px;border-radius:999px;background:var(--accent);color:#10210a;font-size:18px;font-weight:700;text-decoration:none;box-shadow:0 10px 30px rgba(108,192,74,.35);transition:transform .2s,box-shadow .2s}
@media (hover:hover){.dlbtn:hover{transform:translateY(-2px);box-shadow:0 16px 36px rgba(108,192,74,.45)}}
@media (hover:hover){.dlbtn:active{transform:scale(.98)}}
.dlbtn svg{width:22px;height:22px;flex:none}
.full{justify-self:start;margin-top:-6px;color:var(--text-2);font-size:14px;font-weight:550;text-decoration:underline;text-decoration-color:rgba(255,255,255,.25);text-underline-offset:3px}
.full:hover{color:var(--text)}
.full small{color:var(--text-3);font-size:13px}
.facts{display:flex;flex-wrap:wrap;gap:6px 14px;margin:0;padding:0;list-style:none;color:var(--text-3);font-size:13px;font-weight:550}
.facts li+li::before{content:"·";margin-right:14px}
.dlside{display:grid;align-content:start;gap:16px;padding:40px;background:rgba(255,255,255,.04);border-left:1px solid rgba(255,255,255,.07)}
.dlside h2{margin:0;color:var(--text-2);font-size:13px;font-weight:650;letter-spacing:.06em;text-transform:uppercase}
.dlside ol{display:grid;gap:16px;margin:0;padding:0;list-style:none;counter-reset:s}
.dlside li{display:grid;grid-template-columns:34px 1fr;gap:2px 14px;counter-increment:s}
.dlside li::before{content:counter(s);grid-row:span 2;display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--surface-2);color:var(--text);font-weight:700}
.dlside b{font-size:15px;font-weight:650}
.dlside span{color:var(--text-2);font-size:14px;line-height:1.45}
.dlside .links{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
@media (max-width:820px){.dlcard{grid-template-columns:1fr}.dlside{border-left:0;border-top:1px solid rgba(255,255,255,.07)}.dlmain,.dlside{padding:26px}.dlmain h1{font-size:34px}.dlbtn{gap:10px;height:58px;padding:0 20px;font-size:16px;white-space:nowrap}.auth>.page.dlp{padding-top:24px;padding-bottom:170px}}
.dlgo{display:none;padding:14px 18px;border-radius:18px;background:rgba(108,192,74,.16);font-size:15px}
.dlgo i{display:none;font-style:normal}.k3 .dlgo i{display:inline}
.indi .dlgo{display:block;animation:dlgo .4s cubic-bezier(.2,.8,.2,1) both}@keyframes dlgo{from{opacity:0;transform:translateY(8px)}}
.dlgo b{display:block;color:var(--text);font-size:16px}.dlgo a{color:var(--text);font-weight:600;text-decoration:underline;text-underline-offset:3px}
.indi .dlside li:first-child::before{background:var(--accent);color:#10210a}
.k3 .insa{background:linear-gradient(#34486f,#d48d78 62%,#4c4659)}
.k3 .insa::before{background:linear-gradient(90deg,rgba(22,26,42,.84),rgba(22,26,42,.58) 34%,rgba(22,26,42,0) 60%)}
.k3 .auth{min-height:0;overflow:visible}.k3 .auth .scene{display:none}.k3 .auth .k3d{z-index:0}
.k3 .auth>.page.dlp{display:block;min-height:0;padding:0 var(--m) 72px}
.k3 .dlcard{display:block;width:auto;overflow:visible;border:0;border-radius:0;background:none;backdrop-filter:none;box-shadow:none}
.k3 .dlmain{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:16px;width:min(46%,560px);min-height:max(540px,calc(100svh - 150px));padding:92px 0 24px}
.k3 .dlmain .mark{display:none}.k3 .dlmain h1{font-size:clamp(40px,5vw,76px);line-height:1;letter-spacing:-.04em;text-shadow:0 2px 24px rgba(0,0,0,.3)}
.k3 .dlmain>p,.k3 .dlmain .full{color:rgba(255,255,255,.86)}.k3 .dlmain .full{margin-top:0}.k3 .dlmain .full small,.k3 .dlmain .facts{color:rgba(255,255,255,.72)}
.k3 .dlmain .facts{min-height:72px;align-content:flex-start}.k3 .indi .facts{display:none}
.k3 .dlgo{order:1;min-height:72px;background:rgba(24,34,30,.78)}
.k3 .dlside{gap:20px;padding:26px 28px;border:0;border-radius:var(--radius-card);background:var(--surface)}
.k3 .dlside ol{grid-template-columns:repeat(3,minmax(0,1fr));gap:28px}
.mobv,.mob .deskv{display:none!important}.mob .mobv{display:block!important}.mob .mobv.row{display:grid!important}.mob ol.mobv{display:grid!important}
.dlsend{display:grid;gap:10px;width:min(440px,100%);margin-top:6px}
.dlsend .dlbtn{justify-content:center;width:100%;margin:0;border:0;font-family:inherit;cursor:pointer}
.dlsend .row{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.dlsend .row .btn{height:48px;padding:0 12px;font-size:15px;white-space:nowrap}
.mob .facts li+li::before{display:none}
.nosh .dlsend .dlbtn{display:none}.nosh .dlsend .row .btn:first-child{background:var(--accent);color:#10210a}
.dladr{margin:0!important;font-size:14px!important;line-height:1.5}.dladr b{display:block;color:var(--text);font-size:17px;font-weight:650;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}
@media (max-width:900px){.k3 .insa::before{background:linear-gradient(rgba(22,26,42,.5),rgba(22,26,42,0) 30%)}.k3 .dlmain{justify-content:flex-start;width:auto;min-height:0;padding:calc(46svh - 24px) 0 32px}.k3 .dlmain h1{font-size:38px}.k3 .dlmain .dlbtn{align-self:stretch}.k3 .dlgo{align-self:stretch;background:rgba(108,192,74,.16)}.k3 .dlside ol{grid-template-columns:minmax(0,1fr);gap:16px}}
`;

/** İndirmeye basılınca sıradaki adım görünür (sahne olmasa da). */
const SCRIPT = `if(document.documentElement.classList.contains("mob")){const k=document.querySelector(".dlsend"),g=k.querySelector(".dlgo"),de=(b)=>{const [x,y]=JSON.parse(k.dataset[b]);g.replaceChildren(Object.assign(document.createElement("b"),{textContent:x}),y);k.classList.add("indi");if(b!=="failed")document.dispatchEvent(new Event("cubby:gonder"))},url=k.dataset.url;k.querySelector("[data-paylas]").addEventListener("click",()=>navigator.share({title:"Cubby",url}).then(()=>de("shared"),(e)=>{if(e.name!=="AbortError")kop()}));k.querySelector("[data-posta]").addEventListener("click",()=>de("mailed"));const kop=async()=>{try{await navigator.clipboard.writeText(url);de("copied")}catch(e){de("failed")}};k.querySelector("[data-kopya]").addEventListener("click",kop)}
document.querySelectorAll("[data-indir]").forEach((a)=>a.addEventListener("click",()=>{document.querySelector(".dlcard").classList.add("indi");const g=document.querySelector(".dlgo");g.querySelector("a").href=a.getAttribute("href");g.querySelector("b").textContent=g.dataset.t}));`;

/** `<head>`de çalışır ki düğme sonradan değişmesin. `nosh`: tarayıcıda paylaşma penceresi yok, e-posta öne geçer. */
const mobHead = (nonce: string) => `
<script nonce="${nonce}">(()=>{const n=navigator,c=document.documentElement.classList;if(/Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent)||(/Macintosh/.test(n.userAgent)&&n.maxTouchPoints>1)){c.add("mob");if(!n.share)c.add("nosh")}})()</script>`;

const stepList = (steps: [string, string][], cls: string) =>
  `<ol class="${cls}">${steps.map(([b, s]) => `<li><b>${e(b)}</b><span>${e(s)}</span></li>`).join("")}</ol>`;

export function downloadPage(lang: Lang, origin: string, release: LatestRelease | null, user: HeaderUser = null, nonce = ""): string {
  const t = TEXT[lang];
  const size = release ? formatSize(release.size) : "";
  const facts = [...(release ? [t.version(release.version)] : []), ...t.facts];
  const m = t.mob;
  const link = `${origin}/download`;
  const mailto = `mailto:?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(`${m.message}\n\n${link}`)}`;
  const said = (k: "shared" | "mailed" | "copied" | "failed") => `data-${k}="${e(JSON.stringify(m[k]))}"`;
  const send = `<div class="dlsend mobv row" data-url="${e(link)}" ${said("shared")} ${said("mailed")} ${said("copied")} ${said("failed")}>
<button class="dlbtn" type="button" data-paylas>${SEND}${e(m.send)}</button>
<div class="row mobv"><a class="btn ghost" data-posta href="${e(mailto)}">${e(m.mail)}</a><button class="btn ghost" type="button" data-kopya>${e(m.copy)}</button></div>
<p class="dladr">${e(m.type)} <b>${e(link.replace(/^https?:\/\//, ""))}</b></p>
<div class="dlgo" role="status"></div>
</div>`;
  const body = `<div class="auth">${nonce ? kopruHtml(nonce, "insa") : ""}${sceneHtml("dawn", lang)}<main class="page dlp">
<section class="dlcard">
<div class="dlmain">
<span class="mark">${LOGO}</span>
<h1>${e(t.title)}</h1>
<p class="deskv">${e(t.lede)}</p><p class="mobv">${e(m.lede)}</p>
${nonce ? send : ""}
<a class="dlbtn deskv" data-indir href="${DOWNLOAD_FILE}">${ARROW}${e(t.button)}</a>
<div class="dlgo deskv" role="status" data-t="${e(t.started[0]!)}"><b></b>${e(t.started[1]!)} <i>${e(t.started[2]!)}</i> <a href="${DOWNLOAD_FILE}">${e(t.retry)}</a></div>
<a class="full mobv" href="${DOWNLOAD_FILE}">${e(m.anyway)}</a>
<a class="full deskv" data-indir href="${DOWNLOAD_FULL}">${e(t.full)}${size ? ` <small>· ${e(size)}</small>` : ""}</a>
<ul class="facts">${facts.map((f) => `<li>${e(f)}</li>`).join("")}</ul>
</div>
<div class="dlside">
<h2>${e(t.stepsTitle)}</h2>
${stepList(t.steps, "deskv")}${stepList(m.steps, "mobv")}
<div class="links"><a class="btn sm ghost deskv" href="${RELEASES_URL}" rel="noopener">${e(t.releases)}</a><a class="btn sm ghost" href="${JOIN_PATH}">${e(t.haveCode)}</a></div>
</div>
</section>
</main></div>`;
  return documentHtml(
    {
      lang,
      head: { title: `${t.title} • Cubby`, desc: t.desc, url: `${origin}/download`, image: `${origin}/icon.png` },
      path: "/download",
      header: { user },
      style: SCENE_CSS + KOPRU_CSS + STYLE,
      ...(nonce && { headExtra: mobHead(nonce) + kopruHead(nonce), script: { nonce, code: SCRIPT } }),
    },
    body,
  );
}
