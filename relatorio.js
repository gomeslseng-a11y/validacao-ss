// Monta o PDF. itens: [{n, tag, eq, desc, obs, mats, cls, ter, done, fotos:[Blob|url]}]
window.gerarRelatorio = async ({ unidade, titulo, itens, aoAvancar }) => {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const VERDE = [20, 115, 75], M = 15, L = 180, FIM = 280, CLS = { manutencao: "Manutenção", melhoria: "Melhoria", unidade: "Unidade" };
  let y = 0, falhas = 0;
  // As fontes padrão do PDF só cobrem os caracteres latinos.
  const s = t => String(t ?? "").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\n\x20-\x7e\xa0-\xff]/g, "");
  const f = (tam, neg, cor = 20) => { pdf.setFont("helvetica", neg ? "bold" : "normal"); pdf.setFontSize(tam); pdf.setTextColor(cor); };
  const cabe = h => { if (y + h > FIM) { pdf.addPage(); y = 18; } };
  const texto = (t, x, larg, lh) => { for (const l of pdf.splitTextToSize(s(t), larg)) { cabe(lh); pdf.text(l, x, y + lh * .75); y += lh; } };
  const rotulo = (t, junto = 6) => { cabe(7 + junto); y += 2; f(9, true, 95); pdf.text(s(t), M, y + 3.5); y += 5.5; f(10.5); };

  const logo = await imagem("logo.png").catch(() => null);
  if (logo) pdf.addImage(logo.dado, "PNG", M, 8, 56, 56 * logo.h / logo.w);
  f(11, true); pdf.text(s(unidade), M + L, 15, { align: "right" });
  pdf.setFillColor(...VERDE); pdf.rect(0, 24, 210, 24, "F");
  f(20, true, 255); pdf.text("Validação das solicitações", M, 35);
  f(10.5, false, 255); pdf.text(s(`${titulo}. Emitido em ${new Date().toLocaleDateString("pt-BR")}`), M, 42.5);
  y = 56;
  const c = k => itens.filter(k).length;
  const quadro = [["Solicitações", itens.length], ["Validadas", c(i => i.done)], ["Manutenção", c(i => i.cls === "manutencao")], ["Melhoria", c(i => i.cls === "melhoria")], ["Unidade", c(i => i.cls === "unidade")], ["Requer terceiro", c(i => i.ter)]];
  quadro.forEach(([t, n], i) => { const x = M + i * 30; f(18, true); pdf.setTextColor(...VERDE); pdf.text(String(n), x, y + 6); f(9, false, 80); pdf.text(t, x, y + 11.5); });
  y += 20;

  let area = null;
  for (const [k, it] of itens.entries()) {
    aoAvancar?.(k + 1, itens.length);
    if (it.eq !== area) { area = it.eq; cabe(50); f(15, true); pdf.setTextColor(...VERDE); pdf.text(s(area), M, y + 6); y += 10; }
    cabe(38);
    pdf.setFillColor(228, 240, 234); pdf.rect(M, y, L, 9, "F");
    f(11.5, true); pdf.text(s(`SS ${it.n}   ${it.tag}`), M + 3, y + 6.1);
    f(9.5, false, 60); pdf.text(it.done ? "Validada" : "Pendente", M + L - 3, y + 6, { align: "right" });
    y += 12;
    f(10.5, true); pdf.text(s(`Classificação: ${CLS[it.cls] || "não informada"}`), M, y + 3.5);
    pdf.text(`Requer serviço terceiro: ${it.ter ? "Sim" : "Não"}`, M + 90, y + 3.5); y += 6;
    rotulo("Descrição"); texto(it.desc, M, L, 5);
    if (it.obs?.trim()) { rotulo("Observações"); texto(it.obs, M, L, 5); }
    if (it.mats?.length) {
      rotulo("Materiais", 14);
      const topo = () => { f(9, true, 95); pdf.text("Item", M, y + 3.5); pdf.text("Qtd.", M + 14, y + 3.5); pdf.text("Material", M + 34, y + 3.5); y += 5; pdf.setDrawColor(190); pdf.line(M, y, M + L, y); y += 1; };
      topo();
      it.mats.forEach((m, i) => {
        f(10.5);
        const ls = pdf.splitTextToSize(s(m.d), L - 36), h = ls.length * 5 + 1.5;
        if (y + h > FIM) { pdf.addPage(); y = 18; topo(); f(10.5); }
        pdf.text(String(i + 1), M, y + 4); pdf.text(s(m.q || "-"), M + 14, y + 4); pdf.text(ls, M + 34, y + 4);
        y += h; pdf.setDrawColor(222); pdf.line(M, y, M + L, y);
      });
      y += 2;
    }
    if (it.fotos?.length) {
      const imgs = [];
      for (const src of it.fotos) { try { imgs.push(await jpeg(src)); } catch { falhas++; imgs.push(null); } }
      for (let i = 0; i < imgs.length; i += 2) {
        const par = imgs.slice(i, i + 2).map(g => { if (!g) return { w: 87, h: 12 }; const r = Math.min(87 / g.w, 85 / g.h); return { ...g, w: g.w * r, h: g.h * r }; });
        const h = Math.max(...par.map(p => p.h));
        if (i === 0) rotulo("Fotos", h + 3); else cabe(h + 3);
        par.forEach((p, j) => {
          const x = M + j * 93;
          if (p.dado) pdf.addImage(p.dado, "JPEG", x, y, p.w, p.h);
          else { f(9.5, false, 95); pdf.text("Foto não carregada", x, y + 6); }
        });
        y += h + 3;
      }
    }
    y += 7;
  }
  const tot = pdf.getNumberOfPages();
  for (let i = 1; i <= tot; i++) { pdf.setPage(i); f(9, false, 110); pdf.text(s(unidade), M, 290); pdf.text(`${i} de ${tot}`, M + L, 290, { align: "right" }); }
  return { blob: pdf.output("blob"), falhas, paginas: tot };

  async function imagem(url) { const im = new Image(); im.src = url; await im.decode(); const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext("2d").drawImage(im, 0, 0); return { dado: c.toDataURL("image/png"), w: c.width, h: c.height }; }
  async function jpeg(src) {
    const url = src instanceof Blob ? URL.createObjectURL(src) : src;
    try {
      const im = new Image(); im.src = url; await im.decode();
      const r = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight));
      const cv = document.createElement("canvas"); cv.width = im.naturalWidth * r; cv.height = im.naturalHeight * r;
      cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
      return { dado: cv.toDataURL("image/jpeg", .78), w: cv.width, h: cv.height };
    } finally { if (src instanceof Blob) URL.revokeObjectURL(url); }
  }
};
