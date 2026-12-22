// Versão offline: guarda tudo no próprio aparelho (IndexedDB) e oferece ao
// app.js as mesmas funções de dados, fotos e arquivos da versão online.
{
const abre = new Promise((ok, no) => { const q = indexedDB.open("ssv-local", 1); q.onupgradeneeded = () => { q.result.createObjectStore("docs"); q.result.createObjectStore("fotos"); }; q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
const tx = async (st, modo, f) => { const d = await abre; return new Promise((ok, no) => { const t = d.transaction(st, modo), q = f(t.objectStore(st)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no({ code: (t.error || q.error)?.name === "QuotaExceededError" ? "quota_exceeded" : "unavailable" }); }); };
const docs = new Map(), fotos = new Map(), urls = new Map(), ouve = new Set();
const carregou = (async () => {
  for (const [st, m] of [["docs", docs], ["fotos", fotos]]) { const [k, v] = [await tx(st, "readonly", s => s.getAllKeys()), await tx(st, "readonly", s => s.getAll())]; k.forEach((id, i) => m.set(id, v[i])); }
})();
const snap = p => ({ id: p.split("/").pop(), exists: docs.has(p), data: () => docs.get(p), metadata: { fromCache: false } });
const avisar = () => ouve.forEach(f => f());
const grava = async (p, d) => { docs.set(p, d); await tx("docs", "readwrite", s => s.put(d, p)); avisar(); };
const escuta = f => { ouve.add(f); carregou.then(f); return () => ouve.delete(f); };
const db = {
  doc: p => ({ onSnapshot: f => escuta(() => f(snap(p))), set: d => grava(p, d), update: d => grava(p, { ...docs.get(p), ...d }) }),
  collection: c => ({ limit: () => ({ onSnapshot: f => escuta(() => f({ docs: [...docs.keys()].filter(k => k.startsWith(c + "/")).map(snap), metadata: { fromCache: false } })) }) })
};
const novoId = () => crypto.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2);
const poeFoto = async (id, blob) => { try { await tx("fotos", "readwrite", s => s.put(blob, id)); } catch (e) { throw { code: e.code === "quota_exceeded" ? "quota_or_state" : e.code }; } fotos.set(id, blob); };
const assets = {
  upload: async blob => { const id = novoId(); await poeFoto(id, blob); return { id }; },
  delete: async id => { await tx("fotos", "readwrite", s => s.delete(id)); fotos.delete(id); if (docs.has("env/" + id)) { docs.set("apaga/" + id, { ok: 1 }); await tx("docs", "readwrite", s => s.put({ ok: 1 }, "apaga/" + id)); avisar(); } }
};
window.fotoLocal = id => { if (!fotos.has(id)) return ""; if (!urls.has(id)) urls.set(id, URL.createObjectURL(fotos.get(id))); return urls.get(id); };
const instalado = matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
window.soTeclado = () => !navigator.onLine || (ios && instalado);
async function save({ filename, data }) {
  const file = new File([data], filename, { type: data.type || "application/pdf" });
  if (ios && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return { status: "saved" }; }
    catch (e) { throw { code: e.name === "AbortError" ? "declined" : e.name === "NotAllowedError" ? "toque" : "unavailable" }; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return { status: "saved" };
}
const caps = { db, assets, downloads: { save } };
window.claude = { use: async n => { await carregou; return caps[n] || null; } };

/* ---------- painel: planilha, cópia de segurança, uso offline ---------- */
const $ = s => document.querySelector(s), norm = t => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const pn = document.createElement("section"); pn.id = "local";
pn.innerHTML = `<h2>Dados neste aparelho</h2><p id="lcTxt"></p>
<div class="row"><label class="bt arq" id="lcPlan">Carregar planilha<input type="file" id="arqPlan" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div>
<p class="av" id="lcMsg" role="status"></p><p class="dica" id="lcOff"></p>`;
const cp = document.createElement("section"); cp.id = "copia";
cp.innerHTML = `<div class="row"><button class="bt s" id="lcSalva">Baixar .json</button><label class="bt s arq">Importar .json<input type="file" id="arqCopia"></label></div><p class="dica" id="cpMsg" role="status"></p>`;
const ultima = v => { try { if (v) localStorage.setItem("ssv-copia", v); return +localStorage.getItem("ssv-copia"); } catch { return 0; } };
const quando = t => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dizC = (t, ruim) => { $("#cpMsg").textContent = t; $("#cpMsg").classList.toggle("er", !!ruim); };
const diz = (t, ruim) => { $("#lcMsg").textContent = t; $("#lcMsg").classList.toggle("er", !!ruim); };
function painel() {
  const b = docs.get("base/planilha");
  if (b) { if (pn.previousElementSibling !== $("#zeraTudo")) $("#zeraTudo").after(pn); } else if (pn.nextElementSibling !== $("#areas")) $("#areas").before(pn);
  $("#zeraTudo").hidden = $(".busca").hidden = !b;
  if (!cp.isConnected) $(".busca").before(cp);
  $("#lcSalva").disabled = !b;
  if (!$("#cpMsg").textContent) dizC(ultima() ? `Último download: ${quando(ultima())}` : "Baixe de vez em quando e guarde o arquivo fora deste aparelho.");
  $("#lcPlan").classList.toggle("s", !!b); $("#lcPlan").firstChild.data = b ? "Carregar outra planilha" : "Carregar planilha";
  $("#lcTxt").textContent = ios && !instalado ? "Primeiro instale: toque em Compartilhar e em \"Adicionar à Tela de Início\" e abra pelo ícone novo. O que for preenchido aqui no Safari não passa para o app instalado."
    : b ? `${b.rows.length} solicitações de ${b.arquivo}. ${window.naNuvem?.() ? "" : "As fotos e os textos ficam só neste aparelho."}`
    : "Carregue a planilha com as SS para começar. Ela fica só neste aparelho.";
  if (!b) $("#conta").textContent = "Nenhuma planilha carregada";
}
const COL = { n: ["ss", "n ss", "numero ss"], tag: ["tag"], eq: ["area", "equipamento"], ter: ["necessita terceiro", "requer terceiro", "terceiro"], desc: ["descricao"] };
async function planilha(file) {
  const w = XLSX.read(await file.arrayBuffer(), { type: "array" });
  for (const nome of w.SheetNames) {
    const l = XLSX.utils.sheet_to_json(w.Sheets[nome], { header: 1, raw: true, defval: "" });
    const h = l.slice(0, 20).findIndex(r => r.some(c => COL.n.includes(norm(c))) && r.some(c => norm(c) === "descricao"));
    if (h < 0) continue;
    const cab = l[h].map(norm), i = Object.fromEntries(Object.entries(COL).map(([k, op]) => [k, op.map(o => cab.indexOf(o)).find(x => x >= 0) ?? -1]));
    const pega = (r, k) => i[k] < 0 ? "" : String(r[i[k]] ?? "").trim(), vistos = new Set();
    const rows = l.slice(h + 1).map(r => ({ n: pega(r, "n").replace(/[^\w.-]/g, ""), tag: pega(r, "tag") || "Sem TAG", eq: pega(r, "eq") || "Sem área", ter: /^s/.test(norm(pega(r, "ter"))), desc: pega(r, "desc") })).filter(r => r.n && !vistos.has(r.n) && vistos.add(r.n));
    if (rows.length) return rows;
  }
  throw new Error("Não achei as colunas SS e Descrição nesse arquivo.");
}
// SS já preenchida que não está na planilha nova continua na lista.
async function usa(rows, arquivo) {
  const tem = new Set(rows.map(r => r.n));
  const ficam = (docs.get("base/planilha")?.rows || []).filter(r => !tem.has(r.n) && cheia(docs.get("ss/" + r.n)));
  await grava("base/planilha", { unidade: "454 Florestópolis", arquivo, rows: [...rows, ...ficam] });
  diz(`${rows.length} solicitações carregadas.` + (ficam.length ? ` ${ficam.length} já preenchida(s) que não estão na planilha nova foram mantidas.` : ""));
}
// Planilha que já vem no app: só entra se o aparelho ainda não tiver nenhuma.
carregou.then(() => docs.has("base/planilha") ? null : fetch("planilha.json").then(x => x.ok ? x.json() : null)).then(async e => {
  if (e && !docs.has("base/planilha")) { await usa(e.rows, e.arquivo); diz(""); painel(); }
}).catch(() => {});
cp.addEventListener("change", async e => {
  const f = e.target.files?.[0]; if (!f) return;
  dizC("Importando…");
  try {
    const linhas = (await f.text()).split("\n").filter(Boolean);
    let cab; try { cab = JSON.parse(linhas[0]); } catch {}
    if (cab?.tipo !== "copia-ss") throw { msg: "Esse arquivo não é um .json baixado deste app." };
    const { junta, completa, mesmo } = window.ssJuncao; let k = 0, base;
    // As fotos entram antes das fichas que apontam para elas.
    for (const l of linhas.slice(1)) {
      const x = JSON.parse(l); if (!x.foto) continue;
      await poeFoto(x.foto, new Blob([Uint8Array.from(atob(x.b), c => c.charCodeAt(0))], { type: "image/jpeg" }));
      for (const p of ["env/", "apaga/"]) if (docs.delete(p + x.foto)) await tx("docs", "readwrite", s => s.delete(p + x.foto));
    }
    for (const l of linhas.slice(1)) {
      const x = JSON.parse(l);
      if (x.doc === "base/planilha") base = x.d;
      else if (/^ss\//.test(x.doc || "")) { const era = docs.get(x.doc), novo = junta(null, x.d, era || {}, true); if (cheia(x.d) && !mesmo(era, novo)) { await grava(x.doc, novo); k++; } }
    }
    if (base) { const era = docs.get("base/planilha"), novo = era ? completa(era, base) : base; if (novo !== era) await grava("base/planilha", novo); }
    dispatchEvent(new Event("ssv-fotos"));
    dizC(k ? `Importado: ${k} SS recuperada(s) ou completada(s).` : "Importado: este aparelho já tinha tudo o que está no arquivo.");
  } catch (x) { dizC(x.msg || (x.code === "quota_exceeded" || x.code === "quota_or_state" ? "Falta espaço neste aparelho para importar tudo." : "Não consegui importar tudo. Tente de novo com o mesmo arquivo."), true); }
  e.target.value = "";
});
const cheia = d => d && (d.done || d.cls || d.obs?.trim() || d.mats?.length || d.fotos?.length || d.ter != null);
pn.addEventListener("change", async e => {
  const t = e.target, f = t.files?.[0]; if (!f) return; 
  try {
    if (t.id === "arqPlan") {
      diz("Lendo a planilha…");
      await usa(await planilha(f), f.name);
      navigator.storage?.persist?.().catch(() => {});
    }
  } catch (x) { diz(x.message || "Não consegui abrir esse arquivo.", true); }
  t.value = ""; painel();
});
let copia;
const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1] || ""); r.onerror = no; r.readAsDataURL(b); });
cp.addEventListener("click", async e => {
  if (e.target.id !== "lcSalva") return;
  const d = new Date(), dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  try {
    if (!copia) {
      dizC("Preparando o arquivo com as fotos…");
      const partes = [JSON.stringify({ tipo: "copia-ss", v: 1, em: d.toISOString() }) + "\n"];
      const usadas = new Set([...docs.values()].flatMap(x => (x.fotos || []).map(f => f.id)));
      for (const [id, b] of fotos) if (usadas.has(id)) partes.push(JSON.stringify({ foto: id, b: await b64(b) }) + "\n");
      for (const [k, x] of docs) if (/^(ss|base)\//.test(k)) partes.push(JSON.stringify({ doc: k, d: x }) + "\n");
      copia = new Blob(partes, { type: "application/json" });
    }
    await save({ filename: `Dados-SS-${dia}.json`, data: copia }); copia = null; ultima(String(Date.now()));
    const fora = [...docs.values()].flatMap(x => x.fotos || []).filter(f => !fotos.has(f.id)).length;
    dizC(fora ? `Arquivo gerado, mas ${fora} foto(s) ainda não tinham chegado da nuvem e ficaram fora. Sincronize e baixe de novo.` : "Arquivo gerado. Guarde uma cópia fora deste aparelho, no Drive ou por e-mail.", !!fora);
  } catch (x) { if (x?.code === "toque") dizC("Arquivo pronto. Toque de novo em Baixar .json."); else { copia = null; dizC(x?.code === "declined" ? "Download cancelado." : "Não consegui gerar o arquivo.", true); } }
});
window.ssLocal = { docs, fotos, tx, poeFoto, avisar, ouve, carregou, cheia };
ouve.add(() => { copia = null; });
carregou.then(() => { painel(); ouve.add(painel); setTimeout(painel, 200); }).catch(() => { $("#conta").textContent = "Este navegador não deixou guardar os dados. Saia da navegação privada e abra de novo."; });
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => { $("#lcOff").textContent = "O uso sem internet não ficou pronto. Abra de novo com internet."; });
  // Versão nova baixada: recarrega sozinho, se ninguém estiver no meio de algo.
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!document.body.classList.contains("aberta") && !$("dialog[open]") && !document.activeElement?.matches("input,textarea,select")) location.reload();
  }, { once: true });
  navigator.serviceWorker.ready.then(() => { $("#lcOff").textContent = "Pronto para usar sem internet."; });
}
$("#lista").append(pn);
}
