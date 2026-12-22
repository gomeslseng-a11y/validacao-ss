{
const $ = s => document.querySelector(s), esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const I = {
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg>',
  gal: '<svg viewBox="0 0 24 24"><path d="M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  ok: '<svg viewBox="0 0 24 24"><path d="M4 13l5 5L20 6"/></svg>',
  dir: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  esq: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>'
};
const CLS = [["manutencao", "Manutenção"], ["melhoria", "Melhoria"], ["unidade", "Unidade"]];
const loja = { le(k, p) { try { return JSON.parse(localStorage.getItem(k)) ?? p; } catch { return p; } }, poe(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

let base = [], unidade = "454 Florestópolis", salvo = {}, pronto = false, db, assets, atual = null;
let pend = loja.le("ssv-pend", {});          // alterações ainda não gravadas, por SS
let fila = [];                                // fotos ainda não enviadas: {id, ss, blob, ts}
const urls = {}, abertas = new Set();
const foto = id => urls[id] || window.fotoLocal?.(id) || "/_blob/" + id;
const ver = n => ({ ...salvo[n], ...pend[n] });
const ssDe = n => base.find(b => b.n === n);
const terDe = n => ver(n).ter ?? ssDe(n).ter;
const fotosDe = n => ver(n).fotos || [];
const mexida = n => { const v = ver(n); return !!(v.done || v.cls || v.obs?.trim() || v.mats?.length || v.fotos?.length || v.ter != null || fila.some(f => f.ss === n)); };

/* ---------- gravação ---------- */
let relogio, gravando = false;
function muda(n, campos) {
  pend[n] = { ...pend[n], ...campos }; loja.poe("ssv-pend", pend);
  estado(); clearTimeout(relogio); relogio = setTimeout(grava, 700);
}
async function grava() {
  if (gravando || !db || !pronto) return;
  gravando = true;
  try {
    for (const n of Object.keys(pend)) {
      const p = pend[n], doc = db.doc("ss/" + n);
      if (salvo[n]) await doc.update(p); else await doc.set({ ...p, n });
      salvo[n] = { ...salvo[n], ...p };
      const resto = Object.fromEntries(Object.entries(pend[n]).filter(([k, v]) => v !== p[k]));
      if (Object.keys(resto).length) pend[n] = resto; else delete pend[n];
      loja.poe("ssv-pend", pend);
    }
    erro = "";
  } catch (e) { erro = e?.code === "quota_exceeded" ? "O espaço do aplicativo acabou" : "Sem conexão. Está guardado neste aparelho"; }
  gravando = false; estado();
  if (Object.keys(pend).length) { clearTimeout(relogio); relogio = setTimeout(grava, erro ? 15000 : 300); }
}
let erro = "";
function estado() {
  const e = $("#est"); if (!e) return;
  const falta = fila.filter(f => f.ss === atual).length;
  e.textContent = erro || (pend[atual] ? "Salvando…" : falta ? `Enviando ${falta} foto${falta > 1 ? "s" : ""}…` : salvo[atual] ? "Salvo" : "");
}

/* ---------- fotos: ficam no aparelho até o envio terminar ---------- */
const idb = new Promise(r => { try { const q = indexedDB.open("ssv", 1); q.onupgradeneeded = () => q.result.createObjectStore("fotos", { keyPath: "id" }); q.onsuccess = () => r(q.result); q.onerror = () => r(null); } catch { r(null); } });
const tx = async (modo, f) => { const d = await idb; if (!d) return null; return new Promise(r => { try { const q = f(d.transaction("fotos", modo).objectStore("fotos")); q.onsuccess = () => r(q.result); q.onerror = () => r(null); } catch { r(null); } }); };
async function reduz(file) {
  const u = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = u; await im.decode();
    const r = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("foto")), "image/jpeg", .82));
  } finally { URL.revokeObjectURL(u); }
}
async function novasFotos(n, files) {
  let ruins = 0;
  for (const file of files) {
    try {
      const f = { id: crypto.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2), ss: n, blob: await reduz(file), ts: Date.now() };
      await tx("readwrite", s => s.put(f)); fila.push(f);
      if (atual === n) pintaFotos();
    } catch { ruins++; }
  }
  if (ruins) avisa(`${ruins} foto${ruins > 1 ? "s" : ""} não abriu. Tente outro arquivo`);
  pintaLista(); envia();
}
let enviando = false;
async function envia() {
  if (enviando || !assets || !pronto || !fila.length) return;
  enviando = true;
  let falhou = false;
  while (fila.length) {
    const f = fila[0];
    try {
      const a = await assets.upload(f.blob, { type: "image/jpeg" });
      urls[a.id] = URL.createObjectURL(f.blob);
      const i = fila.indexOf(f);
      if (i < 0) { assets.delete(a.id).catch(() => {}); continue; }
      fila.splice(i, 1);
      muda(f.ss, { fotos: [...fotosDe(f.ss), { id: a.id, ts: f.ts }] });
      await tx("readwrite", s => s.delete(f.id));
      if (atual === f.ss) pintaFotos();
    } catch (e) {
      if (e?.code === "quota_or_state") avisa("O espaço para fotos acabou. As fotos seguem neste aparelho");
      falhou = true; break;
    }
  }
  enviando = false; estado();
  if (falhou) setTimeout(envia, 15000);
}
function pintaFotos() {
  const el = $("#fotos"); if (!el) return;
  const locais = fila.filter(f => f.ss === atual);
  el.innerHTML = fotosDe(atual).map((f, i) => `<figure><img src="${esc(foto(f.id))}" alt="Foto ${i + 1}" loading="lazy"><button data-fx="${esc(f.id)}" aria-label="Remover foto ${i + 1}">${I.x}</button></figure>`).join("")
    + locais.map(f => `<figure><img src="${urls[f.id] ||= URL.createObjectURL(f.blob)}" alt="Foto aguardando envio"><button data-fl="${esc(f.id)}" aria-label="Remover foto">${I.x}</button><figcaption>${assets === null ? "Só neste aparelho" : "Enviando…"}</figcaption></figure>`).join("");
  estado();
}

/* ---------- voz ---------- */
let ditado = null, semVoz = false, parar = null;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function teclado(campo, dica) {
  campo.focus();
  dica.textContent = matchMedia("(pointer:coarse)").matches ? "Toque no microfone do teclado e fale. O texto entra aqui." : "A voz não está disponível neste navegador. Digite aqui.";
}
function voz(bt, campo, dica, aoFim) {
  if (parar) { const era = parar.bt === bt; parar(); if (era) return; }
  if (!ditado && (!SR || semVoz || window.soTeclado?.())) return teclado(campo, dica);
  const inicio = campo.value.trim() ? campo.value.trimEnd() + " " : "", rot = bt.querySelector("span"), antes = rot.textContent;
  let certo = "", acabou = false, limpa = [];
  const mostra = parc => { campo.value = inicio + (certo + parc).trimStart(); campo.dispatchEvent(new Event("input", { bubbles: true })); };
  const fim = recusou => {
    if (acabou) return; acabou = true; limpa.forEach(f => f()); parar = null;
    bt.classList.remove("on"); rot.textContent = antes; dica.textContent = "";
    if (recusou) teclado(campo, dica); else if (certo.trim()) aoFim?.();
  };
  bt.classList.add("on"); rot.textContent = "Parar"; dica.textContent = "Ouvindo. Pode falar.";
  if (ditado) {
    limpa = [ditado.onPartial(e => mostra(e.text ? " " + e.text.trimStart() : "")), ditado.onFinal(e => { certo += e.text; mostra(""); }), ditado.onState(e => { if (e.state === "idle") fim(false); })];
    parar = () => ditado.stop().catch(() => {}).then(() => fim(false));
    ditado.start({ language: "pt-BR" }).catch(e => { if (["not_granted", "unavailable"].includes(e?.code)) ditado = null; fim(e?.code !== "stopped" && e?.code !== "dismissed"); });
  } else {
    const r = new SR(); r.lang = "pt-BR"; r.interimResults = true; r.continuous = !/Android/i.test(navigator.userAgent);
    let recusa = false;
    r.onresult = e => { certo = ""; let parc = ""; for (const x of e.results) x.isFinal ? certo += " " + x[0].transcript.trim() : parc += " " + x[0].transcript.trim(); mostra(parc); };
    r.onerror = e => { if (["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"].includes(e.error)) { semVoz = true; recusa = true; } };
    r.onend = () => fim(recusa);
    parar = () => r.stop();
    try { r.start(); } catch { semVoz = true; fim(true); }
  }
  if (parar) parar.bt = bt;
}

/* ---------- lista ---------- */
const filtro = () => $("[name=fil]:checked").value, norm = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const areasDe = () => [...new Set(base.map(b => b.eq))].sort((a, b) => a.localeCompare(b, "pt-BR"));
function pintaLista() {
  if (!base.length) return;
  const f = filtro(), q = norm($("#q").value.trim()), feitas = base.filter(b => ver(b.n).done).length;
  $("#conta").textContent = `${feitas} de ${base.length} validadas`;
  const areas = areasDe();
  $("#prog").innerHTML = areas.map((a, k) => base.filter(b => b.eq === a).map((b, i) => `<i class="${ver(b.n).done ? "f" : mexida(b.n) ? "a" : ""}${k && !i ? " n" : ""}"></i>`).join("")).join("");
  const html = areas.map(a => {
    const todas = base.filter(b => b.eq === a);
    const vis = todas.filter(b => (f === "t" || (f === "v") === !!ver(b.n).done) && (!q || norm([b.n, b.tag, b.eq, b.desc].join(" ")).includes(q)));
    if (!vis.length) return "";
    return `<details data-a="${esc(a)}" ${q || abertas.has(a) ? "open" : ""}><summary>${I.dir}${esc(a)}<span>${todas.filter(b => ver(b.n).done).length} de ${todas.length}</span></summary>${vis.map(b => {
      const d = ver(b.n).done;
      return `<button class="li" data-n="${esc(b.n)}" aria-current="${b.n === atual}"><b>${esc(b.tag)} · SS ${esc(b.n)}</b><span class="st ${d ? "f" : ""}">${ver(b.n).conflito ? "Conferir" : d ? I.ok + "Validada" : mexida(b.n) ? "Em andamento" : "Pendente"}</span><p>${esc(b.desc)}</p></button>`;
    }).join("")}</details>`;
  }).join("");
  $("#areas").innerHTML = html || `<p class="vazio">Nenhuma solicitação encontrada com esse filtro.</p>`;
}
$("#areas").addEventListener("click", e => {
  const s = e.target.closest("summary"), b = e.target.closest("[data-n]");
  if (s) { const d = s.parentNode; d.open ? abertas.delete(d.dataset.a) : abertas.add(d.dataset.a); }
  if (b) location.hash = "ss-" + b.dataset.n;
});
$("#q").addEventListener("input", pintaLista);
document.querySelectorAll("[name=fil]").forEach(r => r.addEventListener("change", pintaLista));
addEventListener("claude:export", e => e.detail.setRows("#areas", base.map(b => { const v = ver(b.n); return { SS: b.n, TAG: b.tag, Equipamento: b.eq, "Descrição": b.desc, "Observações": v.obs || "", Materiais: (v.mats || []).map(m => `${m.q} ${m.d}`.trim()).join("; "), "Classificação": CLS.find(c => c[0] === v.cls)?.[1] || "", "Requer terceiro": terDe(b.n) ? "Sim" : "Não", Validada: v.done ? "Sim" : "Não" }; })));

/* ---------- ficha da SS ---------- */
const ordem = () => areasDe().flatMap(a => base.filter(b => b.eq === a));
let rolagem = 0;
function rota() {
  const n = location.hash.match(/^#ss-(.+)$/)?.[1], b = base.length && n && ssDe(n);
  if (parar) parar();
  if (b && !atual) rolagem = scrollY;
  atual = b ? n : null;
  document.body.classList.toggle("aberta", !!b); $("#det").hidden = !b;
  if (b) { abertas.add(b.eq); pintaFicha(); }
  pintaLista();
  if (matchMedia("(max-width:899px)").matches) scrollTo(0, b ? 0 : rolagem); else if (b) $("#det").scrollIntoView({ block: "nearest" });
}
addEventListener("hashchange", rota);
const editando = () => $("#det").contains(document.activeElement) && document.activeElement.matches("textarea,input[type=text]");
window.ssOcupada = n => !!pend[n] || (atual === n && (editando() || !!parar));
addEventListener("ssv-fotos", () => { if (atual) pintaFotos(); });
let vista = "";
const marca = n => JSON.stringify(ver(n));
function pintaFicha() {
  const b = ssDe(atual), v = ver(atual), ter = terDe(atual), o = ordem(), i = o.indexOf(b);
  vista = marca(atual);
  $("#det").innerHTML = `
  <div class="nav"><button class="bt s" id="voltar">${I.esq}Lista</button><button class="ic" id="ant" aria-label="SS anterior" ${i ? "" : "disabled"}>${I.esq}</button><button class="ic" id="prox" aria-label="Próxima SS" ${o[i + 1] ? "" : "disabled"}>${I.dir}</button><span id="est" role="status"></span></div>
  <h2>SS ${esc(b.n)}</h2><p class="sub">${esc(b.tag === b.eq ? b.tag : b.tag + " · " + b.eq)} · ${esc(unidade)}</p>
  <p class="desc">${esc(b.desc)}</p>
  ${v.conflito ? `<div class="conf"><p>${esc(v.conflito)} Confira os campos abaixo.</p><button class="bt" id="viConf">Já conferi</button></div>` : ""}
  <section class="c"><h3>Fotos</h3><div class="fotos" id="fotos"></div>
    <div class="row"><label class="bt s arq">${I.cam}Tirar foto<input type="file" id="cam" accept="image/*" capture="environment"></label><label class="bt s arq">${I.gal}Galeria<input type="file" id="gal" accept="image/*" multiple></label></div></section>
  <section class="c"><h3><label for="obs">Observações</label></h3><textarea id="obs" placeholder="Fale ou digite o que foi visto no local">${esc(v.obs)}</textarea>
    <div class="row"><button class="bt s mic" id="micObs">${I.mic}<span>Falar observação</span></button></div><p class="dica" id="dObs" role="status"></p></section>
  <section class="c"><h3><label for="mat">Materiais</label></h3><ol id="mats"></ol>
    <textarea id="mat" placeholder="Ex.: 3 curvas 320, 4 barras de cano 320"></textarea>
    <div class="row"><button class="bt s mic" id="micMat">${I.mic}<span>Falar materiais</span></button><button class="bt" id="addMat" disabled>Adicionar à lista</button></div><p class="dica" id="dMat" role="status"></p></section>
  <section class="c" id="secCls"><h3 id="tCls">Tipo de demanda</h3><div class="seg" role="radiogroup" aria-labelledby="tCls">${CLS.map(([k, t]) => `<label><input type="radio" name="cls" id="cls-${k}" value="${k}" ${v.cls === k ? "checked" : ""}>${t}</label>`).join("")}</div><p class="av er" id="eCls" role="alert"></p></section>
  <section class="c"><h3 id="tTer">Requer serviço terceiro?</h3><div class="seg" role="radiogroup" aria-labelledby="tTer"><label><input type="radio" name="ter" id="ter-s" value="s" ${ter ? "checked" : ""}>Sim</label><label><input type="radio" name="ter" id="ter-n" value="n" ${ter ? "" : "checked"}>Não</label></div><p class="dica" id="dTer"></p></section>
  <button class="bt" id="ok"></button>
  <div class="row"><button class="bt s" id="pdf1">PDF desta SS</button><button class="bt per" id="zera1">Resetar esta SS</button></div>`;
  $("#mat").value = loja.le("ssv-mat-" + atual, "");
  pintaFotos(); pintaMats(); pintaFim(); contaMat(); estado();
}
function pintaFim() {
  const v = ver(atual), t = terDe(atual), p = ssDe(atual).ter;
  $("#dTer").textContent = (t ? "Precisa de terceiro para fazer a manutenção." : "A unidade consegue fazer internamente.") + ` Na planilha está "${p ? "Sim" : "Não"}".`;
  $("#ok").innerHTML = v.done ? "Reabrir validação" : I.ok + "Concluir validação";
  $("#ok").classList.toggle("s", !!v.done);
}
function pintaMats() {
  $("#mats").innerHTML = (ver(atual).mats || []).map((m, i) => `<li><span>${i + 1}</span><input type="text" id="mq${i}" data-i="${i}" data-k="q" value="${esc(m.q)}" inputmode="decimal" aria-label="Quantidade do item ${i + 1}" placeholder="Qtd."><input type="text" id="md${i}" data-i="${i}" data-k="d" value="${esc(m.d)}" aria-label="Material do item ${i + 1}"><button class="ic" data-mx="${i}" aria-label="Remover item ${i + 1}">${I.x}</button></li>`).join("");
}
function contaMat() {
  const t = $("#mat").value, k = separarMateriais(t).length, b = $("#addMat");
  loja.poe("ssv-mat-" + atual, t);
  b.disabled = !k; b.textContent = k ? `Adicionar ${k} ite${k > 1 ? "ns" : "m"}` : "Adicionar à lista";
}
function somaMats() {
  const novos = separarMateriais($("#mat").value); if (!novos.length) return;
  const n = atual, antes = ver(n).mats || [];
  muda(n, { mats: [...antes, ...novos] }); $("#mat").value = ""; contaMat(); pintaMats(); pintaLista();
}
const det = $("#det");
det.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "obs") muda(atual, { obs: t.value });
  if (t.id === "mat") contaMat();
  if (t.dataset.k) muda(atual, { mats: ver(atual).mats.map((m, i) => i == t.dataset.i ? { ...m, [t.dataset.k]: t.value } : m) });
  vista = marca(atual);
});
det.addEventListener("change", e => {
  const t = e.target;
  if (t.type === "file") { novasFotos(atual, [...t.files]); t.value = ""; return; }
  if (t.name === "cls") { muda(atual, { cls: t.value }); $("#eCls").textContent = ""; }
  if (t.name === "ter") { muda(atual, { ter: t.value === "s" }); pintaFim(); }
  vista = marca(atual); pintaLista();
});
det.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const n = atual, o = ordem(), i = o.indexOf(ssDe(n));
  if (b.id === "voltar") location.hash = "";
  if (b.id === "ant") location.hash = "ss-" + o[i - 1].n;
  if (b.id === "prox") location.hash = "ss-" + o[i + 1].n;
  if (b.id === "micObs") voz(b, $("#obs"), $("#dObs"));
  if (b.id === "micMat") voz(b, $("#mat"), $("#dMat"), () => { if (atual === n) somaMats(); });
  if (b.id === "addMat") somaMats();
  if (b.dataset.mx) { const era = ver(n).mats; muda(n, { mats: era.filter((_, k) => k != b.dataset.mx) }); pintaMats(); avisa("Item removido", () => { muda(n, { mats: era }); if (atual === n) pintaMats(); }); }
  if (b.dataset.fx) {
    const id = b.dataset.fx, foto = fotosDe(n).find(f => f.id === id), pos = fotosDe(n).indexOf(foto);
    muda(n, { fotos: fotosDe(n).filter(f => f.id !== id) }); pintaFotos();
    avisa("Foto removida", () => { const l = [...fotosDe(n)]; l.splice(pos, 0, foto); muda(n, { fotos: l }); if (atual === n) pintaFotos(); pintaLista(); }, () => assets?.delete(id).catch(() => {}));
  }
  if (b.dataset.fl) { const f = fila.find(x => x.id === b.dataset.fl); fila = fila.filter(x => x !== f); tx("readwrite", s => s.delete(b.dataset.fl)); pintaFotos(); avisa("Foto removida", () => { if (!f) return; fila.push(f); tx("readwrite", s => s.put(f)); if (atual === n) pintaFotos(); envia(); }); }
  if (b.id === "ok") {
    const v = ver(n);
    if (!v.done && !v.cls) { $("#eCls").textContent = "Escolha Manutenção, Melhoria ou Unidade para concluir."; $("#secCls").scrollIntoView({ block: "center" }); return; }
    if (!v.done && $("#mat").value.trim()) somaMats();
    muda(n, { done: !v.done, doneAt: v.done ? null : Date.now() }); pintaFim();
    if (!v.done) avisa("SS " + n + " validada");
  }
  if (b.id === "viConf") { muda(n, { conflito: null }); pintaFicha(); }
  if (b.id === "zera1") { pedeZerar([n]); return; }
  if (b.id === "pdf1") { b.disabled = true; pdfDe([ssDe(n)], "SS " + n, `SS-${n}.pdf`, t => { b.textContent = t; }).finally(() => { b.disabled = false; }); }
  if (b.id !== "voltar") { vista = marca(n); pintaLista(); }
});

/* ---------- reset: apaga o preenchido, a planilha fica ---------- */
function zera(ns) {
  if (parar) parar();
  const fotos = ns.flatMap(n => fotosDe(n).map(f => f.id));
  for (const f of fila.filter(f => ns.includes(f.ss))) tx("readwrite", s => s.delete(f.id));
  fila = fila.filter(f => !ns.includes(f.ss));
  for (const n of ns) {
    try { localStorage.removeItem("ssv-mat-" + n); } catch {}
    if (salvo[n] || pend[n]) muda(n, { obs: "", mats: [], fotos: [], cls: null, ter: null, done: false, doneAt: null, ...(ver(n).conflito ? { conflito: null } : {}) });
  }
  ultimo = null;
  avisa(ns.length > 1 ? "Todas as SS foram resetadas" : `SS ${ns[0]} resetada`);
  if (atual) { pintaFicha(); scrollTo(0, 0); }
  pintaLista();
  fotos.forEach(id => assets?.delete(id).catch(() => {}));
}
function pedeZerar(ns) {
  if (!pronto) return avisa("Aguarde os dados carregarem para resetar");
  const geral = ns.length > 1, k = ns.filter(mexida).length;
  $("#confT").textContent = geral ? "Resetar todas as SS?" : `Resetar a SS ${ns[0]}?`;
  $("#confP").textContent = `${geral ? `Isso apaga fotos, observações, materiais e classificação de todas (${k} com algo preenchido).` : "Isso apaga as fotos, as observações, os materiais e a classificação desta SS."} Os dados da planilha continuam.${window.naNuvem?.() ? " Vale para todos os aparelhos conectados." : ""} Não dá para desfazer.`;
  $("#confS").onclick = () => { $("#conf").close(); zera(ns); };
  $("#conf").showModal();
}
$("#confN").onclick = () => $("#conf").close();
$("#zeraTudo").onclick = () => pedeZerar(base.map(b => b.n));

/* ---------- aviso com desfazer ---------- */
let avT, avFim;
function avisa(txt, desfaz, fim) {
  clearTimeout(avT); avFim?.(); avFim = fim;
  const a = $("#aviso"), b = a.querySelector("button");
  a.querySelector("span").textContent = txt; a.hidden = false; b.hidden = !desfaz;
  b.onclick = () => { avFim = null; clearTimeout(avT); a.hidden = true; desfaz(); };
  avT = setTimeout(() => { a.hidden = true; avFim?.(); avFim = null; }, 6000);
}

/* ---------- relatório ---------- */
let ultimo = null;
async function pdfDe(lista, titulo, nome, diz) {
  const chave = nome + JSON.stringify(lista.map(b => [b.n, ver(b.n), fila.filter(f => f.ss === b.n).length]));
  try {
    if (ultimo?.chave !== chave) {
      diz("Gerando…");
      const itens = lista.map(b => { const v = ver(b.n); return { ...b, ...v, ter: terDe(b.n), fotos: [...fotosDe(b.n).map(f => foto(f.id)), ...fila.filter(f => f.ss === b.n).map(f => f.blob)] }; });
      ultimo = { chave, ...await gerarRelatorio({ unidade, titulo, itens, aoAvancar: (i, t) => diz(`Gerando ${i} de ${t}…`) }) };
    }
    const dl = await claude.use("downloads");
    if (!dl) { diz("Abra o aplicativo logado no Claude para baixar"); return; }
    await dl.save({ filename: nome, data: ultimo.blob });
    diz(ultimo.falhas ? `PDF pronto, mas ${ultimo.falhas} foto(s) não carregaram` : "PDF pronto. Baixar de novo");
    if (ultimo.falhas) ultimo = null;
  } catch (e) {
    diz(e?.code === "toque" ? "PDF pronto. Toque para abrir" : e?.code === "declined" ? "Baixar PDF" : e?.code === "host_unavailable" ? "Abra no navegador para baixar" : "Não deu certo. Tentar de novo");
  }
}
const relLista = () => { const a = $("#relArea").value, q = $("#relQual").value; return ordem().filter(b => (!a || b.eq === a) && (q === "t" || (q === "v" ? ver(b.n).done : mexida(b.n)))); };
const relConta = () => { const k = relLista().length; $("#relN").textContent = k ? `${k} ${k > 1 ? "solicitações" : "solicitação"} no relatório` : "Nenhuma solicitação nessa escolha"; $("#relOk").disabled = !k; $("#relOk").textContent = "Gerar PDF"; };
$("#abreRel").onclick = () => {
  if (!base.length) return;
  const a = $("#relArea").value;
  $("#relArea").innerHTML = `<option value="">Todas as áreas</option>` + areasDe().map(x => `<option>${esc(x)}</option>`).join(""); $("#relArea").value = a;
  if (!base.some(b => ver(b.n).done)) $("#relQual").value = "p";
  relConta(); $("#rel").showModal();
};
$("#relArea").onchange = $("#relQual").onchange = relConta;
$("#relX").onclick = () => $("#rel").close();
$("#relOk").onclick = async () => {
  const b = $("#relOk"), a = $("#relArea").value, d = new Date();
  b.disabled = true;
  const nome = ["Relatorio-SS", unidade, a, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`].filter(Boolean).join("-");
  await pdfDe(relLista(), a || "Todas as áreas", nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "-") + ".pdf", t => { b.textContent = t; });
  b.disabled = false;
};

/* ---------- início ---------- */
(async () => {
  fila = await tx("readonly", s => s.getAll()) || [];
  const uso = n => window.claude?.use ? claude.use(n).catch(() => null) : null;
  const lento = setTimeout(() => { if (!base.length) $("#conta").textContent = "Ainda sem conexão com os dados. Verifique a internet."; }, 10000);
  uso("dictation")?.then(d => ditado = d);
  uso("permissions")?.then(async p => { if (p && await p.state("speech") === "unavailable") semVoz = true; }).catch(() => {});
  Promise.resolve(uso("assets")).then(a => { assets = a || null; pintaFotos(); envia(); });
  db = await uso("db");
  if (!db) { clearTimeout(lento); $("#conta").textContent = "Entre na sua conta Claude para ver as solicitações."; return; }
  const caiu = () => { erro = "Conexão perdida. Recarregue o aplicativo"; estado(); if (!base.length) $("#conta").textContent = erro; };
  db.doc("base/planilha").onSnapshot(s => {
    if (!s.exists) { if (!s.metadata.fromCache) $("#conta").textContent = "Nenhuma planilha carregada ainda."; return; }
    clearTimeout(lento);
    const primeira = !base.length, d = s.data(); base = d.rows; unidade = d.unidade; $("#unidade").textContent = unidade;
    if (primeira) { if (!abertas.size) abertas.add(areasDe()[0]); rota(); } else pintaLista();
  }, caiu);
  db.collection("ss").limit(1000).onSnapshot(s => {
    salvo = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
    if (!s.metadata.fromCache && !pronto) { pronto = true; grava(); envia(); }
    pintaLista();
    if (atual && marca(atual) !== vista && !editando() && !parar) pintaFicha(); else estado();
  }, caiu);
})();
addEventListener("online", () => { grava(); envia(); });
addEventListener("visibilitychange", () => { grava(); if (!document.hidden) envia(); });
}
