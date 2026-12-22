# Junta app/ e offline/ em site/, pronto para hospedar.
import hashlib, json, pathlib, shutil
R = pathlib.Path(__file__).resolve().parent.parent
O = R.parent / "_site"
shutil.rmtree(O, ignore_errors=True); O.mkdir()
for f in ("app.js", "materiais.js", "relatorio.js", "jspdf.js", "logo.png"): shutil.copy(R / "app" / f, O)
for f in (R / "offline").iterdir():
    if f.name not in ("montar.py", "sw.js", "supabase.sql"): shutil.copy(f, O)
h = (R / "app/index.html").read_text()
def troca(a, b):
    global h
    assert h.count(a) == 1, a
    h = h.replace(a, b)
i = h.index('<meta name="claude:search"'); h = h[:i] + h[h.index("\n", i) + 1:]
i = h.index('<link rel="stylesheet"'); h = h[:i] + h[h.index("\n", i) + 1:]
troca("</title>", '''</title>
<meta name="robots" content="noindex">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icone-192.png"><link rel="apple-touch-icon" href="icone-180.png">
<meta name="theme-color" content="#ffffff">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Validação SS">''')
troca("<style>", "<style>\n" + "\n".join(f'@font-face{{font-family:"Hanken Grotesk";font-weight:{p};font-display:swap;src:url(hg-{p}.woff2)}}' for p in (400, 500, 600, 700)) + "\n#local,#nuvem{margin:28px 0;padding:16px;background:var(--conc);border-radius:8px}#copia{margin-bottom:16px}#copia .row{margin-top:0}#local h2,#nuvem h2{font-size:19px;margin-bottom:6px}#local .s,#nuvem .s{background:var(--bg)}#nuvem label{display:block;font-weight:600;margin:12px 0 6px}#nuvem input{width:100%;min-height:48px;padding:10px 12px;border:1px solid var(--line);border-radius:6px;background:var(--bg)}")
troca('<script src="app.js" defer>', '<script src="xlsx.js" defer></script>\n<script src="juncao.js" defer></script>\n<script src="local.js" defer></script>\n<script src="nuvem.js" defer></script>\n<script src="app.js" defer>')
(O / "index.html").write_text(h)
nomes = sorted(p.name for p in O.iterdir())
v = hashlib.sha256(b"".join((O / n).read_bytes() for n in nomes)).hexdigest()[:10]
(O / "sw.js").write_text((R / "offline/sw.js").read_text().replace("__VERSAO__", v).replace("__ARQUIVOS__", json.dumps(["./"] + [n for n in nomes if n != "index.html"])))
(O / ".nojekyll").write_text("")
