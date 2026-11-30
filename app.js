/* belegbuch – Belege für die Selbstständigkeit. Läuft als PWA (GitHub Pages) und als Vorschau in Claude. */
(() => {
"use strict";
const VERSION = "1.1.0";
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v); } for (const c of kids.flat()) if (c != null) e.append(c); return e; };
const svg = (path, vb = "0 0 24 24") => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", vb); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linejoin", "round"); s.setAttribute("stroke-linecap", "round"); s.innerHTML = path; return s; };
const chev = () => { const c = svg('<path d="M1 1l5.5 5.5L1 12"/>', "0 0 8 13"); c.setAttribute("class","chev"); return c; };
const ICON = { beleg: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>', pdf: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>', cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>' };

/* ---------- Umgebung ---------- */
const IN_CLAUDE = !!(window.claude && typeof window.claude.use === "function");
let SAMPLE = null, DL = null, canAI = false;

/* ---------- Stammdaten ---------- */
const KAT = {
  aus: [["waren","Wareneinkauf & Material","#2d62f2"],["fremd","Fremdleistungen","#457b9d"],["buero","Büromaterial","#5e5ce6"],["software","Software & Abos","#af52de"],
    ["hardware","Hardware & Geräte","#1d3557"],["telefon","Telefon & Internet","#30b0c7"],["kfz","Kfz-Kosten","#ff9500"],["reise","Reisekosten","#34c759"],
    ["bewirtung","Bewirtung","#e63946"],["werbung","Werbung & Marketing","#ff2d55"],["fortbildung","Fortbildung & Fachliteratur","#a2845e"],["raum","Miete & Raumkosten","#8e8e93"],
    ["versicherung","Versicherungen & Beiträge","#64d2ff"],["bank","Bank & Gebühren","#636366"],["porto","Porto & Versand","#ffcc00"],["sonst","Sonstige Ausgaben","#aeaeb2"]],
  ein: [["umsatz","Umsatzerlöse","#1e9e5a"],["sonst_ein","Sonstige Einnahmen","#30d158"]]
};
const KATNAME = Object.fromEntries([...KAT.aus, ...KAT.ein].map(k => [k[0], k[1]]));
const KATCOLOR = Object.fromEntries([...KAT.aus, ...KAT.ein].map(k => [k[0], k[2]]));
const ZAHL = {ec:"EC-Karte",bar:"Bar",kreditkarte:"Kreditkarte",ueberweisung:"Überweisung",paypal:"PayPal",lastschrift:"Lastschrift",offen:"Noch offen"};
const MON = ["J","F","M","A","M","J","J","A","S","O","N","D"];
const MONL = ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];

const fmt = new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"});
const fmt0 = new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR",maximumFractionDigits:0});
const eur = c => fmt.format((c||0)/100), eur0 = c => fmt0.format((c||0)/100);
const dec = c => ((c||0)/100).toFixed(2).replace(".", ",");
const parseEur = s => { if (s == null) return null; s = String(s).trim().replace(/[€\s]/g,""); if (!s) return null; if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g,"").replace(",","."); else if (/\.\d{1,2}$/.test(s)) s = s.replace(/,/g,""); else s = s.replace(/[.,]/g,""); const n = parseFloat(s); return isFinite(n) ? Math.round(n*100) : null; };
const today = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
const dDE = iso => iso ? iso.split("-").reverse().join(".") : "–";
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2));

/* ---------- Speicher (IndexedDB) ---------- */
const store = (() => {
  let dbp = null, mem = {belege:new Map(), files:new Map(), meta:new Map(), kunden:new Map(), rechnungen:new Map()}, useMem = false;
  function open(){
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open("belegbuch", 2);
        r.onupgradeneeded = () => { const d = r.result, has = n => d.objectStoreNames.contains(n);
          if (!has("belege")) d.createObjectStore("belege", {keyPath:"id"}); if (!has("files")) d.createObjectStore("files"); if (!has("meta")) d.createObjectStore("meta");
          if (!has("kunden")) d.createObjectStore("kunden", {keyPath:"id"}); if (!has("rechnungen")) d.createObjectStore("rechnungen", {keyPath:"id"}); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      } catch(e){ rej(e); }
    }).catch(e => { useMem = true; return null; });
    return dbp;
  }
  async function tx(name, mode, fn){
    const d = await open();
    if (!d || useMem) return fn(null, mem[name]);
    return new Promise((res, rej) => { const t = d.transaction(name, mode), s = t.objectStore(name); let out; Promise.resolve(fn(s)).then(v => out = v); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    get isMemory(){ return useMem; },
    async all(){ return tx("belege","readonly", async (s,m) => m ? [...m.values()] : req(s.getAll())); },
    async put(b){ return tx("belege","readwrite", (s,m) => { if (m) m.set(b.id, b); else s.put(b); }); },
    async del(id){ return tx("belege","readwrite", (s,m) => { if (m) m.delete(id); else s.delete(id); }); },
    async getFile(id){ return tx("files","readonly", async (s,m) => m ? m.get(id) : req(s.get(id))); },
    async putFile(id, blob){ return tx("files","readwrite", (s,m) => { if (m) m.set(id, blob); else s.put(blob, id); }); },
    async delFile(id){ return tx("files","readwrite", (s,m) => { if (m) m.delete(id); else s.delete(id); }); },
    async getMeta(k){ return tx("meta","readonly", async (s,m) => m ? m.get(k) : req(s.get(k))); },
    async putMeta(k, v){ return tx("meta","readwrite", (s,m) => { if (m) m.set(k, v); else s.put(v, k); }); },
    async allOf(n){ return tx(n,"readonly", async (s,m) => m ? [...m.values()] : req(s.getAll())); },
    async putIn(n, o){ return tx(n,"readwrite", (s,m) => { if (m) m.set(o.id, o); else s.put(o); }); },
    async delIn(n, id){ return tx(n,"readwrite", (s,m) => { if (m) m.delete(id); else s.delete(id); }); },
    async clear(){ for (const n of ["belege","files","meta"]) await tx(n,"readwrite",(s,m)=>{ if (m) m.clear(); else s.clear(); }); }
  };
})();

const state = { belege: [], settings:{kleinunternehmer:false, firma:""}, loaded:false, year:new Date().getFullYear(), view:"start", f:{q:"",month:"all",typ:"all",kat:"all",flag:null} };

async function reload(){
  try { state.belege = (await store.all()).filter(b => b.datum); } catch { state.belege = []; }
  state.loaded = true; render();
}

/* ---------- Rechenlogik ---------- */
function calc(b){
  const brutto = b.brutto||0;
  if (state.settings.kleinunternehmer) return {brutto, netto:brutto, ust:0};
  const ust = b.satz === "mix" ? (b.ust||0) : Math.round(brutto - brutto/(1+(Number(b.satz)||0)/100));
  return {brutto, ust, netto:brutto-ust};
}
const abzug = b => b.kategorie === "bewirtung" ? Math.round(calc(b).netto*0.7) : calc(b).netto;
const inYear = b => (b.datum||"").startsWith(String(state.year));
function totals(list){
  const t = {einN:0, ausN:0, ausAbz:0, vst:0, ust:0, n:list.length};
  for (const b of list){ const c = calc(b); if (b.typ==="ein"){ t.einN+=c.netto; t.ust+=c.ust; } else { t.ausN+=c.netto; t.ausAbz+=abzug(b); t.vst+=c.ust; } }
  t.gewinn = t.einN - t.ausAbz; t.zahllast = t.ust - t.vst; return t;
}
function issues(b){ const r = []; if (!b.datei) r.push("ohneBeleg"); if (b.kategorie==="bewirtung" && (!b.anlass || !b.teilnehmer)) r.push("bewirtung"); if (!b.geprueft) r.push("ungeprueft"); return r; }

/* ---------- Navigation ---------- */
const VIEWS = ["start","belege","rechnungen","mehr"];
function setView(v){
  if (!VIEWS.includes(v)) v = "start";
  state.view = v;
  VIEWS.forEach(s => $("#v-"+s).hidden = s!==v);
  $$(".tabbar [data-view]").forEach(a => a.setAttribute("aria-current", a.dataset.view===v ? "page" : "false"));
  window.scrollTo(0,0); render();
}
window.addEventListener("scroll", () => $("#navbar").classList.toggle("scrolled", window.scrollY > 4), {passive:true});

/* ---------- Rendering ---------- */
function render(){
  const ys = new Set([new Date().getFullYear(), state.year]);
  state.belege.forEach(b => { const y = parseInt((b.datum||"").slice(0,4)); if (y) ys.add(y); });
  const sel = $("#year"); sel.textContent = "";
  [...ys].sort((a,b)=>b-a).forEach(y => sel.append(el("option",{value:y,text:y})));
  sel.value = state.year; $("#yearLabel").textContent = state.year;
  $("#subtitle").textContent = state.settings.firma || "Belege für deine Selbstständigkeit";
  if (state.view==="start") renderStart();
  if (state.view==="belege") renderList();
  if (state.view==="mehr") renderMehr();
  if (state.view==="rechnungen") renderRechnungen();
}
function kpi(l, color, v, s, cls){ return el("div",{class:"kpi "+(cls||"")}, el("div",{class:"l"}, color?el("i",{style:"background:"+color}):null, l), el("div",{class:"v",text:v,title:v}), el("div",{class:"s",text:s||" "})); }
function renderStart(){
  const list = state.belege.filter(inYear), t = totals(list), k = state.settings.kleinunternehmer;
  const box = $("#kpis"); box.textContent = "";
  box.append(
    kpi("Einnahmen", "var(--bar-in)", eur(t.einN), (k?"brutto":"netto")+" · "+list.filter(b=>b.typ==="ein").length+" Belege"),
    kpi("Ausgaben", "var(--blue)", eur(t.ausN), (t.ausN!==t.ausAbz ? "absetzbar "+eur0(t.ausAbz) : (k?"brutto":"netto"))+" · "+list.filter(b=>b.typ!=="ein").length+" Belege"),
    kpi("Gewinn", null, eur(t.gewinn), "nach EÜR", t.gewinn>=0?"pos":"neg"),
    k ? kpi("Belege", null, String(t.n), "Kleinunternehmer") : kpi(t.zahllast>=0?"USt-Zahllast":"USt-Erstattung", null, eur(Math.abs(t.zahllast)), "Vorsteuer "+eur0(t.vst))
  );
  const td = $("#todo"); td.textContent = "";
  const add = (key, label, cls) => { const n = list.filter(b => issues(b).includes(key)).length; if (n) td.append(el("button",{class:"chip "+cls,type:"button",onclick:()=>{ state.f = {q:"",month:"all",typ:"all",kat:"all",flag:key}; location.hash = "belege"; }}, n+" "+label)); };
  add("ohneBeleg","ohne Foto","orange"); add("bewirtung","Bewirtung unvollständig","red"); add("ungeprueft","ungeprüft","");
  if (list.length && !td.children.length) td.append(el("span",{class:"chip green",text:"✓ Alles vollständig"}));
  renderChart(list);
  const cats = {}; list.filter(b=>b.typ!=="ein").forEach(b => cats[b.kategorie||"sonst"] = (cats[b.kategorie||"sonst"]||0) + calc(b).netto);
  const arr = Object.entries(cats).sort((a,b)=>b[1]-a[1]), max = arr[0]?.[1]||1, cb = $("#cats"); cb.textContent = "";
  if (!arr.length) cb.append(el("div",{class:"cell"}, el("span",{class:"grow s",style:"color:var(--label2)",text:"Noch keine Ausgaben in "+state.year})));
  arr.forEach(([key,v]) => cb.append(el("button",{class:"cell",type:"button",onclick:()=>{ state.f = {q:"",month:"all",typ:"aus",kat:key,flag:null}; location.hash="belege"; }},
    el("span",{class:"grow"}, el("span",{style:"display:flex;gap:8px"}, el("span",{class:"t",style:"flex:1",text:KATNAME[key]||key}), el("span",{class:"num",style:"font-weight:600",text:eur(v)})),
      el("div",{class:"catbar"}, el("span",{style:`width:${Math.max(2,v/max*100)}%;background:${KATCOLOR[key]||"var(--blue)"}`}))), chev())));
  const rec = $("#recent"); rec.textContent = "";
  const recent = [...state.belege].sort((a,b)=>(b.erstellt||"").localeCompare(a.erstellt||"")).slice(0,5);
  if (!state.loaded) rec.append(el("p",{class:"caption",text:"Wird geladen …"}));
  else if (!recent.length) rec.append(emptyState());
  else rec.append(el("div",{class:"group"}, recent.map(row)));
}
function emptyState(){
  return el("div",{class:"empty"}, el("div",{class:"glyph"}, svg(ICON.beleg)), el("h3",{text:"Noch keine Belege"}),
    el("p",{text:"Fotografiere deinen ersten Kassenbon oder lade eine Rechnung als PDF hoch."}),
    el("div",{style:"display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:8px"},
      el("button",{class:"pillbtn blue",type:"button",onclick:()=>pick("camera")},"Beleg fotografieren"),
      el("button",{class:"pillbtn gray",type:"button",onclick:()=>openSheet(null)},"Manuell erfassen")));
}
function renderChart(list){
  const mo = Array.from({length:12},()=>({a:0,e:0}));
  list.forEach(b => { const m = parseInt(b.datum.slice(5,7))-1; if (m>=0&&m<12){ const n = calc(b).netto; if (b.typ==="ein") mo[m].e+=n; else mo[m].a+=n; } });
  const W=640,H=200,pl=48,pr=4,pt=8,pb=22, iw=W-pl-pr, ih=H-pt-pb, maxV = Math.max(1,...mo.map(x=>Math.max(x.a,x.e)));
  const raw = maxV/100/4, mag = Math.pow(10, Math.floor(Math.log10(raw||1))), step = [1,2,2.5,5,10].map(x=>x*mag).find(x=>x>=raw) || mag*10, top = step*4*100;
  const y = v => pt + ih - v/top*ih, NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS,"svg");
  s.setAttribute("viewBox",`0 0 ${W} ${H}`); s.setAttribute("class","chart"); s.setAttribute("width","100%"); s.style.minWidth="420px"; s.setAttribute("role","img"); s.setAttribute("aria-label","Einnahmen und Ausgaben je Monat");
  const mk = (t,a) => { const e = document.createElementNS(NS,t); for (const k in a) e.setAttribute(k,a[k]); s.append(e); return e; };
  for (let i=0;i<=4;i++){ const yy = y(step*i*100); mk("line",{x1:pl,x2:W-pr,y1:yy,y2:yy,class:"grid"}); mk("text",{x:pl-8,y:yy+4,"text-anchor":"end"}).textContent = fmt0.format(step*i); }
  const bw = iw/12, cm = new Date().getFullYear()===state.year ? new Date().getMonth() : -1;
  mo.forEach((m,i) => { const x0 = pl+i*bw, w = Math.min(12,(bw-10)/2);
    [[m.a,"out",x0+bw/2-w-1.5,"Ausgaben"],[m.e,"in",x0+bw/2+1.5,"Einnahmen"]].forEach(([v,c,x,l]) => { const h = Math.max(0, pt+ih-y(v)); const r = mk("rect",{x,y:y(v)-(h?0:0),width:w,height:h,rx:Math.min(4,w/2),class:c}); const ti = document.createElementNS(NS,"title"); ti.textContent = MONL[i]+": "+l+" "+eur(v); r.append(ti); });
    const tx = mk("text",{x:x0+bw/2,y:H-6,"text-anchor":"middle"}); tx.textContent = MON[i]; if (i===cm){ tx.style.fill="var(--label)"; tx.style.fontWeight="700"; } });
  $("#chartsub").textContent = (state.settings.kleinunternehmer ? "brutto" : "netto")+" · "+state.year;
  const c = $("#chart"); c.textContent = ""; c.append(s);
}
const thumbs = new Map();
function row(b){
  const c = calc(b), iss = issues(b), th = el("span",{class:"thumb"});
  if (b.thumb) th.style.backgroundImage = `url("${b.thumb}")`; else if (b.datei) th.append(el("span",{text:"PDF"})); else th.append(svg(ICON.beleg));
  const sub = [dDE(b.datum), KATNAME[b.kategorie]].filter(Boolean).join(" · ");
  return el("button",{class:"cell inset",type:"button",onclick:()=>openSheet(b)}, th,
    el("span",{class:"grow"}, el("span",{class:"t",style:"display:block"}, b.partner || b.beschreibung || "Ohne Bezeichnung", iss.includes("ohneBeleg")||iss.includes("bewirtung") ? el("span",{class:"dot",title:"unvollständig"}) : null), el("span",{class:"s",style:"display:block",text:sub})),
    el("span",{class:"amt"+(b.typ==="ein"?" in":"")}, (b.typ==="ein"?"+":"−")+eur(c.brutto).replace("-",""), el("small",{text:b.lfd||""})), chev());
}
function renderList(){
  const f = state.f;
  const ms = $("#fmonth"); ms.textContent = ""; ms.append(el("option",{value:"all",text:"Ganzes Jahr"})); MONL.forEach((m,i)=>ms.append(el("option",{value:String(i+1).padStart(2,"0"),text:m}))); ms.value = f.month;
  $("#fmonthL").textContent = f.month==="all" ? "Ganzes Jahr" : MONL[parseInt(f.month)-1];
  const ks = $("#fkat"); ks.textContent = ""; ks.append(el("option",{value:"all",text:"Alle Kategorien"})); [...KAT.aus,...KAT.ein].forEach(([k,n])=>ks.append(el("option",{value:k,text:n}))); ks.value = f.kat;
  $("#fkatL").textContent = f.kat==="all" ? "Alle Kategorien" : KATNAME[f.kat];
  $$("#ftyp button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v===f.typ)));
  if ($("#fq").value !== f.q) $("#fq").value = f.q;
  const fl = $("#fflags"); fl.textContent = "";
  [["ohneBeleg","Ohne Foto"],["bewirtung","Bewirtung offen"],["ungeprueft","Ungeprüft"]].forEach(([k,n]) => fl.append(el("button",{class:"chip"+(f.flag===k?" on":""),type:"button",style:"flex:none","aria-pressed":String(f.flag===k),onclick:()=>{ f.flag = f.flag===k?null:k; renderList(); }}, n)));
  const q = f.q.trim().toLowerCase();
  const list = state.belege.filter(inYear).filter(b => (f.month==="all" || b.datum.slice(5,7)===f.month) && (f.typ==="all" || (b.typ||"aus")===f.typ) && (f.kat==="all" || b.kategorie===f.kat) && (!f.flag || issues(b).includes(f.flag)) &&
    (!q || [b.partner,b.beschreibung,b.nr,b.notiz,b.lfd,KATNAME[b.kategorie]].join(" ").toLowerCase().includes(q))).sort((a,b) => (b.datum||"").localeCompare(a.datum||"") || (b.lfd||"").localeCompare(a.lfd||""));
  const t = totals(list), sum = $("#fsum"); sum.textContent = "";
  const sb = (l,v) => el("span",{}, l+" ", el("b",{text:v}));
  sum.append(sb("Belege",String(list.length)), sb("Ausgaben",eur(t.ausN)), sb("Einnahmen",eur(t.einN)));
  if (!state.settings.kleinunternehmer) sum.append(sb("Vorsteuer",eur(t.vst)));
  const box = $("#list"); box.textContent = "";
  if (!state.loaded) return box.append(el("p",{class:"caption",text:"Wird geladen …"}));
  if (!state.belege.length) return box.append(emptyState());
  if (!list.length) return box.append(el("p",{class:"caption",style:"text-align:center;padding:24px 0",text:"Keine Belege für diese Auswahl."}));
  const groups = new Map(); list.forEach(b => { const m = b.datum.slice(0,7); if (!groups.has(m)) groups.set(m, []); groups.get(m).push(b); });
  for (const [m, items] of groups){ const mt = totals(items);
    box.append(el("div",{class:"section"}, el("div",{class:"head"}, el("p",{class:"caption up",style:"padding:0 12px",text:MONL[parseInt(m.slice(5))-1]+" "+m.slice(0,4)}), el("span",{class:"caption num",style:"padding:0 12px",text:"−"+eur(mt.ausN)+(mt.einN?"  +"+eur(mt.einN):"")})), el("div",{class:"group"}, items.map(row)))); }
}
function euerRows(){
  const list = state.belege.filter(inYear), t = totals(list), rows = [], k = state.settings.kleinunternehmer;
  const ein = {}, aus = {};
  list.filter(b=>b.typ==="ein").forEach(b => ein[b.kategorie] = (ein[b.kategorie]||0) + calc(b).netto);
  list.filter(b=>b.typ!=="ein").forEach(b => aus[b.kategorie||"sonst"] = (aus[b.kategorie||"sonst"]||0) + abzug(b));
  KAT.ein.forEach(([key,n]) => { if (ein[key]) rows.push(["Einnahmen",n,ein[key]]); });
  if (!k && t.ust) rows.push(["Einnahmen","Vereinnahmte Umsatzsteuer",t.ust]);
  KAT.aus.forEach(([key,n]) => { if (aus[key]) rows.push(["Ausgaben",n+(key==="bewirtung"?" (70 %)":""),aus[key]]); });
  if (!k && t.vst) rows.push(["Ausgaben","Gezahlte Vorsteuer",t.vst]);
  return {rows, t, gewinn: k ? t.gewinn : t.gewinn + t.ust - t.vst};
}
async function renderMehr(){
  if (document.activeElement !== $("#sFirma")) $("#sFirma").value = state.settings.firma||"";
  $("#sKlein").checked = !!state.settings.kleinunternehmer;
  $("#euerYear").textContent = state.year; $("#appVersion").textContent = VERSION;
  const {rows, gewinn} = euerRows(), g = $("#euer"); g.textContent = "";
  if (!rows.length) g.append(el("div",{class:"cell"}, el("span",{class:"grow",style:"color:var(--label2)",text:"Noch keine Belege in "+state.year})));
  rows.forEach(r => g.append(el("div",{class:"cell"}, el("span",{class:"grow",text:r[1]}), el("span",{class:"v",style:r[0]==="Ausgaben"?"":"color:var(--green)",text:(r[0]==="Ausgaben"?"−":"+")+eur(r[2])}))));
  if (rows.length) g.append(el("div",{class:"cell tot"}, el("span",{class:"grow",text:"Gewinn / Verlust"}), el("span",{class:"v",text:eur(gewinn)})));
  $("#exCsvS").textContent = state.belege.filter(inYear).length+" Belege aus "+state.year+" für Excel oder Numbers";
  if (IN_CLAUDE) $("#storageNote").textContent = "Vorschau in Claude: Die Daten liegen nur in diesem Browser. Für den Alltag die Version auf GitHub Pages nutzen.";
  try { const e = await navigator.storage.estimate(); const p = navigator.storage.persisted ? await navigator.storage.persisted() : false; $("#storageInfo").textContent = (e.usage/1048576).toFixed(1).replace(".",",")+" MB"+(p?" · dauerhaft":""); } catch { $("#storageInfo").textContent = store.isMemory ? "nur temporär" : "–"; }
}

/* ---------- Erfassen ---------- */
let cur = null, scanToken = 0;
function nextLfd(datum){
  const y = (datum||today()).slice(0,4);
  const max = state.belege.filter(b=>(b.lfd||"").startsWith(y+"-")).reduce((m,b)=>Math.max(m, parseInt(b.lfd.slice(5))||0), 0);
  return y+"-"+String(max+1).padStart(4,"0");
}
function fillKat(typ, val){ const s = $("#fKat"); s.textContent = ""; KAT[typ].forEach(([k,n]) => s.append(el("option",{value:k,text:n}))); s.value = val && KAT[typ].some(x=>x[0]===val) ? val : KAT[typ][0][0]; }
function setTyp(t){
  cur.data.typ = t; $$("#fTyp button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.typ===t)));
  $("#lPartner").textContent = t==="ein" ? "Kunde" : "Händler"; fillKat(t, cur.data.kategorie); cur.data.kategorie = $("#fKat").value; updateCalc();
}
async function openSheet(b, file){
  cur = { isNew:!b, file:null, preview:null, removeFile:false, data: b ? JSON.parse(JSON.stringify(b)) : {typ:"aus",datum:today(),kategorie:"waren",zahlart:"ec",satz:"19",geprueft:false} };
  const d = cur.data;
  $("#shTitle").textContent = b ? (d.lfd || "Beleg") : "Neuer Beleg";
  $("#fDatum").value = d.datum||""; $("#fPartner").value = d.partner||""; $("#fBeschr").value = d.beschreibung||""; $("#fNr").value = d.nr||"";
  $("#fZahl").value = d.zahlart||"ec"; $("#fBrutto").value = d.brutto ? dec(d.brutto) : ""; $("#fSatz").value = d.satz||"19"; $("#fUst").value = d.ust!=null ? dec(d.ust) : "";
  $("#fAnlass").value = d.anlass||""; $("#fTeiln").value = d.teilnehmer||""; $("#fNotiz").value = d.notiz||""; $("#fGeprueft").checked = !!d.geprueft;
  $$(".cell.ai").forEach(e => e.classList.remove("ai"));
  setTyp(d.typ||"aus"); $("#cSatz").hidden = !!state.settings.kleinunternehmer;
  renderDel(); updateCalc();
  $("#sheet").hidden = false; document.body.style.overflow = "hidden"; $(".sheetbody").scrollTop = 0;
  renderPhoto();
  if (b && b.datei){ try { const blob = await store.getFile(b.datei.id); if (cur && cur.data.id === b.id && blob){ cur.existing = blob; } } catch {} }
  renderPhoto();
  if (file) handleFile(file);
}
function closeSheet(){ scanToken++; if (cur?.preview) URL.revokeObjectURL(cur.preview); if (cur?.existingUrl) URL.revokeObjectURL(cur.existingUrl); cur = null; $("#sheet").hidden = true; document.body.style.overflow = ""; }
function renderDel(confirm){
  const g = $("#delGroup"); g.textContent = ""; g.hidden = cur.isNew;
  if (cur.isNew) return;
  if (!confirm) g.append(el("button",{class:"cell red",type:"button",style:"justify-content:center",onclick:()=>renderDel(true)},"Beleg löschen"));
  else g.append(el("div",{class:"confirmbox"}, el("p",{text:"Beleg und Foto endgültig löschen?"}), el("div",{class:"row"}, el("button",{class:"pillbtn red",type:"button",onclick:doDelete},"Löschen"), el("button",{class:"pillbtn gray",type:"button",onclick:()=>renderDel(false)},"Abbrechen"))));
}
async function doDelete(){
  const b = cur.data;
  try { await store.del(b.id); if (b.datei) await store.delFile(b.datei.id); if (b.rechnungId) await onBelegDeleted(b.rechnungId); toast("Beleg gelöscht"); closeSheet(); reload(); } catch { toast("Löschen hat nicht geklappt."); }
}
function renderPhoto(stateEl){
  const p = $("#photo"); p.textContent = "";
  const blob = cur.file || cur.existing, isPdf = blob ? blob.type === "application/pdf" : (cur.data.datei && cur.data.datei.type === "application/pdf");
  if (blob && !isPdf){
    if (cur.file){ if (!cur.preview) cur.preview = URL.createObjectURL(cur.file); }
    else if (!cur.existingUrl) cur.existingUrl = URL.createObjectURL(cur.existing);
    const src = cur.file ? cur.preview : cur.existingUrl;
    const img = el("img",{src,alt:"Belegfoto"}); img.addEventListener("click", () => { $("#viewerImg").src = src; $("#viewer").hidden = false; }); p.append(img);
  } else if (blob && isPdf){
    p.append(el("div",{class:"ph"}, svg(ICON.pdf), el("strong",{text:(cur.file?.name) || cur.data.datei?.name || "PDF-Beleg"}), el("span",{style:"font-size:13px",text:"PDF gespeichert. Felder bitte selbst ausfüllen."})));
  } else {
    p.append(el("div",{class:"ph"}, svg(ICON.cam), el("strong",{style:"color:var(--label)",text:"Noch kein Belegfoto"}), el("span",{text:"Ohne Foto fehlt der Nachweis fürs Finanzamt."})));
  }
  if (stateEl) p.append(stateEl);
  const acts = el("div",{class:"acts"},
    el("button",{class:"pillbtn "+(blob?"gray":"blue"),type:"button",onclick:()=>pick("camera",true)}, blob?"Neu fotografieren":"Foto aufnehmen"),
    el("button",{class:"pillbtn gray",type:"button",onclick:()=>pick("file",true)}, "Datei wählen"));
  if (blob && !isPdf && scanAvailable()) acts.append(el("button",{class:"pillbtn gray",type:"button",onclick:()=>runScan(blob)},"Erneut erkennen"));
  p.append(acts);
}
function scanState(kind, text, pct){
  const box = el("div",{class:"scanstate "+(kind||"")});
  if (!kind) box.append(el("span",{class:"spin"}));
  box.append(el("span",{text}));
  if (pct != null) box.append(el("span",{class:"bar"}, el("span",{style:"width:"+Math.round(pct*100)+"%"})));
  return box;
}
function scanAvailable(){ return IN_CLAUDE ? (SAMPLE && canAI) : true; }

async function compress(file, max = 2200, q = 0.86){
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file, {imageOrientation:"from-image"});
    const sc = Math.min(1, max/Math.max(bmp.width,bmp.height)), c = document.createElement("canvas");
    c.width = Math.round(bmp.width*sc); c.height = Math.round(bmp.height*sc); c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
    return await new Promise(r => c.toBlob(b => r(b||file), "image/jpeg", q));
  } catch { return file; }
}
async function makeThumb(blob){
  try { const bmp = await createImageBitmap(blob); const s = 120, c = document.createElement("canvas"); c.width = s; c.height = s; const sc = Math.max(s/bmp.width, s/bmp.height), w = bmp.width*sc, h = bmp.height*sc; c.getContext("2d").drawImage(bmp,(s-w)/2,0,w,h); return c.toDataURL("image/jpeg",0.7); } catch { return null; }
}
async function handleFile(file){
  if (file.size > 25*1024*1024){ toast("Die Datei ist größer als 25 MB."); return; }
  const f = await compress(file); if (!cur) return;
  if (cur.preview) URL.revokeObjectURL(cur.preview); cur.preview = null; cur.file = f;
  renderPhoto();
  if (f.type.startsWith("image/") && scanAvailable()) runScan(f);
}

/* Texterkennung: in Claude per KI, auf GitHub Pages per Tesseract (läuft im Browser) */
let tessWorker = null, tessLoading = null;
function loadScript(src){ return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load")); document.head.append(s); }); }
async function getTess(onProgress){
  if (tessWorker) return tessWorker;
  if (!tessLoading) tessLoading = (async () => {
    if (!window.Tesseract) await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
    return window.Tesseract.createWorker("deu", 1, { logger: m => { if (window.__tessProgress) window.__tessProgress(m); } });
  })();
  window.__tessProgress = onProgress;
  try { tessWorker = await tessLoading; return tessWorker; } catch(e){ tessLoading = null; throw e; }
}
async function prepForOcr(blob){
  const bmp = await createImageBitmap(blob); const max = 1800, sc = Math.min(1.6, max/Math.max(bmp.width,bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width*sc); c.height = Math.round(bmp.height*sc);
  const x = c.getContext("2d"); x.filter = "grayscale(1) contrast(1.5) brightness(1.05)"; x.drawImage(bmp,0,0,c.width,c.height); return c;
}
async function runScan(blob){
  const token = ++scanToken;
  try {
    let r;
    if (IN_CLAUDE){
      renderPhoto(scanState("", "Beleg wird gelesen …"));
      r = await SAMPLE.json(aiPrompt(), {images:[blob]});
    } else {
      renderPhoto(scanState("", "Texterkennung wird vorbereitet …", 0));
      const w = await getTess(m => { if (token !== scanToken || !cur) return; if (m.status === "recognizing text") renderPhoto(scanState("", "Text wird erkannt …", m.progress)); else if (/load/.test(m.status)) renderPhoto(scanState("", "Sprachdaten werden geladen (einmalig) …", m.progress)); });
      if (token !== scanToken) return;
      const canvas = await prepForOcr(blob);
      const { data } = await w.recognize(canvas);
      r = parseReceipt(data.text || "");
    }
    if (token !== scanToken || !cur) return;
    const n = applyScan(r || {});
    renderPhoto(n ? scanState("ok", n+" Felder erkannt. Blau markierte Felder bitte prüfen.") : scanState("err", "Nichts sicher erkannt. Bitte Felder selbst ausfüllen oder schärfer fotografieren."));
  } catch(e){
    if (token !== scanToken || !cur) return;
    if (IN_CLAUDE && ["not_granted","sampling_disabled","images_unavailable","not_declared"].includes(e?.code)) canAI = false;
    const msg = e?.code === "rate_limited" ? "Gerade zu viele Anfragen. Gleich nochmal „Erneut erkennen“ tippen." : e?.message === "load" ? "Texterkennung braucht beim ersten Mal Internet. Bitte später erneut versuchen." : "Erkennung hat nicht geklappt. Bitte Felder selbst ausfüllen.";
    renderPhoto(scanState("err", msg));
  }
}
function aiPrompt(){
  return `Du liest einen deutschen Kassenbon oder eine Rechnung für die Buchhaltung (EÜR) eines Einzelunternehmers. Das Bild zeigt den Beleg.
Antworte nur mit JSON in genau dieser Form:
{"datum":"YYYY-MM-DD"|null,"partner":string|null,"nr":string|null,"beschreibung":string|null,"brutto":number|null,"steuer":[{"satz":19,"ust":number}],"zahlart":"bar"|"ec"|"kreditkarte"|"ueberweisung"|"paypal"|"lastschrift"|null,"kategorie":string|null,"typ":"aus"|"ein"}
partner = Händler/Aussteller kurz. beschreibung = was gekauft wurde, max. 60 Zeichen. brutto = Endbetrag in Euro. steuer = jeder ausgewiesene MwSt-Satz mit Steuerbetrag in Euro (leer, wenn keiner). kategorie ist einer von: ${KAT.aus.map(k=>k[0]).join(", ")}. Restaurant/Café = bewirtung, Tankstelle/Werkstatt = kfz, Baumarkt = waren. Ist es eine Rechnung des Unternehmers an einen Kunden: typ "ein", kategorie "umsatz". Erfinde nichts, unbekannt = null.`;
}

/* Regelbasierte Auswertung des OCR-Texts */
function parseReceipt(text){
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g," ").trim()).filter(Boolean);
  const r = {steuer:[]}, low = text.toLowerCase();
  const amtRe = /(?<![\d,.])(\d{1,3}(?:[.\s]\d{3})*|\d+)\s?[,.]\s?(\d{2})(?!\d)/g;
  const amts = l => [...l.matchAll(amtRe)].map(m => parseInt(m[1].replace(/[.\s]/g,""))*100 + parseInt(m[2]));
  // Datum
  const now = new Date(); let best = null;
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{2})(?!\d)/g)){
    let [_, d, mo, y] = m; d = +d; mo = +mo; y = +y; if (y < 100) y += 2000;
    if (mo<1||mo>12||d<1||d>31||y<2000) continue; const dt = new Date(y, mo-1, d); if (dt > new Date(now.getTime()+86400000)) continue;
    best = `${y}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`; break;
  }
  r.datum = best;
  // Gesamtbetrag
  const totRe = /(summe|gesamt|zu zahlen|zahlbetrag|endbetrag|rechnungsbetrag|total|betrag eur|bar\b|ec-?karte|girocard|kartenzahlung|gegeben)/i, notRe = /(netto|mwst|ust|steuer|zwischen|rabatt|rückgeld|zurück|pfand)/i;
  let cand = [];
  lines.forEach((l,i) => { if (totRe.test(l) && !notRe.test(l)){ let a = amts(l); if (!a.length && lines[i+1]) a = amts(lines[i+1]); cand.push(...a); } });
  const all = lines.flatMap(amts).filter(a => a < 10000000);
  r.brutto = cand.length ? Math.max(...cand)/100 : (all.length ? Math.max(...all)/100 : null);
  // MwSt
  const has19 = /(?<!\d)19[,.]?0{0,2}\s?%/.test(text), has7 = /(?<!\d)7[,.]?0{0,2}\s?%/.test(text);
  if (has19 && has7) r.steuer = [{satz:19},{satz:7}]; else if (has7) r.steuer = [{satz:7}]; else if (has19) r.steuer = [{satz:19}];
  if (r.steuer.length === 2){ let u = 0; lines.forEach(l => { if (/(mwst|ust|steuer)/i.test(l) && /%/.test(l)){ const a = amts(l); if (a.length >= 2) u += Math.min(...a); } }); if (u) r.steuerSumme = u/100; }
  // Händler
  const skip = /(rechnung|kassenbon|beleg|quittung|www\.|http|tel\.?|telefon|fax|str\.|straße|strasse|\d{5}\s|ust-?id|steuer|datum|uhr|kasse|filiale|willkommen|vielen dank|danke)/i;
  for (const l of lines.slice(0,6)){ const clean = l.replace(/[^\p{L}\d&.\-\s]/gu,"").trim(); if (clean.replace(/[^\p{L}]/gu,"").length >= 3 && !skip.test(l)){ r.partner = clean.slice(0,60); break; } }
  // Nummer
  const nr = text.match(/(rechnungs?-?\s?nr\.?|rechnungsnummer|beleg-?\s?nr\.?|bon-?\s?nr\.?|bon|beleg)[:\s#]*([A-Z0-9][A-Z0-9\-\/]{2,})/i); if (nr) r.nr = nr[2];
  // Zahlart
  if (/(visa|mastercard|master card|amex|kreditkarte)/i.test(text)) r.zahlart = "kreditkarte"; else if (/(girocard|ec-?karte|maestro|kartenzahlung|debit)/i.test(text)) r.zahlart = "ec"; else if (/paypal/i.test(text)) r.zahlart = "paypal"; else if (/\bbar\b|gegeben|rückgeld/i.test(text)) r.zahlart = "bar";
  // Kategorie
  const KW = [["kfz",/(aral|shell|esso|total ?energies|jet\b|agip|tankstelle|diesel|super e|benzin|werkstatt|atu\b|kfz|reifen|parkhaus|parken|waschanlage)/],["bewirtung",/(restaurant|gaststätte|ristorante|pizzeria|café|cafe|bistro|bar & |trattoria|bewirtung|speisen|getränke)/],
    ["waren",/(bauhaus|obi\b|hornbach|toom|hagebau|globus baumarkt|würth|conrad|reichelt|baustoff|elektro|kabel)/],["buero",/(büro|staples|mcpaper|papier|toner|druckerpatrone)/],["porto",/(deutsche post|dhl|hermes|dpd|ups|briefmarke|porto)/],
    ["software",/(adobe|microsoft|apple\.com|google|abo|lizenz|subscription|figma|notion)/],["telefon",/(telekom|vodafone|o2\b|1&1|congstar|internet|mobilfunk)/],["reise",/(deutsche bahn|db fernverkehr|hotel|flixbus|lufthansa|übernachtung)/],["hardware",/(media ?markt|saturn|cyberport|notebooksbilliger|gravis|apple store)/]];
  for (const [k, re] of KW) if (re.test(low)){ r.kategorie = k; break; }
  return r;
}
function mark(id){ const c = $(id); if (c) c.classList.add("ai"); }
function applyScan(r){
  let n = 0; const d = cur.data;
  if (r.typ === "ein" && d.typ !== "ein"){ d.kategorie = r.kategorie; setTyp("ein"); }
  if (typeof r.datum === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.datum)){ $("#fDatum").value = r.datum; mark("#cDatum"); n++; }
  if (r.partner){ $("#fPartner").value = String(r.partner).slice(0,80); mark("#cPartner"); n++; }
  if (r.beschreibung && !$("#fBeschr").value){ $("#fBeschr").value = String(r.beschreibung).slice(0,100); mark("#cBeschr"); n++; }
  if (r.nr || r.rechnungsnummer){ $("#fNr").value = String(r.nr || r.rechnungsnummer).slice(0,40); mark("#cNr"); n++; }
  if (r.zahlart && ZAHL[r.zahlart]){ $("#fZahl").value = r.zahlart; mark("#cZahl"); n++; }
  if (r.kategorie && KAT[cur.data.typ].some(k=>k[0]===r.kategorie)){ $("#fKat").value = r.kategorie; mark("#cKat"); n++; }
  const br = typeof r.brutto === "number" ? Math.round(r.brutto*100) : parseEur(r.brutto);
  if (br){ $("#fBrutto").value = dec(br); mark("#cBrutto"); n++; }
  const st = Array.isArray(r.steuer) ? r.steuer.filter(s => s && isFinite(Number(s.satz))) : [];
  if (st.length === 1 && [19,7,0].includes(Number(st[0].satz))){ $("#fSatz").value = String(Number(st[0].satz)); mark("#cSatz"); n++; }
  else if (st.length > 1){ $("#fSatz").value = "mix"; mark("#cSatz"); const u = r.steuerSumme ?? st.reduce((s,x) => s + (Number(x.ust)||0), 0); if (u){ $("#fUst").value = dec(Math.round(u*100)); mark("#cUst"); } n++; }
  updateCalc(); return n;
}
function readForm(){
  const d = cur.data;
  d.datum = $("#fDatum").value; d.kategorie = $("#fKat").value; d.partner = $("#fPartner").value.trim(); d.beschreibung = $("#fBeschr").value.trim(); d.nr = $("#fNr").value.trim();
  d.zahlart = $("#fZahl").value; d.brutto = parseEur($("#fBrutto").value) ?? 0; d.satz = $("#fSatz").value; d.ust = d.satz === "mix" ? (parseEur($("#fUst").value) ?? 0) : null;
  d.anlass = $("#fAnlass").value.trim(); d.teilnehmer = $("#fTeiln").value.trim(); d.notiz = $("#fNotiz").value.trim(); d.geprueft = $("#fGeprueft").checked;
  return d;
}
function updateCalc(){
  if (!cur) return;
  const d = readForm(), c = calc(d), k = state.settings.kleinunternehmer;
  $("#cUst").hidden = k || d.satz !== "mix"; $("#bewirtung").hidden = d.kategorie !== "bewirtung";
  const g = $("#calc"); g.textContent = "";
  const line = (l, v, cls) => el("div",{class:"cell "+(cls||"")}, el("span",{class:"grow",text:l}), el("span",{class:"v",text:v}));
  if (k) g.append(line("Betrag", eur(c.brutto), "tot"));
  else g.append(line("Netto", eur(c.netto)), line((d.typ==="ein"?"Umsatzsteuer":"Vorsteuer")+(d.satz!=="mix"?" "+d.satz+" %":""), eur(c.ust)), line("Brutto", eur(c.brutto), "tot"));
  if (d.kategorie === "bewirtung") g.append(line("Absetzbar (70 %)", eur(abzug(d))));
  const h = $("#hints"); h.textContent = "";
  if (d.kategorie==="hardware" && c.netto > 80000) h.append(el("div",{class:"note",text:"Über 800 € netto ist das kein geringwertiges Wirtschaftsgut mehr. Es wird über mehrere Jahre abgeschrieben."}));
  if (d.kategorie==="bewirtung" && (!d.anlass || !d.teilnehmer)) h.append(el("div",{class:"note",text:"Für Bewirtungen verlangt das Finanzamt Anlass und Teilnehmer."}));
  if (d.typ==="aus" && c.brutto > 25000 && !k) h.append(el("div",{class:"note info",text:"Über 250 € brutto: Prüfe, ob dein Name und die Steuernummer des Ausstellers auf der Rechnung stehen."}));
}
async function save(){
  const d = readForm();
  if (!d.datum){ toast("Bitte ein Datum eintragen."); return; }
  if (!d.brutto){ toast("Bitte den Betrag eintragen."); $("#fBrutto").focus(); return; }
  const btn = $("#shSave"); btn.disabled = true;
  try {
    const now = new Date().toISOString();
    if (cur.isNew){ d.id = uid(); d.lfd = nextLfd(d.datum); d.erstellt = now; }
    if (cur.file){
      const fid = uid(); await store.putFile(fid, cur.file);
      if (d.datei) await store.delFile(d.datei.id).catch(()=>{});
      const ext = cur.file.type === "application/pdf" ? "pdf" : "jpg";
      d.datei = {id:fid, type:cur.file.type || "image/jpeg", name:(cur.file.name && cur.file.type==="application/pdf") ? cur.file.name : "beleg."+ext};
      d.thumb = cur.file.type.startsWith("image/") ? await makeThumb(cur.file) : null;
    }
    d.geaendert = now;
    await store.put(d);
    toast(cur.isNew ? "Beleg "+d.lfd+" gesichert" : "Änderungen gesichert");
    closeSheet(); reload();
  } catch(e){ toast(e?.name === "QuotaExceededError" ? "Speicher voll. Bitte alte Belege sichern und löschen." : "Sichern hat nicht geklappt."); }
  finally { btn.disabled = false; }
}

/* ---------- Dateiauswahl ---------- */
let pickIntoSheet = false;
function pick(kind, intoSheet){
  if (kind === "manual") return openSheet(null);
  pickIntoSheet = !!intoSheet; const inp = kind === "camera" ? $("#inCam") : $("#inFile"); inp.value = ""; inp.click();
}
["#inCam","#inFile"].forEach(id => $(id).addEventListener("change", e => { const f = e.target.files?.[0]; if (!f) return; if (pickIntoSheet && cur) handleFile(f); else openSheet(null, f); }));

/* ---------- Export & Sicherung ---------- */
async function saveFile(name, data, mime){
  const blob = data instanceof Blob ? data : new Blob([data], {type:mime});
  if (IN_CLAUDE){
    if (!DL){ toast("Dateien speichern ist in dieser Ansicht nicht möglich."); return; }
    try { await DL.save({filename:name, data:blob}); toast("Datei gesichert"); } catch(e){ if (e?.code !== "declined") toast(e?.code === "host_unavailable" ? "Diese App kann keine Dateien speichern. Bitte im Browser öffnen." : "Speichern hat nicht geklappt."); }
    return;
  }
  const file = new File([blob], name, {type:mime || blob.type});
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && navigator.canShare && navigator.canShare({files:[file]})){ try { await navigator.share({files:[file], title:name}); return; } catch(e){ if (e.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const csvCell = v => { v = v == null ? "" : String(v); return /[;"\n\r]/.test(v) ? '"'+v.replace(/"/g,'""')+'"' : v; };
$("#exCsv").addEventListener("click", () => {
  const list = state.belege.filter(inYear).sort((a,b) => (a.datum||"").localeCompare(b.datum||"") || (a.lfd||"").localeCompare(b.lfd||""));
  if (!list.length) return toast("Keine Belege in "+state.year+".");
  const k = state.settings.kleinunternehmer;
  const lines = [["Belegnr.","Datum","Art","Partner","Beschreibung","Rechnungsnr.","Kategorie","Netto","USt-Satz","USt","Brutto","Absetzbar","Zahlart","Anlass Bewirtung","Teilnehmer","Notiz","Belegdatei","Geprüft"].join(";")];
  list.forEach(b => { const c = calc(b); lines.push([b.lfd, dDE(b.datum), b.typ==="ein"?"Einnahme":"Ausgabe", b.partner, b.beschreibung, b.nr, KATNAME[b.kategorie]||"", dec(c.netto), k?"§ 19":(b.satz==="mix"?"gemischt":b.satz+" %"), dec(c.ust), dec(c.brutto), b.typ==="ein"?"":dec(abzug(b)), ZAHL[b.zahlart]||"", b.anlass, b.teilnehmer, b.notiz, b.datei?fileName(b):"fehlt", b.geprueft?"ja":"nein"].map(csvCell).join(";")); });
  saveFile("Belege-"+state.year+".csv", "﻿"+lines.join("\r\n"), "text/csv");
});
$("#exEuer").addEventListener("click", () => {
  const {rows, t, gewinn} = euerRows(); if (!rows.length) return toast("Keine Belege in "+state.year+".");
  const lines = [csvCell("EÜR-Übersicht "+state.year+(state.settings.firma?" – "+state.settings.firma:"")), "", "Bereich;Position;Betrag"];
  rows.forEach(r => lines.push([r[0], r[1], dec(r[2])].map(csvCell).join(";")));
  lines.push("", ["Ergebnis","Gewinn / Verlust",dec(gewinn)].map(csvCell).join(";"));
  if (!state.settings.kleinunternehmer) lines.push(["Umsatzsteuer","Zahllast (USt − Vorsteuer)",dec(t.zahllast)].map(csvCell).join(";"));
  saveFile("EUER-"+state.year+".csv", "﻿"+lines.join("\r\n"), "text/csv");
});
function fileName(b){ const ext = b.datei?.type === "application/pdf" ? "pdf" : "jpg"; const p = (b.partner||"Beleg").replace(/[^\p{L}\d]+/gu,"-").replace(/^-|-$/g,"").slice(0,30); return `${b.lfd}_${b.datum}_${p}.${ext}`; }
$("#exFotos").addEventListener("click", async () => {
  const list = state.belege.filter(inYear).filter(b => b.datei); if (!list.length) return toast("Keine Belegfotos in "+state.year+".");
  toast("ZIP wird erstellt …");
  try {
    if (!window.JSZip) await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");
    const zip = new window.JSZip();
    for (const b of list){ const blob = await store.getFile(b.datei.id); if (blob) zip.file(fileName(b), blob); }
    const out = await zip.generateAsync({type:"blob"});
    saveFile("Belegfotos-"+state.year+".zip", out, "application/zip");
  } catch { toast("ZIP konnte nicht erstellt werden. Bitte Internetverbindung prüfen."); }
});
const blobToData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
$("#bkExport").addEventListener("click", async () => {
  try {
    const belege = await store.all(), files = {};
    for (const b of belege) if (b.datei){ const f = await store.getFile(b.datei.id); if (f) files[b.datei.id] = await blobToData(f); }
    const kunden = await store.allOf("kunden"), rechnungen = await store.allOf("rechnungen"), rsettings = await store.getMeta("rsettings");
    const bp = await store.getFile("briefpapier"); if (bp) files["briefpapier"] = await blobToData(bp);
    const data = JSON.stringify({app:"belegbuch", version:2, erstellt:new Date().toISOString(), settings:state.settings, belege, kunden, rechnungen, rsettings, files});
    await saveFile("belegbuch-sicherung-"+today()+".json", data, "application/json");
    await store.putMeta("lastBackup", new Date().toISOString());
  } catch { toast("Sicherung hat nicht geklappt."); }
});
function dataToBlob(url){ const [h, b64] = url.split(","), mime = (h.match(/data:([^;]+)/)||[])[1] || "application/octet-stream", bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], {type:mime}); }
$("#bkImport").addEventListener("click", () => { $("#inBackup").value = ""; $("#inBackup").click(); });
$("#inBackup").addEventListener("change", async e => {
  const f = e.target.files?.[0]; if (!f) return;
  let data; try { data = JSON.parse(await f.text()); if (data.app !== "belegbuch" || !Array.isArray(data.belege)) throw 0; } catch { return toast("Das ist keine gültige Belegbuch-Sicherung."); }
  const box = $("#bkConfirm"); box.hidden = false; box.textContent = "";
  box.append(el("div",{class:"confirmbox",style:"width:100%"}, el("p",{text:`${data.belege.length} Belege${data.rechnungen ? ", "+data.rechnungen.length+" Rechnungen, "+(data.kunden||[]).length+" Kunden" : ""} vom ${dDE((data.erstellt||"").slice(0,10))} wiederherstellen? Vorhandene Belege mit gleicher Nummer werden überschrieben.`}),
    el("div",{class:"row"}, el("button",{class:"pillbtn blue",type:"button",onclick:async () => {
      try { for (const [id, url] of Object.entries(data.files||{})){ await store.putFile(id, dataToBlob(url)); }
        for (const b of data.belege) await store.put(b);
        for (const k of data.kunden||[]) await store.putIn("kunden", k);
        for (const r of data.rechnungen||[]) await store.putIn("rechnungen", r);
        if (data.rsettings) await store.putMeta("rsettings", data.rsettings);
        if (data.settings){ state.settings = {...state.settings, ...data.settings}; await store.putMeta("settings", state.settings); }
        toast(data.belege.length+" Belege wiederhergestellt"); } catch { toast("Wiederherstellen hat nicht geklappt."); }
      box.hidden = true; await reload(); await rLoad(); }}, "Wiederherstellen"), el("button",{class:"pillbtn gray",type:"button",onclick:()=>{ box.hidden = true; }}, "Abbrechen"))));
});
let setT; function saveSettings(){ clearTimeout(setT); setT = setTimeout(async () => { state.settings = {firma:$("#sFirma").value.trim(), kleinunternehmer:$("#sKlein").checked}; try { await store.putMeta("settings", state.settings); } catch {} render(); }, 400); }
$("#sFirma").addEventListener("input", saveSettings); $("#sKlein").addEventListener("change", saveSettings);

/* ================= RECHNUNGEN ================= */
const LIB_PDFLIB = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
const LIB_PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const LIB_PDFJS_W = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const EINHEITEN = ["Std.","Tag","Stk.","Pauschal","Monat","km","Projekt"];
const RDEF = { absender:"", name:"", steuernummer:"", ustid:"", inhaber:"", iban:"", bic:"", bank:"", prefix:"RE-{JAHR}-", stellen:3, counters:{}, ziel:14,
  einleitung:"vielen Dank für Ihren Auftrag. Für die erbrachten Leistungen stelle ich Ihnen folgenden Betrag in Rechnung:", schluss:"Ich freue mich auf die weitere Zusammenarbeit.", gruss:"Viele Grüße",
  akzent:"#ea3323", mL:25, mR:20, mTop2:40, mBot:36, briefpapier:null };
const rstate = { settings:{...RDEF}, kunden:[], rechnungen:[], bp:null, tab:"rechnungen", q:"" };

async function rLoad(){
  try { const s = await store.getMeta("rsettings"); if (s) rstate.settings = {...RDEF, ...s}; } catch {}
  try { rstate.kunden = await store.allOf("kunden"); rstate.rechnungen = await store.allOf("rechnungen"); } catch { rstate.kunden = []; rstate.rechnungen = []; }
  try { const f = await store.getFile("briefpapier"); rstate.bp = f ? await f.arrayBuffer() : null; } catch { rstate.bp = null; }
  if (state.view === "rechnungen") renderRechnungen();
}
const rSaveSettings = async () => { try { await store.putMeta("rsettings", rstate.settings); } catch { toast("Speichern hat nicht geklappt."); } };

/* ---------- Rechenlogik ---------- */
const addDays = (iso, n) => { const d = new Date(iso+"T12:00:00"); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); };
const posNetto = p => Math.round((Number(p.menge)||0) * (p.preis||0));
const fmtMenge = m => (Number(m)||0).toLocaleString("de-DE",{maximumFractionDigits:2});
function rSum(r){
  const klein = state.settings.kleinunternehmer, groups = {};
  let netto = 0;
  (r.pos||[]).forEach(p => { const n = posNetto(p); netto += n; const s = klein ? 0 : Number(p.satz ?? 19); groups[s] = (groups[s]||0) + n; });
  const steuer = Object.entries(groups).filter(([s]) => Number(s) > 0).map(([s, n]) => ({satz:Number(s), netto:n, ust:Math.round(n*Number(s)/100)})).sort((a,b)=>b.satz-a.satz);
  const ust = steuer.reduce((a,x)=>a+x.ust,0);
  return {netto, steuer, ust, brutto:netto+ust, klein};
}
function rStatus(r){
  if (!r.nummer) return ["Entwurf",""];
  if (r.bezahltAm) return ["Bezahlt","green"];
  if (r.faellig && r.faellig < today()) return ["Überfällig","red"];
  return ["Offen","blue"];
}
function counterKey(datum){ return rstate.settings.prefix.includes("{JAHR}") ? (datum||today()).slice(0,4) : "all"; }
function formatNr(datum, n){ const s = rstate.settings; return s.prefix.replace("{JAHR}", (datum||today()).slice(0,4)) + String(n).padStart(Number(s.stellen)||1, "0"); }
function nextNr(datum){ return (rstate.settings.counters[counterKey(datum)]||0) + 1; }
function nextKdNr(){ const max = rstate.kunden.reduce((m,k) => Math.max(m, parseInt(String(k.nr||"").replace(/\D/g,""))||0), 1000); return "K-"+(max+1); }
const nRe = n => n+(n === 1 ? " Rechnung" : " Rechnungen");
const kName = k => k ? (k.firma || k.ansprech || "Ohne Namen") : "Kein Kunde";

/* ---------- Ansicht ---------- */
function renderRechnungen(){
  const S = rstate.settings, setup = $("#rSetup"); setup.textContent = "";
  const missing = [];
  if (!rstate.bp) missing.push("Briefpapier");
  if (!S.steuernummer && !S.ustid) missing.push("Steuernummer");
  if (!S.iban) missing.push("Bankverbindung");
  if (missing.length) setup.append(el("div",{class:"setupcard"}, el("div",{}, el("strong",{text: rstate.bp ? "Vorlage vervollständigen" : "Rechnungsvorlage einrichten"}), el("p",{text:"Noch offen: "+missing.join(", ")+". Das brauchst du einmal, danach entsteht jede Rechnung auf deinem Briefpapier."})), el("button",{class:"pillbtn blue",type:"button",onclick:editVorlage},"Einrichten")));
  $("#rVorlageS").textContent = rstate.bp ? (S.briefpapier?.name || "Briefpapier hinterlegt")+" · Nächste Nr. "+formatNr(today(), nextNr(today())) : "Briefpapier, Bankdaten, Steuernummer, Nummernkreis";
  const yr = rstate.rechnungen.filter(r => (r.datum||"").startsWith(String(state.year)));
  const sumOf = l => l.reduce((a,r)=>a+rSum(r).brutto,0);
  const offen = rstate.rechnungen.filter(r => r.nummer && !r.bezahltAm), ueber = offen.filter(r => r.faellig && r.faellig < today()), bez = yr.filter(r => r.bezahltAm);
  const k = $("#rKpis"); k.textContent = "";
  k.append(kpi("Offen","var(--blue)",eur(sumOf(offen)),nRe(offen.length)), kpi("Überfällig","var(--red)",eur(sumOf(ueber)),nRe(ueber.length), ueber.length?"neg":""),
    kpi("Bezahlt "+state.year,"var(--bar-in)",eur(sumOf(bez)),nRe(bez.length)), kpi("Kunden",null,String(rstate.kunden.length),"angelegt"));
  $$("#rSeg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === rstate.tab)));
  $("#rq").placeholder = rstate.tab === "kunden" ? "Name, Kundennummer, Ort" : "Nummer, Kunde, Betreff";
  const q = rstate.q.trim().toLowerCase(), box = $("#rList"); box.textContent = "";
  if (rstate.tab === "kunden"){
    const list = rstate.kunden.filter(c => !q || [c.nr,c.firma,c.ansprech,c.ort,c.email].join(" ").toLowerCase().includes(q)).sort((a,b) => kName(a).localeCompare(kName(b),"de"));
    if (!rstate.kunden.length) return box.append(rEmpty("Noch keine Kunden","Lege deinen ersten Kunden an. Die Kundennummer wird automatisch vergeben.","Kunde anlegen",()=>editKunde(null)));
    if (!list.length) return box.append(el("p",{class:"caption",style:"text-align:center",text:"Keine Treffer."}));
    box.append(el("div",{class:"group"}, list.map(c => { const n = rstate.rechnungen.filter(r => r.kundeId === c.id).length;
      return el("button",{class:"cell inset",type:"button",onclick:()=>editKunde(c)}, el("span",{class:"avatar",text:(kName(c)[0]||"?").toUpperCase()}),
        el("span",{class:"grow"}, el("span",{class:"t",text:kName(c)}), el("span",{class:"s",text:[c.nr, c.firma && c.ansprech ? c.ansprech : null, c.ort].filter(Boolean).join(" · ")})),
        el("span",{class:"v",style:"font-size:15px",text:n ? n+" Re." : ""}), chev()); })));
    return;
  }
  const list = rstate.rechnungen.filter(r => !r.nummer || (r.datum||"").startsWith(String(state.year)))
    .filter(r => !q || [r.nummer, kName(r.kunde), r.betreff, r.kunde?.nr].join(" ").toLowerCase().includes(q))
    .sort((a,b) => (!a.nummer ? -1 : 0) - (!b.nummer ? -1 : 0) || (b.datum||"").localeCompare(a.datum||"") || (b.nummer||"").localeCompare(a.nummer||""));
  if (!rstate.rechnungen.length) return box.append(rEmpty("Noch keine Rechnungen","Erstelle deine erste Rechnung. Positionen, Kunde und Texte kannst du jederzeit ändern.","Rechnung erstellen",()=>editRechnung(null)));
  if (!list.length) return box.append(el("p",{class:"caption",style:"text-align:center",text:"Keine Rechnungen in "+state.year+"."}));
  box.append(el("div",{class:"group"}, list.map(rRow)));
}
function rEmpty(h, p, btn, fn){ return el("div",{class:"empty"}, el("div",{class:"glyph"}, svg('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h4"/>')), el("h3",{text:h}), el("p",{text:p}), el("div",{style:"margin-top:8px"}, el("button",{class:"pillbtn blue",type:"button",onclick:fn},btn))); }
function rRow(r){
  const [st, cls] = rStatus(r), sum = rSum(r);
  return el("button",{class:"cell",type:"button",onclick:()=>editRechnung(r)},
    el("span",{class:"grow"}, el("span",{class:"t"}, r.nummer || "Entwurf", el("span",{class:"pill "+cls,text:st})), el("span",{class:"s",text:[kName(r.kunde), r.datum ? dDE(r.datum) : null, r.betreff].filter(Boolean).join(" · ")})),
    el("span",{class:"amt",text:eur(sum.brutto)}), chev());
}

/* ---------- Panel (iOS-Sheet) ---------- */
function panel(title, {save, saveLabel="Sichern", cancelLabel="Abbrechen", wide}={}){
  const body = el("div",{class:"sheetbody"});
  const saveBtn = save ? el("button",{class:"navbtn",type:"button",style:"justify-self:end;font-weight:600"}, saveLabel) : el("span");
  const head = el("div",{class:"sheethead"}, el("button",{class:"navbtn",type:"button",style:"justify-self:start"}, cancelLabel), el("h2",{text:title}), saveBtn);
  const sheet = el("div",{class:"sheet"+(wide?" wide":""),role:"dialog","aria-modal":"true","aria-label":title}, head, body);
  const ov = el("div",{class:"overlay"}, sheet);
  const close = () => { ov.remove(); if (!document.querySelector(".overlay:not([hidden])")) document.body.style.overflow = ""; };
  head.firstChild.addEventListener("click", close);
  ov.addEventListener("click", e => { if (e.target === ov) close(); });
  if (save) saveBtn.addEventListener("click", async () => { saveBtn.disabled = true; try { if (await save() !== false) close(); } finally { saveBtn.disabled = false; } });
  document.body.append(ov); document.body.style.overflow = "hidden";
  return {body, close, head, title:head.children[1]};
}
const field = (label, input, opts={}) => el("label",{class:"cell"+(opts.cls?" "+opts.cls:"")}, el("span",{class:"lbl",text:label}), input);
const inp = (val, attrs={}) => { const i = el("input",{type:"text",...attrs}); i.value = val ?? ""; return i; };
const area = (val, attrs={}) => { const t = el("textarea", attrs); t.value = val ?? ""; return t; };
const sec = (cap, ...kids) => el("div",{class:"section"}, cap ? el("p",{class:"caption up",text:cap}) : null, ...kids);

/* ---------- Kunden ---------- */
function editKunde(k, onPicked){
  const isNew = !k, c = k ? {...k} : {id:uid(), nr:nextKdNr(), land:"Deutschland"};
  const f = { nr:inp(c.nr), firma:inp(c.firma,{placeholder:"Firma oder Name",autocomplete:"organization"}), ansprech:inp(c.ansprech,{placeholder:"optional"}), strasse:inp(c.strasse,{placeholder:"Straße und Nr.",autocomplete:"street-address"}),
    plz:inp(c.plz,{placeholder:"PLZ",inputmode:"numeric",autocomplete:"postal-code"}), ort:inp(c.ort,{placeholder:"Ort",autocomplete:"address-level2"}), land:inp(c.land), email:inp(c.email,{type:"email",placeholder:"optional",autocomplete:"email"}),
    ustid:inp(c.ustid,{placeholder:"optional"}), notiz:area(c.notiz,{placeholder:"Notiz zum Kunden"}) };
  const P = panel(isNew ? "Neuer Kunde" : kName(c), { save: async () => {
    for (const key in f) c[key] = f[key].value.trim();
    if (!c.firma && !c.ansprech){ toast("Bitte Firma oder Name eintragen."); return false; }
    if (rstate.kunden.some(x => x.id !== c.id && x.nr && x.nr === c.nr)){ toast("Die Kundennummer "+c.nr+" ist schon vergeben."); return false; }
    await store.putIn("kunden", c); rstate.kunden = rstate.kunden.filter(x => x.id !== c.id).concat(c);
    for (const r of rstate.rechnungen.filter(r => r.kundeId === c.id && !r.nummer)){ r.kunde = {...c}; await store.putIn("rechnungen", r); }
    toast(isNew ? "Kunde "+c.nr+" angelegt" : "Kunde gesichert"); renderRechnungen(); if (onPicked) onPicked(c);
  }});
  P.body.append(
    sec(null, el("div",{class:"group"}, field("Kundennr.", f.nr), field("Firma / Name", f.firma), field("Ansprechpartner", f.ansprech))),
    sec("Anschrift", el("div",{class:"group"}, field("Straße", f.strasse), field("PLZ", f.plz), field("Ort", f.ort), field("Land", f.land))),
    sec("Weitere Angaben", el("div",{class:"group"}, field("E-Mail", f.email), field("USt-IdNr.", f.ustid), el("label",{class:"cell"}, f.notiz))));
  if (!isNew){
    const list = rstate.rechnungen.filter(r => r.kundeId === c.id).sort((a,b)=>(b.datum||"").localeCompare(a.datum||""));
    if (list.length) P.body.append(sec("Rechnungen", el("div",{class:"group"}, list.map(r => { const b = rRow(r); b.addEventListener("click", P.close, {capture:true}); return b; }))));
    const del = el("div",{class:"group"}); const drawDel = conf => { del.textContent = "";
      if (!conf) del.append(el("button",{class:"cell red",type:"button",style:"justify-content:center",onclick:()=>drawDel(true)},"Kunde löschen"));
      else del.append(el("div",{class:"confirmbox"}, el("p",{text: list.length ? "Kunde löschen? Seine "+list.length+" Rechnungen bleiben mit der gespeicherten Anschrift erhalten." : "Kunde endgültig löschen?"}),
        el("div",{class:"row"}, el("button",{class:"pillbtn red",type:"button",onclick:async()=>{ await store.delIn("kunden", c.id); rstate.kunden = rstate.kunden.filter(x=>x.id!==c.id); P.close(); toast("Kunde gelöscht"); renderRechnungen(); }},"Löschen"), el("button",{class:"pillbtn gray",type:"button",onclick:()=>drawDel(false)},"Abbrechen")))); };
    drawDel(false); P.body.append(del);
  }
}
function pickKunde(onPick){
  const P = panel("Kunde wählen", {cancelLabel:"Zurück"});
  const q = el("input",{type:"search",placeholder:"Suchen"}), listBox = el("div");
  const draw = () => { listBox.textContent = ""; const t = q.value.trim().toLowerCase();
    const list = rstate.kunden.filter(c => !t || [c.nr,c.firma,c.ansprech,c.ort].join(" ").toLowerCase().includes(t)).sort((a,b)=>kName(a).localeCompare(kName(b),"de"));
    const g = el("div",{class:"group"}, el("button",{class:"cell blue",type:"button",onclick:()=>{ P.close(); editKunde(null, onPick); }}, "+ Neuer Kunde"));
    list.forEach(c => g.append(el("button",{class:"cell inset",type:"button",onclick:()=>{ P.close(); onPick(c); }}, el("span",{class:"avatar",text:(kName(c)[0]||"?").toUpperCase()}), el("span",{class:"grow"}, el("span",{class:"t",text:kName(c)}), el("span",{class:"s",text:[c.nr,c.ort].filter(Boolean).join(" · ")})))));
    listBox.append(g); };
  q.addEventListener("input", draw); draw();
  P.body.append(el("div",{class:"searchbar"}, svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'), q), listBox);
}

/* ---------- Rechnung bearbeiten ---------- */
function newRechnung(){
  const S = rstate.settings, d = today();
  return { id:uid(), nummer:null, datum:d, leistung:MONL[new Date().getMonth()]+" "+new Date().getFullYear(), ziel:Number(S.ziel)||14, betreff:"", anrede:"", einleitung:S.einleitung, schluss:S.schluss,
    pos:[{id:uid(), text:"", details:"", menge:1, einheit:"Std.", preis:0, satz:19}], kundeId:null, kunde:null, erstellt:new Date().toISOString() };
}
function editRechnung(orig, opts={}){
  const r = orig ? JSON.parse(JSON.stringify(orig)) : (opts.from || newRechnung());
  const isNew = !orig, klein = () => state.settings.kleinunternehmer;
  let dirty = false;
  const P = panel(r.nummer || "Neue Rechnung", { wide:true, save: async () => { if (!collect()) return false; await persist(); toast(r.nummer ? "Rechnung "+r.nummer+" gesichert" : "Entwurf gesichert"); } });
  const anredeFor = k => k && k.ansprech ? "Guten Tag "+k.ansprech+"," : "Sehr geehrte Damen und Herren,";
  if (!r.anrede) r.anrede = anredeFor(r.kunde);

  // Kunde
  const kundeCell = el("button",{class:"cell",type:"button"});
  const drawKunde = () => { kundeCell.textContent = ""; const k = r.kunde;
    kundeCell.append(el("span",{class:"ic",style:"background:var(--blue)"}, svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>')),
      el("span",{class:"grow"}, el("span",{class:"t",text: k ? kName(k) : "Kunde wählen"}), el("span",{class:"s",text: k ? [k.nr, [k.strasse, [k.plz,k.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean).join(" · ") : "Aus der Kundenliste oder neu anlegen"})), chev()); };
  kundeCell.addEventListener("click", () => pickKunde(k => { const prev = r.anrede; r.kundeId = k.id; r.kunde = {...k}; if (!prev || prev === anredeFor(null) || /^Guten Tag /.test(prev)) { r.anrede = anredeFor(k); fAnrede.value = r.anrede; } drawKunde(); dirty = true; }));
  drawKunde();

  // Kopfdaten
  const fNr = inp(r.nummer || "", {placeholder:"wird beim Erstellen vergeben", readonly: r.nummer ? false : true});
  const fDatum = inp(r.datum, {type:"date"}), fLeist = inp(r.leistung, {placeholder:"z. B. November 2026 oder 12.11.2026"}), fZiel = el("select");
  [0,7,10,14,21,30].forEach(n => fZiel.append(el("option",{value:n,text: n ? n+" Tage" : "sofort"})));
  if (![0,7,10,14,21,30].includes(Number(r.ziel))) fZiel.append(el("option",{value:r.ziel,text:r.ziel+" Tage"}));
  fZiel.value = String(r.ziel);
  const fBetreff = inp(r.betreff, {placeholder:"z. B. Imagefilm Frühjahr"}), fAnrede = inp(r.anrede), fEinl = area(r.einleitung), fSchluss = area(r.schluss);
  const faelligS = el("span",{class:"v"});
  const drawFaellig = () => { faelligS.textContent = fDatum.value ? dDE(addDays(fDatum.value, Number(fZiel.value))) : "–"; };
  [fDatum, fZiel].forEach(x => x.addEventListener("change", drawFaellig)); drawFaellig();

  // Positionen
  const posBox = el("div",{class:"view",style:"gap:12px"}), sumBox = el("div",{class:"group sumgroup"});
  const known = (() => { const m = new Map(); rstate.rechnungen.forEach(x => (x.pos||[]).forEach(p => { if (p.text) m.set(p.text, p); })); return m; })();
  const dl = el("datalist",{id:"posSuggest-"+r.id}, [...known.keys()].slice(0,200).map(t => el("option",{value:t})));
  function drawPos(){
    posBox.textContent = "";
    r.pos.forEach((p, i) => {
      const t = inp(p.text, {placeholder:"Leistung, z. B. Schnitt & Farbkorrektur", list:dl.id, class:"left"}), d = area(p.details, {placeholder:"Details (optional)", rows:2});
      const m = inp(fmtMenge(p.menge), {inputmode:"decimal", class:"num"}), u = el("select"), pr = inp(p.preis ? dec(p.preis) : "", {inputmode:"decimal", placeholder:"0,00", class:"num"}), s = el("select");
      EINHEITEN.concat(EINHEITEN.includes(p.einheit) || !p.einheit ? [] : [p.einheit]).forEach(x => u.append(el("option",{value:x,text:x}))); u.value = p.einheit || "Std.";
      [19,7,0].forEach(x => s.append(el("option",{value:x,text:x+" %"}))); s.value = String(p.satz ?? 19);
      const tot = el("strong",{class:"num"});
      const upd = () => { p.text = t.value; p.details = d.value; p.menge = parseFloat(m.value.replace(/\./g,"").replace(",", ".")) || 0; p.einheit = u.value; p.preis = parseEur(pr.value) || 0; p.satz = Number(s.value); tot.textContent = eur(posNetto(p)); drawSum(); dirty = true; };
      t.addEventListener("change", () => { const k = known.get(t.value); if (k && !p.preis){ pr.value = dec(k.preis); u.value = k.einheit || u.value; s.value = String(k.satz ?? 19); if (!d.value && k.details) d.value = k.details; } upd(); });
      [t,d,m,pr].forEach(x => x.addEventListener("input", upd)); [u,s].forEach(x => x.addEventListener("change", upd));
      const act = (label, path, fn, dis) => el("button",{class:"iconbtn",type:"button","aria-label":label,title:label,disabled:dis||false,onclick:fn}, svg(path));
      const card = el("div",{class:"poscard"},
        el("div",{class:"poshead"}, el("span",{class:"posnr",text:"Position "+(i+1)}),
          act("Nach oben",'<path d="M12 19V5M5 12l7-7 7 7"/>',()=>{ [r.pos[i-1], r.pos[i]] = [r.pos[i], r.pos[i-1]]; dirty = true; drawPos(); }, i===0),
          act("Nach unten",'<path d="M12 5v14M5 12l7 7 7-7"/>',()=>{ [r.pos[i+1], r.pos[i]] = [r.pos[i], r.pos[i+1]]; dirty = true; drawPos(); }, i===r.pos.length-1),
          act("Duplizieren",'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',()=>{ r.pos.splice(i+1,0,{...p, id:uid()}); dirty = true; drawPos(); }),
          act("Entfernen",'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',()=>{ r.pos.splice(i,1); if (!r.pos.length) r.pos.push({id:uid(),text:"",details:"",menge:1,einheit:"Std.",preis:0,satz:19}); dirty = true; drawPos(); })),
        t, d,
        el("div",{class:"posgrid"+(klein()?" klein":"")},
          el("label",{}, el("span",{text:"Menge"}), m), el("label",{}, el("span",{text:"Einheit"}), u),
          el("label",{}, el("span",{text:"Einzelpreis netto"}), pr), klein() ? null : el("label",{}, el("span",{text:"USt"}), s)),
        el("div",{class:"postot"}, el("span",{text:"Gesamt netto"}), tot));
      tot.textContent = eur(posNetto(p));
      posBox.append(card);
    });
    posBox.append(el("button",{class:"pillbtn gray",type:"button",style:"justify-self:start",onclick:()=>{ const last = r.pos[r.pos.length-1]; r.pos.push({id:uid(), text:"", details:"", menge:1, einheit:last?.einheit||"Std.", preis:0, satz:last?.satz ?? 19}); dirty = true; drawPos(); posBox.querySelectorAll(".poscard input.left")[r.pos.length-1]?.focus(); }}, "+ Position hinzufügen"));
    drawSum();
  }
  function drawSum(){
    const s = rSum(r); sumBox.textContent = "";
    const line = (l, v, cls) => el("div",{class:"cell "+(cls||"")}, el("span",{class:"grow",text:l}), el("span",{class:"v",text:v}));
    if (s.klein) sumBox.append(line("Gesamtbetrag", eur(s.brutto), "tot"));
    else { sumBox.append(line("Summe netto", eur(s.netto))); s.steuer.forEach(x => sumBox.append(line("USt "+x.satz+" %", eur(x.ust)))); sumBox.append(line("Gesamtbetrag", eur(s.brutto), "tot")); }
  }
  function collect(){
    r.datum = fDatum.value; r.leistung = fLeist.value.trim(); r.ziel = Number(fZiel.value); r.faellig = r.datum ? addDays(r.datum, r.ziel) : null;
    r.betreff = fBetreff.value.trim(); r.anrede = fAnrede.value.trim(); r.einleitung = fEinl.value; r.schluss = fSchluss.value;
    if (r.nummer && fNr.value.trim() && fNr.value.trim() !== r.nummer){
      const n = fNr.value.trim(); if (rstate.rechnungen.some(x => x.id !== r.id && x.nummer === n)){ toast("Die Nummer "+n+" gibt es schon."); return false; } r.nummer = n; }
    if (!r.datum){ toast("Bitte ein Rechnungsdatum eintragen."); return false; }
    r.pos = r.pos.filter(p => p.text.trim() || p.preis || p.details.trim()); if (!r.pos.length) r.pos.push({id:uid(),text:"",details:"",menge:1,einheit:"Std.",preis:0,satz:19});
    if (r.kundeId && !r.nummer){ const k = rstate.kunden.find(x => x.id === r.kundeId); if (k) r.kunde = {...k}; }
    r.geaendert = new Date().toISOString(); return true;
  }
  async function persist(){
    await store.putIn("rechnungen", r);
    rstate.rechnungen = rstate.rechnungen.filter(x => x.id !== r.id).concat(JSON.parse(JSON.stringify(r)));
    if (r.belegId) await bookIncome(r, r.bezahltAm);
    dirty = false; renderRechnungen();
  }
  async function finalize(){
    if (!collect()) return;
    const problems = [];
    if (!r.kunde) problems.push("Kunde fehlt");
    if (!r.pos.some(p => p.text.trim() && p.preis)) problems.push("keine Position mit Preis");
    if (!r.leistung) problems.push("Leistungsdatum fehlt");
    if (problems.length){ toast("Noch nicht vollständig: "+problems.join(", ")+"."); return; }
    if (!r.nummer){
      const n = nextNr(r.datum); r.nummer = formatNr(r.datum, n);
      while (rstate.rechnungen.some(x => x.nummer === r.nummer)){ rstate.settings.counters[counterKey(r.datum)] = (rstate.settings.counters[counterKey(r.datum)]||0)+1; r.nummer = formatNr(r.datum, nextNr(r.datum)); }
      rstate.settings.counters[counterKey(r.datum)] = parseInt(r.nummer.replace(/^.*?(\d+)$/,"$1")) || n; await rSaveSettings();
      fNr.value = r.nummer; fNr.readOnly = false; P.title.textContent = r.nummer;
    }
    await persist(); drawActions(); exportPdf(r); preview(r);
  }

  // Aktionen
  const actBox = el("div",{class:"view",style:"gap:12px"});
  function drawActions(){
    actBox.textContent = "";
    const [st, cls] = rStatus(r);
    if (!r.nummer) actBox.append(el("button",{class:"pillbtn blue big",type:"button",onclick:finalize}, "Rechnung erstellen"), el("p",{class:"caption",style:"text-align:center",text:"Vergibt die nächste Rechnungsnummer ("+formatNr(fDatum.value||today(), nextNr(fDatum.value||today()))+") und speichert das PDF direkt."}));
    else actBox.append(el("div",{class:"statusline"}, el("span",{class:"pill "+cls,text:st}), el("span",{text: r.bezahltAm ? "bezahlt am "+dDE(r.bezahltAm) : "fällig am "+dDE(r.faellig)})));
    const g = el("div",{class:"group"});
    const btn = (label, fn, cls2) => el("button",{class:"cell "+(cls2||"blue"),type:"button",onclick:fn}, label);
    if (r.nummer) g.append(btn("PDF exportieren", async () => { if (!collect()) return; await persist(); exportPdf(r); }));
    g.append(btn(r.nummer ? "Vorschau & Bild-Export" : "Vorschau als Entwurf", async () => { if (!collect()) return; if (r.nummer) await persist(); preview(r); }));
    if (r.nummer && !r.bezahltAm) g.append(btn("Als bezahlt markieren", () => payDialog()));
    if (r.bezahltAm) g.append(btn("Zahlung zurücknehmen", async () => { await unbookIncome(r); r.bezahltAm = null; await persist(); drawActions(); toast("Zahlung zurückgenommen"); }));
    g.append(btn("Duplizieren", async () => { if (!collect()) return; if (dirty || isNew) await persist(); P.close();
      const c = JSON.parse(JSON.stringify(r)); Object.assign(c, {id:uid(), nummer:null, bezahltAm:null, belegId:null, datum:today(), erstellt:new Date().toISOString()}); c.pos.forEach(p => p.id = uid()); editRechnung(null, {from:c}); }));
    if (!isNew || dirty) g.append(btn(r.nummer ? "Rechnung löschen" : "Entwurf löschen", () => delConfirm(), "red"));
    actBox.append(g);
  }
  function delConfirm(){
    const box = el("div",{class:"group"}, el("div",{class:"confirmbox"}, el("p",{text: r.nummer ? "Gestellte Rechnungen solltest du nicht löschen, sondern stornieren. Trotzdem löschen?" : "Entwurf löschen?"}),
      el("div",{class:"row"}, el("button",{class:"pillbtn red",type:"button",onclick:async()=>{ if (r.belegId) await unbookIncome(r); await store.delIn("rechnungen", r.id); rstate.rechnungen = rstate.rechnungen.filter(x=>x.id!==r.id);
        if (r.nummer){ const k = counterKey(r.datum), num = parseInt(r.nummer.replace(/^.*?(\d+)$/,"$1")); if (rstate.settings.counters[k] === num){ rstate.settings.counters[k] = num-1; await rSaveSettings(); } }
        P.close(); toast("Gelöscht"); renderRechnungen(); }},"Löschen"), el("button",{class:"pillbtn gray",type:"button",onclick:drawActions},"Abbrechen"))));
    actBox.textContent = ""; actBox.append(box);
  }
  function payDialog(){
    const d = inp(today(), {type:"date"});
    const box = el("div",{class:"group"}, field("Zahlungseingang", d), el("div",{class:"confirmbox"}, el("p",{text:"Die Rechnung wird als Einnahme mit PDF in deine Belege übernommen (Datum = Zahlungseingang, wie es die EÜR verlangt)."}),
      el("div",{class:"row"}, el("button",{class:"pillbtn blue",type:"button",onclick:async()=>{ if (!collect()) return; r.bezahltAm = d.value || today(); await bookIncome(r, r.bezahltAm); await persist(); drawActions(); toast("Als bezahlt gebucht"); }},"Bezahlt"), el("button",{class:"pillbtn gray",type:"button",onclick:drawActions},"Abbrechen"))));
    actBox.textContent = ""; actBox.append(box);
  }

  drawPos(); drawActions();
  P.body.append(
    actBox,
    sec("Kunde", el("div",{class:"group"}, kundeCell)),
    sec("Rechnungsdaten", el("div",{class:"group"}, field("Rechnungsnr.", fNr), field("Datum", fDatum), field("Leistung", fLeist), field("Zahlungsziel", fZiel), el("div",{class:"cell"}, el("span",{class:"lbl",text:"Fällig am"}), faelligS), field("Betreff", fBetreff))),
    sec("Anschreiben", el("div",{class:"group"}, field("Anrede", fAnrede), el("label",{class:"cell"}, fEinl))),
    sec("Positionen", dl, posBox),
    sec("Summe", sumBox),
    sec("Schlusstext", el("div",{class:"group"}, el("label",{class:"cell"}, fSchluss))),
    el("p",{class:"caption",text: klein() ? "Kleinunternehmer: Auf der Rechnung steht der Hinweis nach § 19 UStG, es wird keine Umsatzsteuer ausgewiesen." : "Bankverbindung, Steuernummer und Zahlungsfrist werden automatisch aus der Rechnungsvorlage ergänzt."})
  );
  if (opts.from) dirty = true;
}

/* ---------- Buchung als Einnahme ---------- */
async function bookIncome(r, datum){
  const s = rSum(r);
  let bytes = null; try { bytes = await buildPdf(r); } catch {}
  const old = r.belegId ? state.belege.find(b => b.id === r.belegId) : null;
  const b = old ? {...old} : {id:uid(), lfd:nextLfd(datum), erstellt:new Date().toISOString(), typ:"ein", kategorie:"umsatz", zahlart:"ueberweisung", geprueft:true};
  Object.assign(b, { datum, partner:kName(r.kunde), beschreibung:r.betreff || "Rechnung "+r.nummer, nr:r.nummer, brutto:s.brutto, rechnungId:r.id, geaendert:new Date().toISOString() });
  if (s.steuer.length === 1){ b.satz = String(s.steuer[0].satz); b.ust = null; } else if (s.steuer.length > 1){ b.satz = "mix"; b.ust = s.ust; } else { b.satz = "0"; b.ust = null; }
  if (bytes){ if (b.datei) await store.delFile(b.datei.id).catch(()=>{}); const fid = uid(); await store.putFile(fid, new Blob([bytes], {type:"application/pdf"})); b.datei = {id:fid, type:"application/pdf", name:pdfName(r)}; b.thumb = null; }
  await store.put(b); r.belegId = b.id; await reload();
}
async function unbookIncome(r){
  if (!r.belegId) return; const b = state.belege.find(x => x.id === r.belegId);
  if (b){ await store.del(b.id); if (b.datei) await store.delFile(b.datei.id).catch(()=>{}); }
  r.belegId = null; await reload();
}
async function onBelegDeleted(rid){
  const r = rstate.rechnungen.find(x => x.id === rid); if (!r) return;
  r.belegId = null; r.bezahltAm = null; await store.putIn("rechnungen", r);
}

/* ---------- PDF ---------- */
const pdfName = r => ("Rechnung_"+(r.nummer||"Entwurf")+"_"+kName(r.kunde)).replace(/[^\p{L}\d\-_]+/gu,"_").replace(/_+/g,"_").slice(0,80)+".pdf";
const WINANSI = new Set([..."€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ"]);
const MAPCH = {"−":"-","‐":"-","‑":"-","→":"->","←":"<-","✓":"v","×":"x","⁄":"/"," ":" "," ":" ","­":""};
function win(t){ let o = ""; for (const ch of String(t ?? "")){ const c = ch.codePointAt(0); if (c === 10 || (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || WINANSI.has(ch)) o += ch; else if (MAPCH[ch] !== undefined) o += MAPCH[ch]; else if (c === 9) o += " "; else o += "?"; } return o; }
function hexRgb(h){ const m = /^#?([0-9a-f]{6})$/i.exec(h||""); const n = m ? parseInt(m[1],16) : 0xea3323; return [(n>>16&255)/255, (n>>8&255)/255, (n&255)/255]; }
async function ensurePdfLib(){ if (!window.PDFLib) await loadScript(LIB_PDFLIB); return window.PDFLib; }
async function ensurePdfJs(){
  if (!window.pdfjsLib){ await loadScript(LIB_PDFJS); }
  if (!window.pdfjsWorker){ try { await loadScript(LIB_PDFJS_W); } catch {} }
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = LIB_PDFJS_W; return window.pdfjsLib;
}

async function buildPdf(r){
  const {PDFDocument, StandardFonts, rgb} = await ensurePdfLib();
  const S = rstate.settings, sum = rSum(r), mm = v => v*72/25.4;
  const doc = await PDFDocument.create();
  doc.setTitle(win("Rechnung "+(r.nummer||"Entwurf"))); doc.setAuthor(win(S.name || S.absender || "")); doc.setCreator("belegbuch"); doc.setLanguage("de-DE");
  let bg = [];
  if (rstate.bp){ try { const src = await PDFDocument.load(rstate.bp.slice(0)); const idx = src.getPageCount() > 1 ? [0,1] : [0]; bg = await doc.embedPdf(src, idx); } catch { bg = []; } }
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, L = mm(S.mL), R = W - mm(S.mR), BOT = mm(S.mBot);
  const [ar, ag, ab] = hexRgb(S.akzent), ACC = rgb(ar, ag, ab), INK = rgb(.11,.11,.12), GRAY = rgb(.42,.42,.45), LINE = rgb(.82,.82,.84);
  const pages = [];
  const newPage = () => { const p = doc.addPage([W, H]); const b = bg[pages.length ? (bg[1] ? 1 : 0) : 0]; if (b) p.drawPage(b, {x:0, y:0, width:W, height:H}); pages.push(p); return p; };
  const width = (t, f, s) => f.widthOfTextAtSize(win(t), s);
  const text = (p, t, x, y, o={}) => { const f = o.font || F, s = o.size || 9.5; t = win(t); const xx = o.align === "right" ? x - f.widthOfTextAtSize(t, s) : x; p.drawText(t, {x:xx, y, size:s, font:f, color:o.color || INK}); };
  function wrap(t, f, s, maxW){
    const out = [];
    for (const para of win(t).split("\n")){
      if (!para.trim()){ out.push(""); continue; }
      let line = "";
      for (const word of para.split(/ +/)){
        let w = word;
        while (f.widthOfTextAtSize(w, s) > maxW){ let k = w.length; while (k > 1 && f.widthOfTextAtSize(w.slice(0,k), s) > maxW) k--; if (line){ out.push(line); line = ""; } out.push(w.slice(0,k)); w = w.slice(k); }
        const cand = line ? line+" "+w : w;
        if (f.widthOfTextAtSize(cand, s) <= maxW) line = cand; else { out.push(line); line = w; }
      }
      out.push(line);
    }
    return out;
  }

  let p = newPage(), y;
  // Absenderzeile + Empfänger (DIN 5008 Form B)
  const top = v => H - mm(v);
  if (S.absender){ const s = 7; let a = win(S.absender); while (F.widthOfTextAtSize(a, s) > mm(85) && a.length > 10) a = a.slice(0,-2); text(p, a, L, top(49), {size:s, color:GRAY}); p.drawLine({start:{x:L, y:top(50.2)}, end:{x:L+Math.min(mm(85), F.widthOfTextAtSize(a, s)), y:top(50.2)}, thickness:.4, color:LINE}); }
  const k = r.kunde || {};
  const addr = [k.firma, k.firma && k.ansprech ? k.ansprech : (!k.firma ? k.ansprech : null), k.strasse, [k.plz, k.ort].filter(Boolean).join(" "), k.land && !/^deutschland$/i.test(k.land) ? k.land.toUpperCase() : null].filter(Boolean);
  if (!addr.length) addr.push("Kunde noch nicht gewählt");
  y = top(57); addr.slice(0,6).forEach((l, i) => { text(p, l, L, y, {size:10, font: i === 0 && k.firma ? FB : F}); y -= mm(4.5); });
  // Infoblock rechts
  const IX = mm(125);
  const info = [["Rechnungsnr.", r.nummer || "Entwurf"], ["Kundennr.", k.nr], ["Rechnungsdatum", dDE(r.datum)], ["Leistung", r.leistung], ["Fällig am", r.faellig ? dDE(r.faellig) : (r.datum ? dDE(addDays(r.datum, r.ziel||0)) : "")]].filter(x => x[1]);
  y = top(50);
  info.forEach(([l, v]) => { text(p, l, IX, y, {size:8, color:GRAY}); const lines = wrap(v, F, 9, R - IX - mm(26)); lines.forEach((ln, j) => text(p, ln, R, y - j*11, {size:9, align:"right", font: l === "Rechnungsnr." ? FB : F})); y -= mm(5) + (lines.length-1)*11; });
  // Titel
  y = top(100);
  text(p, "Rechnung" + (r.nummer ? " " + r.nummer : ""), L, y, {size:17, font:FB, color:ACC}); y -= 18;
  if (r.betreff){ text(p, r.betreff, L, y, {size:10.5, font:FB}); y -= 14; }
  y -= 10;
  const para = (t, o={}) => { const s = o.size || 10, lh = s*1.4; for (const ln of wrap(t, o.font || F, s, R - L)){ if (y - lh < BOT){ p = newPage(); y = H - mm(S.mTop2); } if (ln) text(p, ln, L, y, {size:s, font:o.font, color:o.color}); y -= lh; } };
  if (r.anrede){ para(r.anrede); y -= 4; }
  if (r.einleitung){ para(r.einleitung); }
  y -= 12;

  // Tabelle
  const klein = sum.klein, gesR = R, einR = R - mm(27), ustR = einR - mm(24), menR = klein ? einR - mm(25) : ustR - mm(13);
  const descX = L + mm(10), descW = (menR - mm(21)) - descX;
  const head = () => {
    p.drawLine({start:{x:L, y:y+12}, end:{x:R, y:y+12}, thickness:1.2, color:ACC});
    text(p, "Pos.", L, y, {size:8, font:FB, color:GRAY}); text(p, "Leistung", descX, y, {size:8, font:FB, color:GRAY}); text(p, "Menge", menR, y, {size:8, font:FB, color:GRAY, align:"right"});
    if (!klein) text(p, "USt", ustR, y, {size:8, font:FB, color:GRAY, align:"right"});
    text(p, "Einzelpreis", einR, y, {size:8, font:FB, color:GRAY, align:"right"}); text(p, "Gesamt", gesR, y, {size:8, font:FB, color:GRAY, align:"right"});
    y -= 8; p.drawLine({start:{x:L, y}, end:{x:R, y}, thickness:.5, color:LINE}); y -= 14;
  };
  head();
  const rows = r.pos.filter(x => x.text.trim() || x.preis);
  rows.forEach((x, i) => {
    const tl = wrap(x.text || "–", FB, 9.5, descW), dlines = x.details ? wrap(x.details, F, 8.5, descW) : [];
    const need = tl.length*12.5 + dlines.length*11 + 10;
    if (y - need < BOT){ p = newPage(); y = H - mm(S.mTop2); head(); }
    const y0 = y;
    text(p, String(i+1), L, y0, {size:9.5, color:GRAY});
    tl.forEach((ln, j) => text(p, ln, descX, y0 - j*12.5, {size:9.5, font:FB}));
    let yy = y0 - tl.length*12.5; dlines.forEach(ln => { text(p, ln, descX, yy+1, {size:8.5, color:GRAY}); yy -= 11; });
    text(p, fmtMenge(x.menge)+" "+(x.einheit||""), menR, y0, {size:9.5, align:"right"});
    if (!klein) text(p, (x.satz ?? 19)+" %", ustR, y0, {size:9.5, align:"right", color:GRAY});
    text(p, eur(x.preis), einR, y0, {size:9.5, align:"right"}); text(p, eur(posNetto(x)), gesR, y0, {size:9.5, align:"right", font:FB});
    y = yy - 4; p.drawLine({start:{x:L, y:y+2}, end:{x:R, y:y+2}, thickness:.4, color:LINE}); y -= 12;
  });

  // Summen
  const sumLines = klein ? [] : [["Summe netto", eur(sum.netto)], ...sum.steuer.map(s => ["zzgl. "+s.satz+" % USt auf "+eur(s.netto), eur(s.ust)])];
  const needSum = sumLines.length*14 + 30;
  if (y - needSum < BOT){ p = newPage(); y = H - mm(S.mTop2); }
  y -= 2;
  const SX = R - mm(85);
  sumLines.forEach(([l, v]) => { text(p, l, SX, y, {size:9.5, color:GRAY}); text(p, v, R, y, {size:9.5, align:"right"}); y -= 14; });
  p.drawLine({start:{x:SX, y:y+8}, end:{x:R, y:y+8}, thickness:1, color:ACC}); y -= 6;
  text(p, "Gesamtbetrag", SX, y, {size:11, font:FB}); text(p, eur(sum.brutto), R, y, {size:11, font:FB, align:"right"}); y -= 26;

  // Hinweise, Zahlung, Gruß
  if (klein) { para("Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.", {size:9, color:GRAY}); y -= 6; }
  if (k.ustid && !klein && sum.ust === 0){ para("Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge). USt-IdNr. des Kunden: "+k.ustid, {size:9, color:GRAY}); y -= 6; }
  const faellig = r.faellig || (r.datum ? addDays(r.datum, r.ziel||0) : null);
  if (S.iban){
    para((r.ziel ? "Bitte überweisen Sie den Betrag bis zum "+dDE(faellig) : "Bitte überweisen Sie den Betrag sofort")+" unter Angabe der Rechnungsnummer auf folgendes Konto:", {size:10});
    y -= 2;
    const bank = [["Kontoinhaber", S.inhaber || S.name], ["IBAN", S.iban.replace(/\s+/g,"").replace(/(.{4})/g,"$1 ").trim()], ["BIC", S.bic], ["Bank", S.bank], ["Verwendungszweck", r.nummer || "Rechnungsnummer"]].filter(x => x[1]);
    bank.forEach(([l, v]) => { if (y - 13 < BOT){ p = newPage(); y = H - mm(S.mTop2); } text(p, l, L, y, {size:9, color:GRAY}); text(p, v, L + mm(32), y, {size:9}); y -= 13; });
    y -= 10;
  }
  if (r.schluss){ para(r.schluss); y -= 8; }
  if (S.gruss){ para(S.gruss); }
  if (S.name){ y -= 4; para(S.name, {font:FB}); }
  const tax = [S.steuernummer ? "Steuernummer: "+S.steuernummer : null, S.ustid ? "USt-IdNr.: "+S.ustid : null].filter(Boolean).join("   ·   ");
  if (tax){ y -= 12; para(tax, {size:8.5, color:GRAY}); }
  if (!rstate.bp && S.absender){ pages.forEach(pg => text(pg, S.absender, L, mm(14), {size:7.5, color:GRAY})); }
  if (!r.nummer) pages.forEach(pg => text(pg, "ENTWURF", R, H - mm(14), {size:9, font:FB, color:ACC, align:"right"}));
  if (pages.length > 1) pages.forEach((pg, i) => text(pg, "Seite "+(i+1)+" von "+pages.length, R, BOT - 12, {size:7.5, color:GRAY, align:"right"}));
  return await doc.save();
}

async function exportPdf(r){
  toast("PDF wird erstellt …");
  let bytes; try { bytes = await buildPdf(r); } catch { return toast("PDF konnte nicht erstellt werden. Beim ersten Mal braucht die App Internet."); }
  await saveFile(pdfName(r), new Blob([bytes], {type:"application/pdf"}), "application/pdf");
}
async function exportPng(r, bytes){
  toast("Bild wird erstellt …");
  try {
    const lib = await ensurePdfJs(); const pdf = await lib.getDocument({data: bytes.slice(0)}).promise, scale = 300/72, base = pdfName(r).replace(/\.pdf$/,"");
    const files = [];
    for (let i = 1; i <= pdf.numPages; i++){
      const page = await pdf.getPage(i), vp = page.getViewport({scale}), c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      await page.render({canvasContext:ctx, viewport:vp}).promise;
      const blob = await new Promise(res => c.toBlob(res, "image/png"));
      files.push(new File([blob], base + (pdf.numPages > 1 ? "_Seite-"+i : "") + ".png", {type:"image/png"}));
    }
    if (files.length > 1 && !IN_CLAUDE && navigator.canShare && navigator.canShare({files})){ try { await navigator.share({files}); return; } catch(e){ if (e.name === "AbortError") return; } }
    for (const f of files) await saveFile(f.name, f, "image/png");
  } catch { toast("Bild konnte nicht erstellt werden."); }
}
async function preview(r){
  const P = panel(r.nummer || "Entwurf", {cancelLabel:"Fertig", wide:true});
  const stat = el("div",{class:"scanstate"}, el("span",{class:"spin"}), el("span",{text:"PDF wird erstellt …"}));
  const pagesBox = el("div",{class:"pdfpages"});
  const share = el("button",{class:"pillbtn blue",type:"button",disabled:true}, "PDF exportieren");
  const png = el("button",{class:"pillbtn gray",type:"button",disabled:true}, "Als Bild (PNG, 300 dpi)");
  P.body.append(el("div",{class:"row",style:"display:flex;gap:8px;flex-wrap:wrap;justify-content:center"}, share, png), stat, pagesBox);
  let bytes;
  try { bytes = await buildPdf(r); }
  catch { stat.className = "scanstate err"; stat.textContent = "PDF konnte nicht erstellt werden. Beim ersten Mal braucht die App Internet."; return; }
  share.disabled = false; share.onclick = () => saveFile(pdfName(r), new Blob([bytes], {type:"application/pdf"}), "application/pdf");
  png.disabled = false; png.onclick = () => exportPng(r, bytes);
  try {
    const lib = await ensurePdfJs(); const pdf = await lib.getDocument({data: bytes.slice(0)}).promise;
    stat.remove();
    for (let i = 1; i <= pdf.numPages; i++){
      const page = await pdf.getPage(i), w = Math.min(pagesBox.clientWidth || 600, 760), vp0 = page.getViewport({scale:1}), scale = (w / vp0.width) * Math.min(3, Math.max(2, window.devicePixelRatio || 1));
      const vp = page.getViewport({scale}), c = el("canvas",{class:"pdfpage"}); c.width = vp.width; c.height = vp.height;
      await page.render({canvasContext:c.getContext("2d"), viewport:vp}).promise; pagesBox.append(c);
    }
  } catch { stat.className = "scanstate err"; stat.textContent = "Vorschau nicht verfügbar. Das PDF kannst du trotzdem sichern."; }
}

/* ---------- Vorlage / Einstellungen ---------- */
function editVorlage(){
  const S = {...rstate.settings, counters:{...rstate.settings.counters}};
  let bpNew = undefined; // undefined = unverändert, null = entfernt, ArrayBuffer = neu
  const thumb = el("div",{class:"bpthumb"});
  const f = { absender:inp(S.absender,{placeholder:"Firma · Name · Straße · PLZ Ort"}), name:inp(S.name,{placeholder:"Für die Grußformel"}), steuernummer:inp(S.steuernummer,{placeholder:"z. B. 93/123/45678"}), ustid:inp(S.ustid,{placeholder:"optional, DE…"}),
    inhaber:inp(S.inhaber,{placeholder:"Kontoinhaber"}), iban:inp(S.iban,{placeholder:"DE00 0000 0000 0000 0000 00",autocomplete:"off"}), bic:inp(S.bic,{placeholder:"optional"}), bank:inp(S.bank,{placeholder:"Name der Bank"}),
    prefix:inp(S.prefix), stellen:inp(String(S.stellen),{inputmode:"numeric"}), next:inp(String(nextNr(today())),{inputmode:"numeric"}), ziel:inp(String(S.ziel),{inputmode:"numeric"}),
    einleitung:area(S.einleitung), schluss:area(S.schluss), gruss:inp(S.gruss), akzent:el("input",{type:"color",value:S.akzent||"#ea3323",class:"colorinp"}),
    mL:inp(String(S.mL),{inputmode:"decimal"}), mR:inp(String(S.mR),{inputmode:"decimal"}), mTop2:inp(String(S.mTop2),{inputmode:"decimal"}), mBot:inp(String(S.mBot),{inputmode:"decimal"}) };
  const nrPrev = el("span",{class:"v"}); const drawNr = () => { nrPrev.textContent = f.prefix.value.replace("{JAHR}", today().slice(0,4)) + String(parseInt(f.next.value)||1).padStart(parseInt(f.stellen.value)||1,"0"); };
  [f.prefix, f.stellen, f.next].forEach(x => x.addEventListener("input", drawNr)); drawNr();
  const fileIn = el("input",{type:"file",accept:"application/pdf",hidden:true});
  const drawThumb = async (buf, name) => {
    thumb.textContent = "";
    if (!buf){ thumb.append(el("div",{class:"ph"}, svg('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>'), el("strong",{text:"Noch kein Briefpapier"}), el("span",{text:"PDF mit Logo, Kopf- und Fußzeile. Der Bereich in der Mitte sollte leer sein."}))); }
    let res = null;
    if (buf) {
      thumb.append(el("div",{class:"scanstate"}, el("span",{class:"spin"}), el("span",{text:"Briefpapier wird geladen …"})));
      try { const lib = await ensurePdfJs(); const pdf = await lib.getDocument({data: buf.slice(0)}).promise, page = await pdf.getPage(1), vp = page.getViewport({scale: 420/page.getViewport({scale:1}).width});
        const c = el("canvas",{class:"pdfpage"}); c.width = vp.width; c.height = vp.height; await page.render({canvasContext:c.getContext("2d"), viewport:vp}).promise;
        thumb.textContent = ""; thumb.append(c, el("span",{class:"s",text:(name||"Briefpapier")+" · "+pdf.numPages+(pdf.numPages>1?" Seiten (Seite 2 für Folgeseiten)":" Seite")}));
        res = {pdf, page, canvas:c};
      } catch { thumb.textContent = ""; thumb.append(el("div",{class:"ph"}, el("strong",{text:name||"Briefpapier hinterlegt"}), el("span",{text:"Vorschau nicht verfügbar."}))); }
    }
    thumb.append(el("div",{class:"acts"}, el("button",{class:"pillbtn "+(buf?"gray":"blue"),type:"button",onclick:()=>{ fileIn.value=""; fileIn.click(); }}, buf ? "Anderes PDF wählen" : "Briefpapier hochladen"),
      buf ? el("button",{class:"pillbtn red",type:"button",onclick:()=>{ bpNew = null; S.briefpapier = null; drawThumb(null); }},"Entfernen") : null));
    return res;
  };
  fileIn.addEventListener("change", async () => {
    const file = fileIn.files?.[0]; if (!file) return;
    if (file.type && file.type !== "application/pdf"){ toast("Bitte eine PDF-Datei wählen."); return; }
    const buf = await file.arrayBuffer(); bpNew = buf; S.briefpapier = {name:file.name};
    const res = await drawThumb(buf, file.name);
    if (res){ try { await autoFill(res); } catch {} }
  });
  async function autoFill({page, canvas}){
    // Absender aus der Fußzeile lesen, Akzentfarbe aus dem Logo
    const tc = await page.getTextContent(), vp = page.getViewport({scale:1});
    // Textstücke zu Zeilen und Spalten zusammenfügen
    const footRaw = tc.items.filter(i => i.str.trim() && i.transform[5] < vp.height*0.22).map(i => ({s:i.str, x:i.transform[4], y:Math.round(i.transform[5]), w:i.width||0}));
    const byLine = new Map(); footRaw.forEach(i => { const key = [...byLine.keys()].find(k => Math.abs(k - i.y) < 2) ?? i.y; if (!byLine.has(key)) byLine.set(key, []); byLine.get(key).push(i); });
    const segs = [];
    [...byLine.entries()].sort((a,b) => b[0]-a[0]).forEach(([y, its]) => { its.sort((a,b) => a.x-b.x); let cur = null;
      its.forEach(i => { if (cur && i.x - (cur.x + cur.w) < 14){ cur.s += (i.x - (cur.x + cur.w) > 1.5 && !/\s$/.test(cur.s) ? " " : "") + i.s; cur.w = i.x + i.w - cur.x; } else { cur = {s:i.s, x:i.x, y, w:i.w}; segs.push(cur); } }); });
    segs.forEach(g => g.s = g.s.replace(/\s+/g," ").trim());
    if (segs.length){ const minX = Math.min(...segs.map(i=>i.x)); const col = segs.filter(i => i.x < minX + 20 && i.s).map(i => i.s); const foot = segs;
      if (col.length && !f.absender.value.trim()) f.absender.value = col.join(" · ");
      const inh = foot.map(i=>i.s).join(" ").match(/Inhaber(?:in)?:?\s+([\p{L}\-]+\s+[\p{L}\-]+)/u); if (inh && !f.name.value.trim()) f.name.value = inh[1];
      if (inh && !f.inhaber.value.trim()) f.inhaber.value = inh[1]; }
    const ctx = canvas.getContext("2d"), d = ctx.getImageData(0,0,canvas.width,canvas.height).data, cnt = {};
    for (let i = 0; i < d.length; i += 16){ const r = d[i], g = d[i+1], b = d[i+2], mx = Math.max(r,g,b), mn = Math.min(r,g,b); if (mx - mn > 90 && mx > 80){ const key = (r>>4)+","+(g>>4)+","+(b>>4); cnt[key] = (cnt[key]||0) + 1; } }
    const top = Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0];
    if (top && top[1] > 30){ const [r,g,b] = top[0].split(",").map(v => (parseInt(v)<<4)+8); f.akzent.value = "#"+[r,g,b].map(v=>Math.min(255,v).toString(16).padStart(2,"0")).join(""); }
    toast("Briefpapier erkannt. Bitte Angaben prüfen.");
  }
  drawThumb(rstate.bp, S.briefpapier?.name);

  const P = panel("Rechnungsvorlage", { wide:true, save: async () => {
    for (const key of ["absender","name","steuernummer","ustid","inhaber","iban","bic","bank","prefix","einleitung","schluss","gruss"]) S[key] = f[key].value.trim();
    S.akzent = f.akzent.value; S.stellen = Math.max(1, Math.min(6, parseInt(f.stellen.value)||3)); S.ziel = Math.max(0, parseInt(f.ziel.value)||0);
    for (const key of ["mL","mR","mTop2","mBot"]) S[key] = Math.max(5, Math.min(120, parseFloat(String(f[key].value).replace(",","."))||RDEF[key]));
    if (!S.prefix) S.prefix = RDEF.prefix;
    if (S.iban && !/^[A-Z]{2}\d{2}[A-Z0-9 ]{10,40}$/i.test(S.iban.replace(/\s+/g," "))){ toast("Die IBAN sieht nicht richtig aus."); return false; }
    const nx = parseInt(f.next.value); if (nx > 0){ const key = S.prefix.includes("{JAHR}") ? today().slice(0,4) : "all"; S.counters[key] = nx - 1; }
    if (bpNew !== undefined){ if (bpNew) await store.putFile("briefpapier", new Blob([bpNew], {type:"application/pdf"})); else await store.delFile("briefpapier").catch(()=>{}); rstate.bp = bpNew; }
    rstate.settings = S; await rSaveSettings(); toast("Vorlage gesichert"); renderRechnungen();
  }});
  P.body.append(fileIn,
    sec("Briefpapier", el("div",{class:"photo"}, thumb)),
    el("p",{class:"caption",text:"Die App setzt Anschrift, Rechnungsdaten und Positionen nach DIN 5008 auf dein Briefpapier. Hat das PDF zwei Seiten, wird Seite 2 für Folgeseiten verwendet."}),
    sec("Absender", el("div",{class:"group"}, field("Absenderzeile", f.absender), field("Dein Name", f.name), field("Grußformel", f.gruss))),
    el("p",{class:"caption",text:"Die Absenderzeile steht klein über der Kundenanschrift im Fensterbereich."}),
    sec("Steuer (Pflichtangabe)", el("div",{class:"group"}, field("Steuernummer", f.steuernummer), field("USt-IdNr.", f.ustid))),
    el("p",{class:"caption",text:"Auf jeder Rechnung muss deine Steuernummer oder USt-IdNr. stehen."}),
    sec("Bankverbindung", el("div",{class:"group"}, field("Kontoinhaber", f.inhaber), field("IBAN", f.iban), field("BIC", f.bic), field("Bank", f.bank))),
    sec("Nummernkreis", el("div",{class:"group"}, field("Muster", f.prefix), field("Stellen", f.stellen), field("Nächste Nr.", f.next), el("div",{class:"cell"}, el("span",{class:"lbl",text:"Vorschau"}), nrPrev))),
    el("p",{class:"caption",text:"{JAHR} wird durch das Jahr ersetzt, die Nummer beginnt dann jedes Jahr neu. Rechnungsnummern müssen fortlaufend und einmalig sein."}),
    sec("Standardtexte", el("div",{class:"group"}, field("Zahlungsziel (Tage)", f.ziel), el("label",{class:"cell"}, f.einleitung), el("label",{class:"cell"}, f.schluss))),
    sec("Layout", el("div",{class:"group"}, el("label",{class:"cell"}, el("span",{class:"grow",text:"Akzentfarbe"}), f.akzent), field("Rand links (mm)", f.mL), field("Rand rechts (mm)", f.mR), field("Folgeseiten oben (mm)", f.mTop2), field("Fußbereich frei (mm)", f.mBot))),
    el("p",{class:"caption",text:"„Fußbereich frei“ hält unten Platz für die Fußzeile deines Briefpapiers. Wenn Text die Fußzeile berührt, erhöhe den Wert."}));
}

$$("#rSeg button").forEach(b => b.addEventListener("click", () => { rstate.tab = b.dataset.v; rstate.q = ""; $("#rq").value = ""; renderRechnungen(); }));
$("#rq").addEventListener("input", e => { rstate.q = e.target.value; renderRechnungen(); });
$("#rVorlageBtn").addEventListener("click", editVorlage);


/* ---------- Events ---------- */
$("#year").addEventListener("change", e => { state.year = parseInt(e.target.value); state.f.month = "all"; render(); });
$("#fq").addEventListener("input", e => { state.f.q = e.target.value; renderList(); });
$("#fmonth").addEventListener("change", e => { state.f.month = e.target.value; renderList(); });
$("#fkat").addEventListener("change", e => { state.f.kat = e.target.value; renderList(); });
$$("#ftyp button").forEach(b => b.addEventListener("click", () => { state.f.typ = b.dataset.v; renderList(); }));
$$("[data-act]").forEach(b => b.addEventListener("click", () => pick(b.dataset.act)));
$("#navAdd").addEventListener("click", () => state.view === "rechnungen" ? (rstate.tab === "kunden" ? editKunde(null) : editRechnung(null)) : openSheet(null));
$$("#fTyp button").forEach(b => b.addEventListener("click", () => setTyp(b.dataset.typ)));
$("#form").addEventListener("input", updateCalc); $("#form").addEventListener("change", updateCalc);
$("#form").addEventListener("submit", e => { e.preventDefault(); save(); });
$("#shSave").addEventListener("click", save); $("#shCancel").addEventListener("click", closeSheet);
$("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });
$("#viewer").addEventListener("click", () => { $("#viewer").hidden = true; });
document.addEventListener("keydown", e => { if (e.key === "Escape"){ if (!$("#viewer").hidden) $("#viewer").hidden = true; else if (cur) closeSheet(); } });
window.addEventListener("hashchange", () => setView(location.hash.slice(1)));
let toastT; function toast(t){ const e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 3000); }
function status(text, kind){ const s = $("#status"); s.textContent = ""; if (text) s.append(el("div",{class:"banner "+(kind||""),text,style:"margin-top:8px"})); }

/* ---------- Start ---------- */
setView(location.hash.slice(1) || "start");
(async () => {
  try { const s = await store.getMeta("settings"); if (s) state.settings = {...state.settings, ...s}; } catch {}
  await reload();
  await rLoad();
  if (store.isMemory) status("Dieser Browser erlaubt keine Speicherung. Belege gehen beim Schließen verloren.");
  if (IN_CLAUDE){
    status("Vorschau: Daten bleiben nur in diesem Browser. Für den Alltag die Version auf GitHub Pages nutzen.", "info");
    const [sm, dl] = await Promise.all(["sample","downloads"].map(n => window.claude.use(n).catch(() => null)));
    SAMPLE = sm; DL = dl;
    if (SAMPLE){ try { canAI = !!(await SAMPLE.limits()).images; } catch { canAI = false; } }
  } else {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(()=>{});
  }
})();
})();
