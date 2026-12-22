// Sincroniza o que está no aparelho com o Supabase. O app sempre lê e grava no
// aparelho; aqui os documentos vão e voltam quando há internet e login.
{
const URL_SB = "https://ctnmngbwpngexctifmlo.supabase.co";
const CHAVE = "sb_publishable_orervxVUDgqqBSSkYp9NJA_Xs2rlh7E"; // chave pública (publishable/anon). Nunca a secreta.
const cfg = window.nuvemTeste || { url: URL_SB, chave: CHAVE };
if (cfg.chave) {
const { docs, fotos, tx, poeFoto, avisar, ouve, carregou, cheia } = window.ssLocal;
const $ = s => document.querySelector(s);

/* ---------- comparação e junção, campo a campo ---------- */
const ordena = v => Array.isArray(v) ? v.map(ordena) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordena(v[k])])) : v;
const canon = v => JSON.stringify(ordena(v));
const nz = (k, v) => v == null || v === "" || (Array.isArray(v) && !v.length) || (k === "done" && v === false) ? null : v;
const igual = (k, a, b) => canon(nz(k, a)) === canon(nz(k, b));
const campos = (...ds) => [...new Set(ds.flatMap(d => Object.keys(d || {})))].filter(k => k !== "n");
const mesmo = (a, b) => campos(a, b).every(k => igual(k, a?.[k], b?.[k]));
const NOME = { manutencao: "Manutenção", melhoria: "Melhoria", unidade: "Unidade", true: "Sim", false: "Não" };
// b: última versão em comum; l: deste aparelho; r: da nuvem.
function junta(b, l, r) {
  b ||= {}; l ||= {}; const f = {}, notas = [];
  const lista = (k, id) => {
    const B = new Set((b[k] || []).map(id)), Lk = new Set((l[k] || []).map(id)), R = new Set((r[k] || []).map(id));
    return [...(r[k] || []).filter(x => !(B.has(id(x)) && !Lk.has(id(x)))), ...(l[k] || []).filter(x => !B.has(id(x)) && !R.has(id(x)))];
  };
  for (const k of campos(b, l, r)) {
    if (igual(k, l[k], b[k]) || igual(k, l[k], r[k])) f[k] = r[k] ?? null;
    else if (igual(k, r[k], b[k])) f[k] = l[k] ?? null;
    else if (k === "fotos") f[k] = lista(k, x => x.id);
    else if (k === "mats") { f[k] = lista(k, canon); notas.push("as listas de materiais foram juntadas"); }
    else if (k === "obs") {
      const x = l.obs || "", y = r.obs || "";
      if (x.includes(y)) f.obs = x; else if (y.includes(x)) f.obs = y;
      else { f.obs = y + "\n" + x; notas.push("as observações foram juntadas"); }
    } else if (k === "conflito") f[k] = [r[k], l[k]].filter(Boolean).join(" ");
    else {
      f[k] = r[k] ?? null;
      const t = { cls: "o tipo de demanda", ter: "\"Requer serviço terceiro\"" }[k];
      if (t && nz(k, l[k]) != null && nz(k, r[k]) != null) notas.push(`${t} ficou "${NOME[r[k]]}" (no outro aparelho estava "${NOME[l[k]]}")`);
    }
  }
  if (notas.length) f.conflito = [f.conflito, `Dois aparelhos preencheram esta SS: ${notas.join("; ")}.`].filter(Boolean).join(" ");
  if (l.n || r.n) f.n = l.n || r.n;
  return f;
}
function juntaBase(b, l, r) {
  if (!l || mesmo(l, r) || (b && mesmo(l, b))) return completa(r, l);
  if (b && mesmo(r, b)) return l;
  return completa(r, l);
}
// SS já preenchida aqui que não está na planilha da nuvem continua na lista.
function completa(r, l) {
  const tem = new Set((r.rows || []).map(x => x.n)), mais = (l?.rows || []).filter(x => !tem.has(x.n) && cheia(docs.get("ss/" + x.n)));
  return mais.length ? { ...r, rows: [...r.rows, ...mais] } : r;
}
window.ssJunta = junta;

/* ---------- login ---------- */
const CH = "ssv-sessao";
const le = () => { try { return JSON.parse(localStorage.getItem(CH)); } catch { return null; } };
const poe = s => { try { s ? localStorage.setItem(CH, JSON.stringify(s)) : localStorage.removeItem(CH); } catch {} };
const guarda = j => poe({ a: j.access_token, r: j.refresh_token, ate: Date.now() + (j.expires_in - 60) * 1000, email: j.user?.email || le()?.email });
async function auth(tipo, corpo) {
  const x = await fetch(`${cfg.url}/auth/v1/token?grant_type=${tipo}`, { method: "POST", headers: { apikey: cfg.chave, "content-type": "application/json" }, body: JSON.stringify(corpo) });
  if (!x.ok) throw { http: x.status, auth: true };
  guarda(await x.json());
}
const trava = f => navigator.locks ? navigator.locks.request("ssv-login", f) : f();
async function ficha(forca) {
  const era = le(); if (!era) throw { sair: true };
  if (!forca && Date.now() < era.ate) return era.a;
  await trava(async () => {
    const s = le(); if (!s) throw { sair: true };
    if (s.a !== era.a) return; // outra aba já renovou
    try { await auth("refresh_token", { refresh_token: s.r }); }
    catch (e) { if (e.http === 400 || e.http === 401 || e.http === 403) { poe(null); throw { sair: true }; } throw e; }
  });
  return le().a;
}
async function api(cam, op = {}, denovo = true) {
  const x = await fetch(cfg.url + cam, { ...op, headers: { apikey: cfg.chave, authorization: "Bearer " + await ficha(), ...op.headers } });
  if (x.status === 401 && denovo) { await ficha(true); return api(cam, op, false); }
  return x;
}
const J = { "content-type": "application/json", prefer: "return=representation" };
const certo = async x => { if (!x.ok) throw { http: x.status, txt: (await x.text().catch(() => "")).slice(0, 300) }; return x.json(); };

/* ---------- ida e volta ---------- */
const meta = p => docs.get("sync/" + p);
async function poeDoc(p, d, m) {
  if (d) docs.set(p, d);
  docs.set("sync/" + p, m);
  await tx("docs", "readwrite", s => { if (d) s.put(d, p); return s.put(m, "sync/" + p); });
}
const marca = (k, v) => { v ? docs.set(k, v) : docs.delete(k); return tx("docs", "readwrite", s => v ? s.put(v, k) : s.delete(k)); };
const ocupada = p => p.startsWith("ss/") && window.ssOcupada?.(p.slice(3));
const locais = () => [...docs.keys()].filter(k => k.startsWith("ss/") || k === "base/planilha");
const mudou = p => { const m = meta(p), d = docs.get(p); return m ? !mesmo(d, m.b) : campos(d).some(k => nz(k, d[k]) != null); };
const faltam = () => locais().filter(mudou).length;
const semFoto = new Set();

async function recebe() {
  const novas = [];
  for (let de = 0; ; de += 1000) {
    const l = await certo(await api(`/rest/v1/docs?select=path,rev&order=path&limit=1000&offset=${de}`));
    novas.push(...l.filter(x => meta(x.path)?.rev !== x.rev && !ocupada(x.path)).map(x => x.path));
    if (l.length < 1000) break;
  }
  let algo = false;
  for (let i = 0; i < novas.length; i += 40) {
    const q = encodeURIComponent(`(${novas.slice(i, i + 40).map(p => `"${p}"`).join(",")})`);
    for (const x of await certo(await api(`/rest/v1/docs?select=path,rev,d&path=in.${q}`))) {
      if (ocupada(x.path)) continue;
      const l = docs.get(x.path), b = meta(x.path)?.b, f = (x.path === "base/planilha" ? juntaBase : junta)(b, l, x.d);
      const somem = (l?.fotos || []).filter(a => !(f.fotos || []).some(c => c.id === a.id));
      await poeDoc(x.path, f, { rev: x.rev, b: x.d });
      for (const a of somem) { fotos.delete(a.id); tx("fotos", "readwrite", s => s.delete(a.id)).catch(() => {}); }
      if (!l || !mesmo(l, f)) algo = true;
    }
  }
  if (algo) avisar();
}
async function enviaFotos(d) {
  for (const { id } of d.fotos || []) {
    if (docs.has("env/" + id) || !fotos.has(id)) continue;
    const x = await api(`/storage/v1/object/fotos/${id}.jpg`, { method: "POST", headers: { "content-type": "image/jpeg", "cache-control": "max-age=31536000" }, body: fotos.get(id) });
    if (!x.ok) { const t = await x.text().catch(() => ""); if (x.status !== 409 && !/Duplicate|already exists/i.test(t)) throw { http: x.status, txt: t.slice(0, 300) }; }
    await marca("env/" + id, { ok: 1 });
  }
}
// Devolve true se outro aparelho gravou antes: aí é preciso receber e juntar.
async function envia() {
  let denovo = false;
  for (const p of locais().filter(mudou)) {
    if (ocupada(p)) continue;
    const d = structuredClone(docs.get(p)), m = meta(p);
    await enviaFotos(d);
    const x = m ? await api(`/rest/v1/docs?path=eq.${encodeURIComponent(p)}&rev=eq.${m.rev}&select=rev`, { method: "PATCH", headers: J, body: JSON.stringify({ d }) })
      : await api("/rest/v1/docs?select=rev", { method: "POST", headers: J, body: JSON.stringify({ path: p, d }) });
    if (x.status === 409) { denovo = true; continue; }
    const [r] = await certo(x);
    if (!r) { denovo = true; continue; }
    await poeDoc(p, null, { rev: r.rev, b: d });
  }
  return denovo;
}
async function baixaFotos() {
  const quer = new Set(locais().flatMap(p => (docs.get(p).fotos || []).map(f => f.id)));
  let n = 0;
  for (const id of quer) {
    if (fotos.has(id) || semFoto.has(id)) continue;
    const x = await api(`/storage/v1/object/authenticated/fotos/${encodeURIComponent(id)}.jpg`);
    if (!x.ok) { if (x.status >= 500 || x.status === 429) throw { http: x.status }; semFoto.add(id); continue; }
    await poeFoto(id, await x.blob()); await marca("env/" + id, { ok: 1 });
    if (++n % 3 === 1) dispatchEvent(new Event("ssv-fotos"));
  }
  if (n) dispatchEvent(new Event("ssv-fotos"));
  for (const k of [...docs.keys()].filter(k => k.startsWith("apaga/"))) {
    const id = k.slice(6);
    if (!quer.has(id)) { const x = await api(`/storage/v1/object/fotos/${encodeURIComponent(id)}.jpg`, { method: "DELETE" }); if (x.status >= 500) continue; await marca("env/" + id); }
    await marca(k);
  }
}
let indo = false, outra = false, relogio, erro = "", hora = le() ? loja("ssv-hora") : null;
function loja(k, v) { try { if (v) localStorage.setItem(k, v); return localStorage.getItem(k); } catch { return null; } }
async function sincroniza() {
  if (!le()) return pinta();
  if (indo) { outra = true; return; }
  indo = true; outra = false; pinta();
  try {
    await carregou;
    let i = 0; do { await recebe(); } while (await envia() && ++i < 4);
    await baixaFotos();
    erro = ""; hora = loja("ssv-hora", String(Date.now()));
  } catch (e) {
    erro = e?.sair ? "O login venceu. Entre de novo; nada se perde." : e?.http === 404 || /PGRST205|Bucket not found/.test(e?.txt || "") ? "O banco ainda não foi configurado."
      : e?.http === 413 || /quota|exceeded/i.test(e?.txt || "") ? "O espaço na nuvem acabou. Os dados seguem neste aparelho." : e?.http === 403 ? "Este login não tem permissão para gravar."
      : e?.http ? `A nuvem recusou o envio (erro ${e.http}). Vou tentar de novo.` : "";
  }
  indo = false; pinta();
  if (outra) agenda(1500);
}
const agenda = (t = 2500) => { clearTimeout(relogio); relogio = setTimeout(sincroniza, t); };
window.naNuvem = () => !!le();

/* ---------- painel ---------- */
const pn = document.createElement("section"); pn.id = "nuvem";
pn.innerHTML = `<h2>Dados na nuvem</h2><p id="nvTxt" role="status"></p>
<form id="nvForm"><label for="nvEmail">E-mail</label><input type="email" id="nvEmail" autocomplete="username" autocapitalize="none" required><label for="nvSenha">Senha</label><input type="password" id="nvSenha" autocomplete="current-password" required><p class="av er" id="nvErro" role="alert"></p><div class="row"><button class="bt">Entrar</button></div></form>
<div class="row" id="nvDentro"><button class="bt s" id="nvJa">Sincronizar agora</button><button class="bt s" id="nvSair">Sair</button></div>`;
function pinta() {
  const s = le(), n = faltam(), f = $("#nvForm");
  if (s) { if (pn.nextElementSibling !== $("#local") || !$("#local").previousElementSibling) $("#local").before(pn); } else if (pn.parentNode.firstElementChild !== pn) $("#lista").prepend(pn);
  f.hidden = !!s; $("#nvDentro").hidden = !s; $("#nvJa").disabled = indo;
  const espera = n ? ` ${n} SS aguardando envio.` : "";
  $("#nvTxt").textContent = !s ? (erro || "Entre para ver e salvar os mesmos dados em todos os aparelhos. Sem entrar, tudo fica só neste aparelho.")
    : indo ? "Sincronizando…" : !navigator.onLine ? "Sem internet. Pode continuar: envio quando a conexão voltar." + espera
    : erro ? erro + espera : hora ? `${s.email || ""}: ${n ? "faltam envios." + espera : "tudo sincronizado"} (${new Date(+hora).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})` : "Conectando…";
}
$("#lista").prepend(pn);
$("#nvForm").addEventListener("submit", async e => {
  e.preventDefault(); const b = e.target.querySelector("button"); b.disabled = true; $("#nvErro").textContent = "";
  try { await auth("password", { email: $("#nvEmail").value.trim(), password: $("#nvSenha").value }); $("#nvSenha").value = ""; erro = ""; navigator.storage?.persist?.().catch(() => {}); sincroniza(); }
  catch (x) { $("#nvErro").textContent = x?.http === 400 ? "E-mail ou senha incorretos." : x?.http === 429 ? "Muitas tentativas. Espere um minuto." : x?.http ? `Não consegui entrar (erro ${x.http}).` : "Sem conexão com a nuvem. Verifique a internet."; }
  b.disabled = false; pinta();
});
$("#nvJa").onclick = sincroniza;
$("#nvSair").onclick = () => { const s = le(); poe(null); erro = ""; pinta(); if (s) fetch(cfg.url + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: cfg.chave, authorization: "Bearer " + s.a } }).catch(() => {}); };
carregou.then(() => { ouve.add(() => { pinta(); if (le()) agenda(); }); pinta(); sincroniza(); });
addEventListener("online", () => agenda(500)); addEventListener("offline", pinta);
addEventListener("focusout", () => { if (le()) agenda(); });
document.addEventListener("visibilitychange", () => { if (le()) agenda(document.hidden ? 0 : 300); });
setInterval(() => { if (!document.hidden && navigator.onLine && le()) sincroniza(); }, 30000);
}
}
