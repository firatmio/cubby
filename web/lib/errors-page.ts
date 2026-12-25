/** Kurucunun hata sayfası (`/errors`, `/errors/<id>`). Rapor metinleri güvenilmez: hepsi kaçışlı. */

import { ago } from "./account-text.js";
import { KIND_LABEL, TABS, type Context, type Filter, type Group, type SavedReport, type Tab } from "./errors.js";
import { escapeHtml as e, layout } from "./html.js";
import type { Lang } from "./i18n.js";
import type { HeaderUser } from "./theme.js";

const T = {
  tr: {
    title: "Hatalar",
    lede: "İzin veren oyunculardan gelen raporlar. Aynı hatalar tek satırda.",
    tabs: { crashes: "Çökmeler", background: "Arka plan", command: "Gösterilen hatalar", resolved: "Çözülenler" } as Record<Tab, string>,
    version: "Sürüm",
    all: "Hepsi",
    code: "Rapor kodu",
    filter: "Süz",
    empty: "Burada hata yok.",
    times: (n: number) => `${n} kez`,
    installs: (n: number) => `${n} kurulumda`,
    back: "Bütün hatalar",
    resolve: "Çözüldü",
    reopen: "Yeniden aç",
    resolveHint: "Daha yeni bir sürümde tekrar görülürse kendiliğinden açılır ve e-posta gelir.",
    reports: "Son raporlar",
    mods: (n: number) => `${n} mod`,
    ctx: { os: "Sistem", lang: "Dil", mc: "Minecraft", loader: "Altyapı", launcher: "Launcher", exitCode: "Çıkış kodu", culprits: "Sorumlu" },
    fixed: "Cubby kendisi düzeltti",
  },
  en: {
    title: "Errors",
    lede: "Reports from players who agreed to send them. The same errors share one row.",
    tabs: { crashes: "Crashes", background: "Background", command: "Shown to players", resolved: "Resolved" } as Record<Tab, string>,
    version: "Version",
    all: "All",
    code: "Report code",
    filter: "Filter",
    empty: "No errors here.",
    times: (n: number) => (n === 1 ? "once" : `${n} times`),
    installs: (n: number) => (n === 1 ? "on 1 install" : `on ${n} installs`),
    back: "All errors",
    resolve: "Resolved",
    reopen: "Reopen",
    resolveHint: "If it shows up again in a newer version, it reopens on its own and you get an email.",
    reports: "Latest reports",
    mods: (n: number) => (n === 1 ? "1 mod" : `${n} mods`),
    ctx: { os: "System", lang: "Language", mc: "Minecraft", loader: "Loader", launcher: "Launcher", exitCode: "Exit code", culprits: "Culprit" },
    fixed: "Cubby fixed it",
  },
};

const STYLE = `
.errs{display:grid;gap:20px;width:100%;max-width:calc(960px + 2 * var(--m));margin:0 auto;padding:6vh var(--m) 80px}
.errs h1{margin:0;font-size:clamp(30px,4vw,44px);letter-spacing:-.03em;line-height:1.1}
.errs h2{margin:14px 0 0;font-size:20px}
.errs>p{color:var(--text-2)}
.tabs{display:flex;flex-wrap:wrap;gap:8px}
.tabs a{padding:9px 16px;border-radius:999px;background:var(--surface);color:var(--text-2);font-size:15px}
.tabs a[aria-current]{background:var(--surface-3);color:var(--text)}
.filter{display:flex;flex-wrap:wrap;align-items:end;gap:12px;margin:0}
.filter label{display:grid;gap:6px;color:var(--text-2);font-size:13px}
.filter select,.filter input{height:42px;padding:0 12px;border:1px solid var(--line-strong);border-radius:12px;background:var(--surface);color:var(--text);font:inherit;font-size:15px}
.filter .btn{height:42px}
.filter input{width:120px;font-family:var(--mono)}
.list{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.list a{display:grid;gap:4px;padding:16px 18px;border-radius:18px;background:var(--surface)}
.list a:hover{background:var(--surface-2)}
.list b{overflow-wrap:anywhere;font-weight:600}
.meta{color:var(--text-2);font-size:14px;overflow-wrap:anywhere}
.rep{display:grid;gap:10px;padding:18px;border-radius:18px;background:var(--surface)}
.rep dl{display:flex;flex-wrap:wrap;gap:4px 18px;margin:0;font-size:14px}
.rep dl div{display:flex;gap:6px}.rep dt{color:var(--text-3)}.rep dd{margin:0}
.rep pre{max-height:420px;margin:0;padding:14px;overflow:auto;border-radius:12px;background:var(--bg);color:var(--text-2);font:13px/1.55 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere}
.rep summary{cursor:pointer;color:var(--text-2);font-size:14px}
`;

export interface ErrorsBase {
  lang: Lang;
  origin: string;
  user: HeaderUser;
  now: number;
}

const page = (b: ErrorsBase, title: string, body: string) =>
  layout(
    b.lang,
    { title: `${title} • Cubby`, desc: title, url: b.origin, image: `${b.origin}/icon.png`, noindex: true },
    { style: STYLE, user: b.user, plain: true, path: "/errors" },
    `<main class="errs">${body}</main>`,
  );

/** Süzgeçli adres: `/errors` yönlendirmesi sorguyu düşürdüğü için uç doğrudan yazılır. */
const href = (f: Filter) => {
  const q = new URLSearchParams({ op: "errors", tab: f.tab });
  if (f.version) q.set("version", f.version);
  if (f.code) q.set("code", f.code);
  return `/api/account?${q}`;
};

const versions = (g: Group) => (g.firstVersion === g.lastVersion ? g.lastVersion : `${g.firstVersion} → ${g.lastVersion}`);
const meta = (b: ErrorsBase, g: Group) =>
  e([KIND_LABEL[g.kind][b.lang], T[b.lang].times(g.count), T[b.lang].installs(g.installs), versions(g), ago(b.lang, g.lastSeen, b.now)].join(" · "));

export function errorsPage(b: ErrorsBase, f: Filter, groups: Group[], seen: string[]): string {
  const t = T[b.lang];
  const tabs = TABS.map((k) => `<a href="${e(href({ ...f, tab: k }))}"${k === f.tab ? ' aria-current="page"' : ""}>${e(t.tabs[k])}</a>`).join("");
  const options = seen.map((v) => `<option value="${e(v)}"${v === f.version ? " selected" : ""}>${e(v)}</option>`).join("");
  const rows = groups
    .map((g) => `<li><a href="/errors/${g.id}"><b>${e(g.title)}</b><span class="meta">${e(g.place)}</span><span class="meta">${meta(b, g)}</span></a></li>`)
    .join("");
  return page(
    b,
    t.title,
    `<h1>${e(t.title)}</h1><p>${e(t.lede)}</p>
<nav class="tabs">${tabs}</nav>
<form class="filter" method="get" action="/api/account"><input type="hidden" name="op" value="errors"><input type="hidden" name="tab" value="${f.tab}">
<label>${e(t.version)}<select name="version"><option value="">${e(t.all)}</option>${options}</select></label>
<label>${e(t.code)}<input name="code" maxlength="6" autocomplete="off" value="${e(f.code ?? "")}"></label>
<button class="btn">${e(t.filter)}</button></form>
${rows ? `<ul class="list">${rows}</ul>` : `<p>${e(t.empty)}</p>`}`,
  );
}

function contextHtml(lang: Lang, c: Context): string {
  const t = T[lang];
  const rows = (Object.keys(t.ctx) as (keyof typeof t.ctx)[])
    .map((k) => [t.ctx[k], k === "culprits" ? c.culprits?.join(", ") : c[k]] as const)
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><dt>${e(k)}</dt><dd>${e(String(v))}</dd></div>`)
    .join("");
  return `${rows ? `<dl>${rows}</dl>` : ""}${c.fixed ? `<p class="meta">${e(t.fixed)}</p>` : ""}${
    c.mods?.length ? `<details><summary>${e(t.mods(c.mods.length))}</summary><pre>${e(c.mods.join("\n"))}</pre></details>` : ""
  }`;
}

export function errorPage(b: ErrorsBase, g: Group, reports: SavedReport[]): string {
  const t = T[b.lang];
  const items = reports
    .map(
      (r) => `<article class="rep"><p class="meta">${e([ago(b.lang, r.at, b.now), r.version, t.times(r.count), `${t.code}: ${r.code}`].join(" · "))}</p>
${contextHtml(b.lang, r.context)}<pre>${e(r.message)}${r.trace ? `\n\n${e(r.trace)}` : ""}</pre></article>`,
    )
    .join("");
  return page(
    b,
    g.title,
    `<p><a href="/errors">← ${e(t.back)}</a></p>
<h1>${e(g.title)}</h1><p>${e(g.place)}<br>${meta(b, g)}</p>
<form method="post" action="/api/account?op=errors"><input type="hidden" name="id" value="${g.id}"><input type="hidden" name="do" value="${g.resolved ? "reopen" : "resolve"}">
<button class="btn${g.resolved ? "" : " primary"}">${e(g.resolved ? t.reopen : t.resolve)}</button></form>
${g.resolved ? "" : `<p class="meta">${e(t.resolveHint)}</p>`}
<h2>${e(t.reports)}</h2>${items}`,
  );
}
