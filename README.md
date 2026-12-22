# Validação das SS

App para validar solicitações de serviço no celular, sem internet: fotos, observações, materiais e relatório em PDF.

A planilha de Florestópolis já vem no app (`planilha.json`); outra pode ser carregada no aparelho. Fotos, observações e classificações ficam no aparelho e, para quem entra com login, são sincronizadas com o Supabase (configuração em `fonte/offline/supabase.sql`).

Os arquivos na raiz são o site publicado. O código fica em `fonte/`; depois de mudar algo, rode `python3 fonte/offline/montar.py` e copie o conteúdo de `_site/` para a raiz.
