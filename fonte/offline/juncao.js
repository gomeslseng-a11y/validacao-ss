// Junta duas versões dos dados sem apagar nada em silêncio.
{
/* ---------- comparação e junção, campo a campo ---------- */
const ordena = v => Array.isArray(v) ? v.map(ordena) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordena(v[k])])) : v;
const canon = v => JSON.stringify(ordena(v));
const nz = (k, v) => v == null || v === "" || (Array.isArray(v) && !v.length) || (k === "done" && v === false) ? null : v;
const igual = (k, a, b) => canon(nz(k, a)) === canon(nz(k, b));
const campos = (...ds) => [...new Set(ds.flatMap(d => Object.keys(d || {})))].filter(k => k !== "n");
const mesmo = (a, b) => campos(a, b).every(k => igual(k, a?.[k], b?.[k]));
const NOME = { manutencao: "Manutenção", melhoria: "Melhoria", unidade: "Unidade", true: "Sim", false: "Não" };
// b: última versão em comum; l: deste aparelho (ou do arquivo importado); r: a que vale em caso de choque.
function junta(b, l, r, arquivo) {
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
      if (t && nz(k, l[k]) != null && nz(k, r[k]) != null) notas.push(`${t} ficou "${NOME[r[k]]}" (${arquivo ? "no arquivo" : "no outro aparelho"} estava "${NOME[l[k]]}")`);
    }
  }
  if (notas.length) f.conflito = [f.conflito, `${arquivo ? "O arquivo importado tinha dados diferentes nesta SS" : "Dois aparelhos preencheram esta SS"}: ${notas.join("; ")}.`].filter(Boolean).join(" ");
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
  const { docs, cheia } = window.ssLocal, tem = new Set((r.rows || []).map(x => x.n)), mais = (l?.rows || []).filter(x => !tem.has(x.n) && cheia(docs.get("ss/" + x.n)));
  return mais.length ? { ...r, rows: [...r.rows, ...mais] } : r;
}
window.ssJuncao = { junta, juntaBase, completa, mesmo, campos, nz };
}
