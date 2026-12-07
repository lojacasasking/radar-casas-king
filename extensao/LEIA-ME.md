# RADAR CASAS KING — Analisador de Marketplaces (extensão do Chrome)

Versão 0.1.0 — Etapa 1: Mercado Livre.

## Instalar (5 passos)
1. Baixe o arquivo `radar-casas-king-extensao.zip` e descompacte (botão direito > Extrair tudo). Vai aparecer a pasta `radar-casas-king-extensao`.
2. No Chrome, digite na barra de endereço: `chrome://extensions` e aperte Enter.
3. Ligue **Modo do desenvolvedor** (canto superior direito).
4. Clique em **Carregar sem compactação** e escolha a pasta `radar-casas-king-extensao` (a pasta que tem o arquivo `manifest.json`).
5. Clique no quebra-cabeça da barra do Chrome e fixe o **RADAR CASAS KING**.

Não apague nem mova a pasta depois de instalar: o Chrome usa ela.

## Primeiro uso
1. Clique no ícone RK > **Entrar no Radar** e entre com a senha do site (só na página do Radar; a extensão nunca pede senha).
2. Abra um anúncio do Mercado Livre. Aparece no canto inferior direito o botão **Analisar no Radar | Enviar | RK**.
   - **Analisar no Radar**: abre o painel lateral com Resumo, Vendas, Preços, Lucro e Ações.
   - **Enviar**: manda o anúncio ao Radar com um clique. Se já houver análise, ela é reaproveitada; se já estiver na fila, não duplica.
   - **RK**: recolhe o botão.
3. Botão direito em qualquer link de anúncio do ML > **Analisar com RADAR CASAS KING**.
4. Numa busca do ML, abra o painel e clique em **Analisar resultados visíveis**; marque até 10 e envie.

## Atualizar
Substitua a pasta pelos arquivos novos e clique no ícone de recarregar da extensão em `chrome://extensions`. Depois recarregue as abas do Mercado Livre.

## Permissões (e por quê)
- `sidePanel`: mostrar o painel lateral.
- `contextMenus`: opção "Analisar com RADAR CASAS KING" no botão direito.
- `storage`: lembrar modo simples/avançado, histórico recente e o que cada aba está mostrando.
- Acesso a `*.mercadolivre.com.br`: ler o anúncio que você abriu (título, preço, vendidos, avaliações, vendedor, categoria, imagem) e colocar o botão.
- Acesso a `radar-casas-king.vercel.app`: falar com o Radar usando o seu login do site.
Sem acesso a outros sites, sem histórico de navegação, sem senhas.

## Como funciona por dentro
- `content/ml.js`: lê a página aberta; se o site mudar, os campos ficam vazios e nada quebra. Detecta troca de anúncio sem recarregar.
- `background.js`: envia ao Radar (`POST /api/extensao/enviar`), evita clique duplo, menu do botão direito.
- `sidepanel.*` e `popup.*`: telas. `lib/analise.js`: períodos (fuso America/Campo_Grande), estatística de preços, mudanças entre leituras, estimativa de vendas. `lib/marketplaces.js`: as mesmas taxas do site.
- Backend: `/api/extensao/sessao`, `/api/extensao/produto`, `/api/extensao/enviar`, `/api/sair` no projeto do site. Histórico = monitor diário + leituras enviadas pela extensão (tabela `coletas`, origem `extensao`).

## Regras de dados
Cada número tem rótulo: REAL CONFIRMADO, OBSERVADO, ESTIMADO, SIMULADO ou INDISPONÍVEL. Vendas diárias de concorrentes não são públicas: só aparecem como estimativa com método, ou "não disponíveis". Histórico começa na primeira leitura; nada é preenchido para trás.
