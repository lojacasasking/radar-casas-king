/* Cadastro de marketplaces do Radar Casas King.
   Taxas = referência de mercado (nov/2026). Confirmar no painel de vendedor antes de decidir.
   status: integrado | parcial | manual | aguardando | sem_acesso
   taxa(preco, cenario) -> { pct: comissão %, fixa: R$ por item, extra: R$ (programas), nota }
   cenario: "c" conservador | "b" base | "o" otimista */
(function () {
  const pick = (c, x) => (c === "c" ? x[0] : c === "o" ? x[2] : x[1]);
  const FONTE_YAV = "https://yav.com.br/comissoes-marketplace/";
  const FONTE_RUA = "https://www.ruacep.com.br/guias/ecommerce/comissao-marketplace-ml-amazon-shopee-magalu-2026/";
  window.MARKETPLACES = [
    {
      id: "ml_classico", nome: "Mercado Livre (Clássico)", grupo: "Mercado Livre", site: "https://www.mercadolivre.com.br",
      tipo: "Generalista, aberto a vendedores", status: "parcial",
      dados: "Preços, vendidos em faixa, avaliações, patrocinados, mais vendidos, histórico pelas avaliações. Com a API (pedido enviado 06/12): tendências, visitas da sua conta, comissão exata por categoria.",
      integracao: "API oficial do Mercado Livre (aguardando aprovação, ~16/12)",
      taxa: (p, c) => ({ pct: pick(c, [14, 12, 10]), fixa: p < 19 ? 6.25 : p < 49 ? 6.65 : p < 79 ? 7.75 : 0,
        nota: p < 79 ? "Custo fixo por unidade em Flex/envio próprio abaixo de R$ 79 (Full/Coleta sem custo fixo)" : "Acima de R$ 79: frete grátis pago por você (ver frete)" }),
      freteVendedor: (p) => (p >= 79 ? 14.45 : 0), freteNota: "Acima de R$ 79 você paga o frete grátis (ex.: R$ 14,45 para 0,5–1 kg, ajuda ML 40538). Ajuste pelo peso.",
      fonte: FONTE_YAV, verificado: "2026-11-25", prioridade: 1,
    },
    {
      id: "ml_premium", nome: "Mercado Livre (Premium)", grupo: "Mercado Livre", site: "https://www.mercadolivre.com.br",
      tipo: "Generalista, aberto a vendedores", status: "parcial",
      dados: "Mesmo do Clássico; Premium dá parcelamento sem juros ao comprador.",
      integracao: "API oficial do Mercado Livre (aguardando aprovação)",
      taxa: (p, c) => ({ pct: pick(c, [19, 17, 15]), fixa: p < 19 ? 6.25 : p < 49 ? 6.65 : p < 79 ? 7.75 : 0, nota: "Comissão maior em troca de parcelamento sem juros" }),
      freteVendedor: (p) => (p >= 79 ? 14.45 : 0), freteNota: "Igual ao Clássico.",
      fonte: FONTE_YAV, verificado: "2026-11-25", prioridade: 1,
    },
    {
      id: "shopee", nome: "Shopee", grupo: "Shopee", site: "https://shopee.com.br",
      tipo: "Generalista, aberto a vendedores", status: "manual",
      dados: "Preço, \"X vendidos\", nota e estado do vendedor, lidos com o seu Chrome logado.",
      integracao: "Open Platform só para a própria loja; sem dados de concorrentes",
      taxa: (p, c) => p < 80 ? { pct: 20, fixa: pick(c, [4.5, 4, 4]), nota: "Até R$ 79,99: 20% + taxa fixa (R$ 4,50 a partir de 10/2026, segundo YAV)" }
        : { pct: 14, fixa: p < 100 ? 16 : p < 200 ? 20 : 26, nota: "Acima de R$ 80: 14% + taxa fixa por faixa" },
      extra: (p, c) => ({ v: c === "c" ? p * 0.025 : 0, nota: "Conservador inclui +2,5% de campanha de destaque" }),
      freteVendedor: () => 0, freteNota: "Frete subsidiado pelo programa da Shopee (já embutido na comissão).",
      fonte: FONTE_RUA, verificado: "2026-11-25", prioridade: 2,
    },
    {
      id: "magalu", nome: "Magalu", grupo: "Magalu", site: "https://www.magazineluiza.com.br",
      tipo: "Generalista, aberto a vendedores", status: "manual",
      dados: "Preços e vendedores (navegador). O Magalu não mostra vendas.",
      integracao: "API só para a própria loja",
      taxa: (p, c) => ({ pct: pick(c, [20, 16, 9.9]), fixa: p > 10 ? 5 : 0, nota: "Otimista = campanha de 9,9% para novos vendedores (90 dias)" }),
      freteVendedor: () => 0, freteNota: "Depende da modalidade (Magalu Entregas); confirmar no painel.",
      fonte: FONTE_YAV, verificado: "2026-11-25", prioridade: 3,
    },
    {
      id: "amazon", nome: "Amazon Brasil", grupo: "Amazon", site: "https://www.amazon.com.br",
      tipo: "Generalista, aberto a vendedores", status: "sem_acesso",
      dados: "Páginas bloqueadas para leitura automática (navegador embutido e Chrome).",
      integracao: "Selling Partner API (preços de ofertas de qualquer ASIN) exige conta de vendedor Amazon",
      taxa: (p, c) => ({ pct: pick(c, [15, 12, 10]), fixa: 0, minimo: 1, nota: "Mínimo R$ 1 por item; plano Profissional R$ 19/mês após 12 meses grátis" }),
      freteVendedor: () => 0, freteNota: "DBA/FBA têm tarifas próprias; confirmar no painel.",
      fonte: FONTE_RUA, verificado: "2026-11-25", prioridade: 4,
    },
    {
      id: "tiktok", nome: "TikTok Shop", grupo: "TikTok Shop", site: "https://shop.tiktok.com/br",
      tipo: "Social commerce, aberto a vendedores", status: "aguardando",
      dados: "Nenhum dado público de vendas. Visualização de vídeo não é venda.",
      integracao: "Partner API só para a própria loja; dados de concorrentes só em ferramentas pagas (Kalodata, FastMoss)",
      taxa: (p) => (p < 50 ? { pct: 10, fixa: 4, nota: "Abaixo de R$ 50: 10% + R$ 4" } : { pct: 6, fixa: 6, nota: "A partir de R$ 50: 6% + R$ 6" }),
      extra: (p) => ({ v: Math.min(p * 0.06, 50), nota: "+6% do programa de frete (teto R$ 50)" }),
      freteVendedor: () => 0, freteNota: "Coberto pelo programa de frete (taxa de 6%).",
      fonte: "https://yav.com.br/blog/quanto-custa-vender-tiktok-shop/", verificado: "2026-11-19", prioridade: 5,
    },
    {
      id: "aliexpress", nome: "AliExpress", grupo: "AliExpress", site: "https://pt.aliexpress.com",
      tipo: "Generalista; também referência de custo de compra", status: "aguardando",
      dados: "Preços e lotes. Preço internacional não é custo final no Brasil (frete, impostos, prazo).",
      integracao: "API de afiliados (busca e preços) a avaliar",
      taxa: (p, c) => ({ pct: pick(c, [8, 6.5, 5]), fixa: 0, nota: "Varia por categoria" }),
      freteVendedor: () => 0, freteNota: "Confirmar regras de envio local.",
      fonte: FONTE_YAV, verificado: "2026-11-25", prioridade: 6,
    },
    {
      id: "shein", nome: "Shein", grupo: "Shein", site: "https://br.shein.com",
      tipo: "Moda e casa; entrada por seleção", status: "manual",
      dados: "Preços no site, sem vendas.",
      integracao: "Portal do vendedor, entrada por convite/seleção",
      taxa: (p, c) => ({ pct: pick(c, [20, 18, 18]), fixa: 0, nota: "20% em moda feminina; 18% nas demais" }),
      freteVendedor: () => 0, freteNota: "Confirmar no portal.",
      fonte: FONTE_YAV, verificado: "2026-11-25", prioridade: 7,
    },
    {
      id: "casasbahia", nome: "Casas Bahia", grupo: "Casas Bahia", site: "https://www.casasbahia.com.br",
      tipo: "Generalista, aberto a vendedores", status: "manual",
      dados: "Preços, se a página permitir leitura (a testar).",
      integracao: "Via hubs/ERP",
      taxa: (p, c) => ({ pct: pick(c, [21, 19.5, 18.5]), fixa: 0, nota: "Varia por categoria" }),
      freteVendedor: () => 0, freteNota: "Confirmar no painel.",
      fonte: FONTE_YAV, verificado: "2026-11-25", prioridade: 8,
    },
    {
      id: "americanas", nome: "Americanas", grupo: "Americanas", site: "https://www.americanas.com.br",
      tipo: "Generalista, aberto a vendedores", status: "manual",
      dados: "Preços, se a página permitir leitura (a testar).",
      integracao: "Via hubs/ERP",
      taxa: (p, c) => ({ pct: pick(c, [19, 15, 12]), fixa: 0, nota: "Varia por categoria" }),
      freteVendedor: () => 0, freteNota: "Confirmar no painel.",
      fonte: FONTE_YAV, verificado: "2026-11-25", prioridade: 9,
    },
    {
      id: "carrefour", nome: "Carrefour", grupo: "Carrefour", site: "https://www.carrefour.com.br",
      tipo: "Generalista, aberto a vendedores", status: "manual",
      dados: "Preços, se a página permitir leitura (a testar).",
      integracao: "Via hubs/ERP",
      taxa: null, freteNota: "Taxas não encontradas em fonte pública; pedir ao Carrefour.",
      fonte: "https://blog.bling.com.br/carrefour-marketplace/", verificado: null, prioridade: 10,
    },
  ];
  // Marketplaces especializados (taxas não publicadas: entram no cálculo quando você cadastrar a tarifa)
  [
    ["madeiramadeira", "MadeiraMadeira", "https://www.madeiramadeira.com.br", "Móveis e casa"],
    ["leroy", "Leroy Merlin", "https://www.leroymerlin.com.br", "Casa e construção"],
    ["mobly", "Mobly", "https://www.mobly.com.br", "Móveis e decoração"],
    ["dafiti", "Dafiti", "https://www.dafiti.com.br", "Moda"],
    ["netshoes", "Netshoes", "https://www.netshoes.com.br", "Esportes"],
    ["enjoei", "Enjoei", "https://www.enjoei.com.br", "Usados e moda"],
    ["olx", "OLX", "https://www.olx.com.br", "Classificados"],
  ].forEach(([id, nome, site, seg]) => window.MARKETPLACES.push({ id, nome, grupo: nome, site, tipo: seg + " (especializado; entrada a confirmar)", status: "manual", nicho: true,
    dados: "Preços por leitura manual das páginas.", integracao: "Sem API pública para concorrentes; venda via cadastro de lojista/hubs, quando aceito.", taxa: null,
    freteNota: "Tarifas não publicadas; cadastre a tarifa para entrar no cálculo.", fonte: site, verificado: null, prioridade: 20 }));

  /* Conexão de cada canal. modo: "oauth" (implementado no Radar), "requisitos" (API oficial existe, exige conta/credenciamento),
     "sem_api" (sem integração automática). O estado real do Mercado Livre vem do servidor (/api/integracoes). */
  const SEM_API = { modo: "sem_api", contaVendedor: true,
    publico: ["Preços e anúncios lidos nas páginas públicas, quando a página permite", "Sem número de vendas de concorrentes"],
    conectado: ["Não há integração oficial aberta para o Radar"],
    alternativas: ["Cadastrar a tarifa deste canal (entra no Lucro por marketplace)", "Importar preços por planilha no Scanner de catálogos", "Pedir para eu ler as páginas no navegador e registrar no Radar", "Usar um hub/ERP integrador (Bling, Tiny, Anymarket) quando você vender neste canal"] };
  window.MP_CONEXAO = {
    ml_classico: { modo: "oauth", contaVendedor: true, portal: "https://developers.mercadolivre.com.br/devcenter",
      requisitos: ["Conta de vendedor Mercado Livre (CASASKING, já vinculada ao DevCenter)", "Aplicativo do Radar aprovado pelo ML (pedido enviado 06/12, resposta até ~16/12)", "Redirect do app: https://radar-casas-king.vercel.app/api/ml/callback", "ML_CLIENT_ID e ML_CLIENT_SECRET nas variáveis do Vercel"],
      permissoes: ["Ler dados da sua conta (perfil, anúncios, vendas e visitas da Casas King)", "Consultar dados públicos do marketplace com token: mais vendidos por categoria, tendências de busca, comissões"],
      publico: ["Hoje, sem conexão: preços, vendidos em faixa, avaliações e patrocinados lidos no navegador"],
      conectado: ["Mais vendidos por categoria (top 20) e tendências de busca semanais", "Comissão exata por categoria e tipo de anúncio", "Visitas, vendas e perguntas dos SEUS anúncios", "NÃO traz vendas exatas nem visitas dos concorrentes"],
      alimenta: ["Radar de Produtos", "Rankings", "Lucro por marketplace (comissão exata)", "Monitor e histórico", "Relatórios"] },
    shopee: { modo: "requisitos", contaVendedor: true, portal: "https://open.shopee.com",
      requisitos: ["Loja Shopee com CNPJ ativa", "Cadastro de desenvolvedor na Shopee Open Platform e app aprovado"],
      publico: ["Preço, \"X vendidos\", nota e estado do vendedor lidos no seu Chrome logado"],
      conectado: ["Pedidos, produtos e desempenho da SUA loja", "NÃO dá vendas nem dados de concorrentes"],
      alimenta: ["Lucro por marketplace", "Acompanhamento das suas vendas (quando vender lá)"],
      alternativas: ["Continuar a leitura das páginas pelo seu Chrome (já funciona)", "Criar a loja Shopee e depois pedir o app na Open Platform"] },
    amazon: { modo: "requisitos", contaVendedor: true, portal: "https://developer-docs.amazon.com/sp-api",
      requisitos: ["Conta de vendedor Amazon (plano Profissional, R$ 19/mês após 12 meses grátis)", "Registro como desenvolvedor no Seller Central e autorização do app (SP-API)"],
      publico: ["Nada: as páginas da Amazon bloqueiam leitura automática"],
      conectado: ["Preços das ofertas (inclusive concorrentes) e Oferta em Destaque de qualquer ASIN pela API de preços", "Catálogo, tarifas estimadas e dados da SUA conta", "NÃO traz número de vendas dos concorrentes"],
      alimenta: ["Comparador de preços", "Lucro por marketplace (tarifas estimadas)", "Histórico de preços"],
      alternativas: ["Abrir a conta de vendedor quando decidir vender na Amazon", "Cadastrar preços manualmente enquanto isso"] },
    magalu: { modo: "requisitos", contaVendedor: true, portal: "https://developers.magalu.com",
      requisitos: ["Conta de lojista no Magalu Marketplace", "Credenciamento de aplicativo no portal de desenvolvedores do Magalu"],
      publico: ["Preços e vendedores lidos no navegador (o Magalu não mostra vendas)"],
      conectado: ["Pedidos, produtos e preços da SUA loja", "NÃO traz dados de concorrentes"],
      alimenta: ["Lucro por marketplace", "Acompanhamento das suas vendas"],
      alternativas: ["Continuar a leitura de preços no navegador", "Campanha de 9,9% de comissão para novos sellers ao entrar"] },
    tiktok: { modo: "requisitos", contaVendedor: true, portal: "https://partner.tiktokshop.com",
      requisitos: ["Conta de vendedor TikTok Shop com CNPJ", "Cadastro no TikTok Shop Partner Center e app autorizado"],
      publico: ["Nenhum dado de vendas público; visualização de vídeo não é venda"],
      conectado: ["Pedidos, produtos e desempenho da SUA loja", "NÃO traz vendas de concorrentes (só ferramentas pagas como Kalodata e FastMoss estimam)"],
      alimenta: ["Lucro por marketplace", "Acompanhamento das suas vendas"],
      alternativas: ["Assinar Kalodata ou FastMoss (pago) para produtos em alta", "Registrar manualmente produtos vistos no TikTok"] },
    aliexpress: { modo: "requisitos", contaVendedor: false, portal: "https://openservice.aliexpress.com",
      requisitos: ["Cadastro no AliExpress Open Platform (programa de afiliados) e chave de app"],
      publico: ["Preços e lotes lidos nas páginas"],
      conectado: ["Busca de produtos e preços pela API de afiliados (referência de custo de compra)", "Preço internacional não é custo final no Brasil (frete, impostos, prazo)"],
      alimenta: ["Scanner de catálogos (custo de referência)", "Comparador de preços"],
      alternativas: ["Pesquisar manualmente e registrar o custo de referência"] },
  };
  window.MP_CONEXAO.ml_premium = window.MP_CONEXAO.ml_classico;
  window.MARKETPLACES.forEach((m) => { if (!window.MP_CONEXAO[m.id]) window.MP_CONEXAO[m.id] = SEM_API; });
  window.MP_ESTADOS = {
    conectado: { t: "Conectado", botao: "Gerenciar conexão", cor: "c" },
    nao_conectado: { t: "Não conectado", botao: "Conectar marketplace", cor: "n" },
    parcial: { t: "Conexão parcial", botao: "Completar conexão", cor: "e" },
    aguardando: { t: "Aguardando autorização", botao: "Verificar autorização", cor: "e" },
    erro: { t: "Erro de conexão", botao: "Reconectar", cor: "b" },
    requisitos: { t: "Integração disponível mediante requisitos", botao: "Ver requisitos", cor: "n" },
    sem_api: { t: "Sem integração automática disponível", botao: "Ver opções de integração", cor: "n" },
  };
  window.MP_STATUS = {
    integrado: { t: "Integrado", d: "Conexão disponível e testada." },
    parcial: { t: "Parcialmente integrado", d: "Só parte dos dados está disponível." },
    manual: { t: "Pesquisa manual", d: "Dados lidos nas páginas públicas ou registrados à mão." },
    aguardando: { t: "Aguardando integração", d: "Depende de conexão ou ferramenta ainda não feita." },
    sem_acesso: { t: "Sem acesso autorizado", d: "Não há permissão para obter os dados." },
  };
})();
