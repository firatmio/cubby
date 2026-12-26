/**
 * Davet kodunu yazma parçası: altı kutu, mesaj satırı, "örneği dene" ve bulunan davetin kartı. Ana
 * sayfanın Katıl bölümünde ve `/join` sayfasında aynısı kullanılır. Kod `/api/peek`'te aranır; betik
 * yoksa form `GET /join?code=` ile davet sayfasına gider. Betik kökte `data-st` tutar (checking,
 * found, sample, bad) ve her değişiklikte "kod" olayını yollar ({n, st, v}): sayfalar görünümü buna bağlar.
 */

import { BIRD_PATH } from "./bird.js";
import { TEXT as INVITE, type Lang } from "./i18n.js";
import { esc as e } from "./theme.js";

export const JOIN_TEXT = {
  tr: {
    joinTitle: "Kodun mu var?",
    joinLead: "Arkadaşının attığı 6 karakteri yaz; dünyayı, açık olup olmadığını ve seni kimin çağırdığını hemen gör.",
    find: "Bul",
    tryText: ["Kodun yoksa ", "örneği dene", ". Linkin tamamını da yapıştırabilirsin."],
    invitePage: "Davet sayfası",
    mod: ["{n} mod", "{n} mod"],
    j: {
      hint: "",
      badChar: "0, O, 1, I ve L kodlarda yok; birbirine karışmasınlar diye.",
      checking: "Bakılıyor…",
      notFound: "Bu kodla bir davet yok. Kod yenilenmiş olabilir; arkadaşından yenisini iste.",
      offline: "Bağlanamadım. İnternetini kontrol edip tekrar dene.",
      found: "Davet bulundu.",
      sample: "Bu bir örnek; gerçek kod arkadaşından gelir.",
      sampleTech: "Fabric · Minecraft 1.21.11",
      sampleLine: "Açık · 3 oyuncu oyunda",
    },
    sampleWorld: "Kardeşlerle survival",
  },
  en: {
    joinTitle: "Got a code?",
    joinLead: "Type the 6 characters your friend sent and see the world, whether it's open and who's inviting you.",
    find: "Find",
    tryText: ["No code? ", "Try the example", ". You can paste the whole link too."],
    invitePage: "Invite page",
    mod: ["{n} mod", "{n} mods"],
    j: {
      hint: "",
      badChar: "Codes never use 0, O, 1, I or L, so they can't be mixed up.",
      checking: "Looking it up…",
      notFound: "There's no invite with this code. It may have been renewed; ask your friend for a new one.",
      offline: "Couldn't connect. Check your internet and try again.",
      found: "Invite found.",
      sample: "This is an example; a real code comes from your friend.",
      sampleTech: "Fabric · Minecraft 1.21.11",
      sampleLine: "Open · 3 players online",
    },
    sampleWorld: "Survival with the crew",
  },
};

export function joinWidgetHtml(lang: Lang): string {
  const t = JOIN_TEXT[lang];
  const it = INVITE[lang];
  return `<form class="jform" action="/join" method="get" autocomplete="off">
<label class="cells" for="jcode"><span></span><span></span><span></span><span></span><span></span><span></span>
<input id="jcode" name="code" maxlength="40" inputmode="text" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="K7M-2QX" aria-label="${e(it.codeLabel)}" aria-describedby="jmsg"></label>
<button class="btn" type="submit">${e(t.find)}</button>
</form>
<p class="jmsg" id="jmsg" role="status" aria-live="polite"></p>
<p class="try">${e(t.tryText[0])}<button type="button">${e(t.tryText[1])}</button>${e(t.tryText[2])}</p>
<div class="found" hidden>
<div class="fimg"></div>
<div class="fb">
<a class="fhost"><span class="face" style="width:22px;height:22px" hidden><i></i><i></i></span><span></span></a>
<b class="fname"></b><p class="ftech"></p>
<p class="fstatus" hidden><span class="dot"></span><span></span></p>
<div class="fact"><a class="btn" id="jopen" href="#">${e(it.open)}</a><a class="fmore" id="jpage" href="#">${e(t.invitePage)}</a></div>
<p class="falert">${e(it.notDetected)}</p>
</div>
</div>`;
}

/** Betiğin metinleri ve örnek davet; sayfaya JSON olarak gömülür. */
export function joinData(lang: Lang) {
  const t = JOIN_TEXT[lang];
  const it = INVITE[lang];
  return {
    ...t.j,
    tooMany: it.tooMany,
    eyebrow: it.eyebrow,
    hostInvites: it.hostInvites("{host}"),
    mine: it.mineTitle,
    mod: t.mod,
    sampleInvite: {
      world: t.sampleWorld,
      host: "Fırat",
      tech: t.j.sampleTech,
      cover: "/site/kapak.webp",
      mods: 12,
      oyuncu: 3,
      line: { [lang]: { state: "open", text: t.j.sampleLine } },
    },
  };
}

export const JOIN_CSS = `
.jform{display:flex;gap:10px}
.jform input{flex:1;min-width:0;height:72px;padding:0 20px;border:0;border-radius:18px;background:var(--surface);color:var(--text);font:inherit;font-size:30px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.jform .btn{height:72px;padding:0 28px}
.cells{display:none}
.jform.js{display:block}.jform.js .btn{display:none}
.jform.js .cells{position:relative;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));align-items:start;gap:10px;cursor:text}
.jform.js .cells input{position:absolute;inset:0;width:100%;height:100%;opacity:0}
.cells span{display:grid;place-items:center;aspect-ratio:4/5;border-radius:18px;background:var(--surface);font-size:clamp(30px,3vw,46px);font-weight:700}
.cells span.full{background:var(--surface-2)}.cells span.c{box-shadow:inset 0 0 0 2px var(--accent)}
.jform.shake{animation:shake .35s}@keyframes shake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.jmsg{min-height:22px;margin-top:12px;color:var(--text-2);font-size:14.5px}.jmsg.err{color:var(--danger)}
.try{margin-top:4px;color:var(--text-2);font-size:14.5px}
.try button{padding:0;border:0;background:none;color:var(--text);font-weight:600;text-decoration:underline;cursor:pointer}
/* Davet bulununca kart yeter; "Davet bulundu." yalnız ekran okuyucuya. */
[data-st=found] .try{display:none}
[data-st=found] .jmsg{position:absolute;width:1px;height:1px;min-height:0;margin:0;overflow:hidden;clip-path:inset(50%)}
.found{margin-top:16px;overflow:hidden;border-radius:20px;background:var(--surface);animation:jpop .4s cubic-bezier(.2,.8,.2,1) both}
.found[hidden]{display:none}
.fimg{height:136px;background:var(--surface-3) center 60%/cover}
.fb{padding:18px 20px 20px}
.fhost{display:inline-flex;gap:8px;align-items:center;color:var(--text-2);font-size:14.5px}.fhost .face[hidden]{display:none}
.fhost[href]:hover{color:var(--text)}
.fname{display:-webkit-box;margin-top:6px;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere;font-size:24px;line-height:1.2;letter-spacing:-.02em;font-weight:700}
.ftech{margin-top:4px;color:var(--text-2);font-size:14.5px}
.fstatus{display:flex;gap:10px;align-items:baseline;margin-top:14px;font-size:15px;line-height:1.4;font-weight:500}.fstatus[hidden]{display:none}
.fstatus .dot{flex:none;width:9px;height:9px;border-radius:50%;background:var(--text-3)}.fstatus.open .dot{background:var(--accent)}
.fact{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;margin-top:18px}.fact[hidden]{display:none}
.fmore{color:var(--text-2);font-size:15px;font-weight:500}.fmore:hover{color:var(--text)}
.falert{display:none;margin-top:10px;padding:8px 12px;border-radius:12px;background:var(--warning-soft);color:var(--warning);font-size:13.5px}
.found.missing .falert{display:block}
@keyframes jpop{from{opacity:0;transform:translateY(12px)}}
@media (max-width:520px){.jform.js .cells{gap:6px}.cells span{border-radius:12px}.fimg{height:112px}.fb{padding:16px}.fact .btn{width:100%}.fmore{margin:4px auto 0}}
`;

/** `initJoin(kök, metinler)` tanımlar; sayfanın kendi betiğinden önce gelir. */
export const JOIN_SCRIPT = String.raw`function initJoin(root,T){
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
const A="23456789ABCDEFGHJKMNPQRSTUVWXYZ",q=(s)=>root.querySelector(s);
const form=q(".jform"),input=q("#jcode"),cells=$$(".cells span",root),msg=q(".jmsg"),found=q(".found"),fimg=q(".fimg"),fact=q(".fact");
form.classList.add("js");input.removeAttribute("maxlength");
let code="",seq=0,shown="",demo=0,inv=null;
const tell=()=>{root.kod={n:code.length,st:root.dataset.st||"",v:shown?inv:null};root.dispatchEvent(new CustomEvent("kod",{detail:root.kod}));};
const say=(k,err)=>{msg.textContent=k?T[k]:"";msg.classList.toggle("err",!!err);root.dataset.st=err?"bad":k||"";tell();};
const shake=()=>{form.classList.remove("shake");void form.offsetWidth;form.classList.add("shake");};
const copy=(t)=>navigator.clipboard&&navigator.clipboard.writeText(t).catch(()=>{});
const fmt=(c)=>c.slice(0,3)+"-"+c.slice(3);
const render=()=>{const f=document.activeElement===input;cells.forEach((c,i)=>{c.textContent=code[i]||"";c.classList.toggle("full",!!code[i]);c.classList.toggle("c",f&&i===Math.min(code.length,5));});tell();};
const hide=()=>{shown="";found.hidden=true;tell();};
input.addEventListener("input",()=>{
  clearInterval(demo);
  const v=input.value,m=/(?:join\/|[?&]c(?:ode)?=)([A-Za-z0-9-]{6,8})/i.exec(v);
  const raw=(m?m[1]:v).toUpperCase().replace(/[\s-]/g,"");
  const clean=[...raw].filter((c)=>A.includes(c)).join("").slice(0,6);
  const dropped=!m&&[...raw].some((c)=>!A.includes(c));
  input.value=clean;const same=clean===code;code=clean;render();
  if(dropped){say("badChar",true);shake();}else if(!same)say("");
  if(code.length===6){if(!same||!shown)look(code);}else{seq++;hide();}
});
input.addEventListener("focus",render);input.addEventListener("blur",render);
form.addEventListener("submit",(e)=>{e.preventDefault();if(code.length===6)look(code);else{shake();input.focus();}});
async function look(c){
  const my=++seq;say("checking");
  let r;
  try{const [res]=await Promise.all([fetch("/api/peek?code="+c,{headers:{accept:"application/json"}}),new Promise((ok)=>setTimeout(ok,400))]);r=res.ok?await res.json():{err:res.status};}
  catch(e){r={err:0};}
  if(my!==seq)return;
  if(r.err!==undefined){shake();say(r.err===404?"notFound":r.err===429?"tooMany":"offline",true);hide();return;}
  if(r.go==="${BIRD_PATH}"){location.href=r.go;return;}
  say("found");fill(c,r.invite,false);
}
function fill(c,v,sample){
  shown=c;inv=v;
  const h=q(".fhost"),hp=v.hostProfile,face=h.firstChild;
  h.lastChild.textContent=v.mine?T.mine:v.host?T.hostInvites.replace("{host}",v.host):T.eyebrow;face.hidden=!hp;
  if(hp){h.href="/u/"+hp.handle;$$("i",face).forEach((i)=>i.style.backgroundImage='url("'+hp.avatar+'")');}else h.removeAttribute("href");
  q(".fname").textContent=v.world;
  // Yükleyicinin sürümü oyuncuya bir şey demez: "Fabric 0.19.5 · Minecraft 1.21.1" → "Fabric · Minecraft 1.21.1".
  q(".ftech").textContent=v.tech.replace(/^(\S+) [\d.]+(?= ·)/,"$1")+(v.mods>0?" · "+T.mod[v.mods===1?0:1].replace("{n}",v.mods):"");
  const st=q(".fstatus"),line=v.line&&v.line[document.documentElement.lang==="en"?"en":"tr"];st.hidden=!line;
  if(line){st.className="fstatus "+line.state;st.lastChild.textContent=line.text;}
  fact.hidden=sample;q("#jopen").href="cubby://join?c="+c;q("#jpage").href="/join/"+c;found.classList.remove("missing");
  fimg.style.backgroundImage='url("/site/kapak.webp")';
  if(v.cover){const im=new Image();im.onload=()=>{if(shown===c)fimg.style.backgroundImage='url("'+v.cover+'")';};im.src=v.cover;}
  found.hidden=false;tell();
}
q(".try button").addEventListener("click",()=>{
  clearInterval(demo);seq++;hide();code="";input.value="";render();
  const s="K7M2QX";let k=0;
  demo=setInterval(()=>{code+=s[k++];input.value=code;render();if(k===s.length){clearInterval(demo);say("sample");fill(s,T.sampleInvite,true);}},reduce?0:110);
});
let tm;const stop=()=>clearTimeout(tm);
q("#jopen").addEventListener("click",()=>{copy(fmt(code));stop();tm=setTimeout(()=>{if(!document.hidden&&document.hasFocus())found.classList.add("missing");},1600);});
addEventListener("blur",stop);document.addEventListener("visibilitychange",()=>document.hidden&&stop());
render();
}
`;
