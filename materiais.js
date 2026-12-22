// Transforma fala ou texto livre em itens: "3 curvas 320 4 barras de cano 320"
// vira [{q:"3", d:"curvas 320"}, {q:"4", d:"barras de cano 320"}].
window.separarMateriais = (() => {
  const UNI = { um: 1, uma: 1, dois: 2, duas: 2, "três": 3, tres: 3, quatro: 4, cinco: 5, seis: 6, meia: 6, sete: 7, oito: 8, nove: 9 };
  const NUM = { ...UNI, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
  delete NUM.meia;
  const DEZ = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100 };
  // Número depois destas palavras é medida ("cano de 4 polegadas"), não quantidade.
  const PREP = new Set("de do da dos das com em por para a sem até entre tamanho bitola número numero nº n modelo tipo série serie x ×".split(" "));
  // Número seguido de unidade, no meio do item, também é medida ("tubo 100 mm").
  const MED = /^(mm|cm|m|mts?|metros?|cent[ií]metros?|mil[ií]metros?|pol|polegadas?|"|''|kg|g|gramas?|quilos?|litros?|l|ml|cv|hp|kw|w|watts?|v|volts?|a|amp[eè]res?|bar|psi|graus?|°|rpm|x|×|por|e|de|do|da)$/i;
  const eNum = t => /^\d+([.,]\d+)?$/.test(t);

  function palavras(txt) {
    const t = txt.split(/\s+/).filter(Boolean), out = [];
    for (let i = 0; i < t.length; i++) {
      const w = t[i].toLowerCase();
      if (DEZ[w]) {
        const u = t[i + 1]?.toLowerCase() === "e" && UNI[t[i + 2]?.toLowerCase()];
        out.push(String(DEZ[w] + (u || 0)));
        if (u) i += 2;
      } else if (NUM[w] && !((w === "um" || w === "uma") && out.length && !eNum(out.at(-1)) && out.at(-1) !== "e")) {
        out.push(String(NUM[w]));
      } else out.push(t[i]);
    }
    return out;
  }

  function trecho(txt) {
    const t = palavras(txt), itens = [];
    let ini = 0;
    const fecha = fim => {
      let p = t.slice(ini, fim);
      while (p.length && /^(e|mais|depois|aí|ai|então)$/i.test(p[0])) p.shift();
      while (p.length && /^(e|mais|depois|aí|ai|então)$/i.test(p.at(-1))) p.pop();
      if (!p.length) return;
      if (eNum(p[0]) && p.length > 1) itens.push({ q: p[0], d: p.slice(1).join(" ") });
      else itens.push({ q: "", d: p.join(" ") });
    };
    for (let i = 1; i < t.length; i++) {
      if (!eNum(t[i]) || !t[i + 1] || !/^[a-zà-ú]/i.test(t[i + 1])) continue;
      const antes = t[i - 1].toLowerCase();
      if (PREP.has(antes) || i === ini) continue;
      if (MED.test(t[i + 1]) && !eNum(antes) && !/^(e|mais|depois)$/.test(antes)) continue;
      if (/^(x|×|por|e|de|do|da)$/i.test(t[i + 1])) continue;
      if (i - ini < 2) continue;
      fecha(i); ini = i;
    }
    fecha(t.length);
    return itens;
  }

  return txt => String(txt || "")
    .replace(/\b(primeir|segund|terceir|quart|quint|sext|sétim|oitav|non|décim)[oa]\s+item\b/gi, "\n")
    .replace(/\b(próximo|proximo|outro)\s+item\b|\bitem\s+\d+\b|\bvírgula\b/gi, "\n")
    .split(/[\n;]+|,(?!\d)|\.(?!\d)/)
    .flatMap(s => trecho(s.trim()));
})();
