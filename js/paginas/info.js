/**
 * Páginas informativas partilhadas: Ajuda e Sobre ElvaTech
 */

const PORTFOLIO_URL = "https://elvatechport.onrender.com";

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function infoSection(title, icon, bodyHtml) {
  return `
    <div class="card" style="margin-bottom:16px">
      <div class="card-title" style="margin-bottom:12px">
        <i class="fa-solid ${icon}" style="margin-right:8px;color:var(--accent2)"></i>${title}
      </div>
      <div class="info-content">${bodyHtml}</div>
    </div>`;
}

function helpItem(title, text) {
  return `
    <div class="help-item" style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--border)">
      <strong style="display:block;margin-bottom:6px;color:var(--text)">${escapeHtml(title)}</strong>
      <p style="margin:0;font-size:14px;line-height:1.6;color:var(--text2)">${text}</p>
    </div>`;
}

function vendedorHelpSections() {
  return [
    infoSection(
      "Porquê usar o BizControl 360?",
      "fa-lightbulb",
      `<p style="margin:0 0 12px;line-height:1.65;color:var(--text2)">
        O BizControl 360 foi criado para ajudar lojas e negócios em Moçambique a vender com organização,
        controlar stock em tempo real e reduzir perdas por falta de informação. Com ele, cada venda fica registada,
        o caixa fica controlado e o gestor consegue acompanhar o desempenho do negócio com dados reais — mesmo quando
        a internet falha, porque o sistema guarda os dados localmente no dispositivo.
      </p>
      <ul style="margin:0;padding-left:20px;color:var(--text2);line-height:1.7;font-size:14px">
        <li>Evita vendas sem controlo de stock</li>
        <li>Regista pagamentos (dinheiro, M-Pesa, cartão, etc.)</li>
        <li>Funciona offline após o primeiro acesso</li>
        <li>Protege o negócio com histórico de vendas e reservas</li>
      </ul>`
    ),
    infoSection(
      "Efectuar Venda",
      "fa-credit-card",
      helpItem(
        "Como vender",
        `Abra o menu <strong>Efectuar Venda</strong>. Pesquise o produto pelo nome, categoria ou leia o código de barras.
        Toque no produto para adicionar ao carrinho. Ajuste quantidades, confirme o cliente e o método de pagamento,
        depois pressione <strong>Confirmar Venda</strong>. O stock é actualizado automaticamente.`
      ) +
        helpItem(
          "Importante",
          `O caixa deve estar <strong>aberto</strong> antes de vender. Se aparecer aviso, vá ao menu <strong>Caixa</strong> e abra o turno.`
        )
    ),
    infoSection(
      "Caixa",
      "fa-cash-register",
      helpItem(
        "Abrir o caixa",
        `No início do turno, abra o menu <strong>Caixa</strong>, indique o valor inicial em dinheiro e confirme a abertura.
        Todas as vendas do turno ficam ligadas a essa sessão.`
      ) +
        helpItem(
          "Fechar o caixa",
          `O fechamento é feito pelo <strong>gestor</strong>, que confere o valor físico em caixa com o valor esperado pelo sistema.
        Como vendedor, pode consultar o resumo do caixa activo, mas não altera o valor contado no fechamento.`
        )
    ),
    infoSection(
      "Produtos e Reservas",
      "fa-box",
      helpItem(
        "Produtos Disponíveis",
        `Consulte stock, preços e estado de cada produto (disponível, stock baixo ou esgotado).`
      ) +
        helpItem(
          "Reservar Produtos",
          `Para clientes que querem levantar depois: preencha nome e BI, escolha o produto e a quantidade.
        A reserva reduz o stock e aparece em <strong>Reservas Activas</strong>. Pode marcar como levantada ou cancelada.`
        )
    ),
    infoSection(
      "Dicas rápidas",
      "fa-circle-check",
      `<ul style="margin:0;padding-left:20px;color:var(--text2);line-height:1.8;font-size:14px">
        <li>Use o código de barras para vender mais rápido</li>
        <li>Pode suspender um carrinho e retomar depois</li>
        <li>Verifique produtos próximos da validade antes de vender</li>
        <li>Mantenha o dispositivo com bateria e faça login online de vez em quando para sincronizar</li>
      </ul>`
    ),
  ].join("");
}

function gestorHelpSections() {
  return [
    infoSection(
      "Porquê o BizControl 360 é importante?",
      "fa-chart-line",
      `<p style="margin:0 0 12px;line-height:1.65;color:var(--text2)">
        Gerir um negócio só com cadernos ou memória gera erros de stock, dinheiro perdido e decisões sem base.
        O BizControl 360 centraliza produtos, vendas, caixa, reservas e finanças num só lugar — pensado para a realidade
        moçambicana, com suporte offline e interface simples para a equipa de loja.
      </p>
      <ul style="margin:0;padding-left:20px;color:var(--text2);line-height:1.7;font-size:14px">
        <li><strong>Controlo de stock</strong> — sabe o que tem, o que vendeu e o que precisa repor</li>
        <li><strong>Visão financeira</strong> — acompanhe receitas, lucros e movimentos</li>
        <li><strong>Gestão de equipa</strong> — crie vendedores com acesso próprio</li>
        <li><strong>Caixa seguro</strong> — abertura, vendas por método e fechamento com conferência</li>
        <li><strong>Relatórios</strong> — estatísticas e exportação para tomar melhores decisões</li>
      </ul>`
    ),
    infoSection(
      "Painel e Produtos",
      "fa-house",
      helpItem("Dashboard", `Visão geral do dia: vendas, lucro, alertas de stock e produtos em destaque.`) +
        helpItem(
          "Cadastrar / Stock",
          `Registe novos produtos com preço, custo, categoria e código de barras. Em Stock, repõa ou retire unidades e exporte inventário em Excel ou PDF.`
        )
    ),
    infoSection(
      "Caixa, Vendas e Reservas",
      "fa-cash-register",
      helpItem(
        "Caixa",
        `O vendedor abre o caixa no início do turno. Você, como gestor, vê o dashboard em tempo real e faz o
        <strong>fechamento</strong> com o valor contado em dinheiro, evitando que o vendedor altere esse valor.`
      ) +
        helpItem("Histórico", `Consulte todas as vendas com filtros por data, vendedor e método de pagamento.`) +
        helpItem("Reservas", `Acompanhe reservas activas, levantadas ou canceladas de todos os vendedores.`)
    ),
    infoSection(
      "Finanças, Equipa e Definições",
      "fa-users",
      helpItem("Finanças", `Registe entradas e saídas para ter controlo do fluxo de caixa do negócio.`) +
        helpItem(
          "Funcionários",
          `Crie contas de vendedores com email e senha. Eles entram na app com credenciais locais, mesmo sem internet constante.`
        ) +
        helpItem(
          "Definições",
          `Configure dados da empresa, logotipo/fundo e preferências do sistema.`
        ) +
        helpItem("Estatísticas", `Gráficos de vendas, categorias e produtos mais vendidos. Pode imprimir o relatório.`)
    ),
    infoSection(
      "Boas práticas",
      "fa-shield-halved",
      `<ul style="margin:0;padding-left:20px;color:var(--text2);line-height:1.8;font-size:14px">
        <li>Defina stock mínimo para receber alertas a tempo</li>
        <li>Revise o fechamento de caixa todos os dias</li>
        <li>Mantenha os dados dos produtos actualizados (preços e validades)</li>
        <li>Faça backup regular exportando inventário e relatórios</li>
      </ul>`
    ),
  ].join("");
}

export function renderAjuda(el) {
  const role = window.STATE?.role || "vendedor";
  const isGestor = role === "gestor";
  const sections = isGestor ? gestorHelpSections() : vendedorHelpSections();

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title"><i class="fa-solid fa-circle-question" style="margin-right:8px"></i> Ajuda</div>
      <div class="page-sub">Como usar o BizControl 360${isGestor ? " — Guia do Gestor" : " — Guia do Vendedor"}</div>
    </div>

    <div class="alert-card alert-info" style="margin-bottom:20px">
      <i class="fa-solid fa-mobile-screen" style="margin-right:8px"></i>
      O BizControl 360 é um sistema de gestão de stock e vendas desenvolvido pela <strong>ElvaTech</strong> para pequenos e médios negócios em Moçambique.
    </div>

    ${sections}

    <div class="card" style="text-align:center;padding:20px">
      <p style="margin:0 0 12px;color:var(--text2);font-size:14px">Precisa de suporte técnico ou uma solução personalizada?</p>
      <a href="${PORTFOLIO_URL}" target="_blank" rel="noopener noreferrer" class="btn btn-blue" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none">
        <i class="fa-solid fa-headset"></i> Contactar ElvaTech
      </a>
    </div>
  `;
}

export function renderSobreElvatech(el) {
  el.innerHTML = `
    <div class="page-header">
      <div class="page-title"><i class="fa-solid fa-building" style="margin-right:8px"></i> Sobre ElvaTech</div>
      <div class="page-sub">Empresa de tecnologia moçambicana — Inovar e liderar</div>
    </div>

    <div class="card" style="margin-bottom:20px;border-top:4px solid var(--accent2);text-align:center;padding:28px 20px">
      <div style="font-size:42px;color:var(--accent2);margin-bottom:12px"><i class="fa-solid fa-microchip"></i></div>
      <h2 style="margin:0 0 8px;font-size:22px" class="syne">ElvaTech</h2>
      <p style="margin:0;font-size:15px;color:var(--accent2);font-style:italic">"Se a mente pensou, Elva Tech materializa"</p>
      <p style="margin:16px 0 0;font-size:14px;line-height:1.65;color:var(--text2);max-width:640px;margin-left:auto;margin-right:auto">
        Somos uma empresa de tecnologia que trabalha em vários ramos — desde redes e infraestrutura até desenvolvimento web,
        sistemas de gestão, electrónica, automação, segurança tecnológica e consultoria em TI. Criamos soluções simples,
        eficientes e acessíveis para o mercado moçambicano.
      </p>
    </div>

    <div class="cards-row cols2" style="align-items:start;margin-bottom:16px">
      <div class="card">
        <div class="card-title"><i class="fa-solid fa-eye" style="margin-right:8px;color:var(--accent2)"></i> Visão</div>
        <p style="margin:0;font-size:14px;line-height:1.65;color:var(--text2)">
          Inovar e liderar a construção de um futuro inteligente — onde a tecnologia transforma ideias em soluções reais para empresas e comunidades.
        </p>
      </div>
      <div class="card">
        <div class="card-title"><i class="fa-solid fa-bullseye" style="margin-right:8px;color:var(--green)"></i> Missão</div>
        <p style="margin:0;font-size:14px;line-height:1.65;color:var(--text2)">
          Conectar pequenos e médios negócios em Moçambique aos seus clientes, usando tecnologia simples, eficiente e acessível, para gerar crescimento real.
          Dar poder aos empreendedores moçambicanos para crescerem com tecnologia confiável, feita para a nossa realidade.
        </p>
      </div>
    </div>

    ${infoSection(
      "Fundadores",
      "fa-user-tie",
      `<div style="display:flex;flex-wrap:wrap;gap:16px">
        <div style="flex:1;min-width:200px;background:var(--bg3);border:1px solid var(--border);border-radius:var(--sm-r);padding:16px">
          <strong style="display:block;margin-bottom:4px">Cleiton Ernesto Cumbane</strong>
          <span style="font-size:13px;color:var(--text2)">Co-fundador &amp; Desenvolvimento</span>
        </div>
        <div style="flex:1;min-width:200px;background:var(--bg3);border:1px solid var(--border);border-radius:var(--sm-r);padding:16px">
          <strong style="display:block;margin-bottom:4px">Joconias Massango</strong>
          <span style="font-size:13px;color:var(--text2)">Co-fundador &amp; Desenvolvimento</span>
        </div>
      </div>
      <p style="margin:14px 0 0;font-size:14px;line-height:1.65;color:var(--text2)">
        A ElvaTech nasceu da vontade de levar tecnologia de qualidade a negócios que precisam de ferramentas práticas,
        não complicadas. O BizControl 360 é um dos nossos projectos em produção, reflectindo esse compromisso.
      </p>`
    )}

    ${infoSection(
      "Valores",
      "fa-heart",
      `<ul style="margin:0;padding-left:20px;color:var(--text2);line-height:1.8;font-size:14px">
        <li><strong>Foco no cliente</strong> — cada decisão começa pelo impacto no utilizador</li>
        <li><strong>Inovação contínua</strong> — melhorar, simplificar e testar novas ideias</li>
        <li><strong>Transparência e confiança</strong> — honestidade com equipa e parceiros</li>
        <li><strong>Responsabilidade e compromisso</strong> — cumprir o que prometemos</li>
        <li><strong>Colaboração e respeito</strong> — crescer junto e valorizar cada talento</li>
      </ul>`
    )}

    ${infoSection(
      "Áreas de actuação",
      "fa-briefcase",
      `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">
        ${[
          ["fa-network-wired", "Redes e Infraestrutura"],
          ["fa-microchip", "Electrónica e Automação"],
          ["fa-code", "Desenvolvimento Web"],
          ["fa-boxes-stacked", "Sistemas de Gestão"],
          ["fa-shield-halved", "Segurança Tecnológica"],
          ["fa-comments", "Consultoria em TI"],
        ]
          .map(
            ([icon, label]) =>
              `<div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--sm-r);padding:14px;text-align:center;font-size:13px">
                <i class="fa-solid ${icon}" style="display:block;font-size:22px;color:var(--accent2);margin-bottom:8px"></i>
                ${escapeHtml(label)}
              </div>`
          )
          .join("")}
      </div>`
    )}

    ${infoSection(
      "Projectos",
      "fa-rocket",
      `<div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--sm-r);padding:16px;margin-bottom:12px">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
          <span class="badge green">Em produção</span>
          <strong>BizControl 360</strong>
        </div>
        <p style="margin:0;font-size:14px;color:var(--text2);line-height:1.6">
          Sistema de gestão de stock e vendas — a aplicação que está a usar neste momento. Controla produtos, caixa,
          reservas, relatórios e equipa, online e offline.
        </p>
      </div>
      <p style="margin:0;font-size:13px;color:var(--text2)">
        Novos projectos e plataformas inovadoras estão em desenvolvimento. Acompanhe no nosso portfólio.
      </p>`
    )}

    ${infoSection(
      "Diferenciais",
      "fa-star",
      `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;font-size:14px;color:var(--text2)">
        <div><i class="fa-solid fa-puzzle-piece" style="color:var(--accent2);margin-right:6px"></i> Soluções personalizadas</div>
        <div><i class="fa-solid fa-bolt" style="color:var(--accent2);margin-right:6px"></i> Tecnologia moderna</div>
        <div><i class="fa-solid fa-headset" style="color:var(--accent2);margin-right:6px"></i> Suporte técnico dedicado</div>
        <div><i class="fa-solid fa-map-location-dot" style="color:var(--accent2);margin-right:6px"></i> Foco no mercado moçambicano</div>
      </div>`
    )}

    <div class="card" style="text-align:center;padding:24px;border-top:4px solid var(--accent)">
      <div class="card-title" style="justify-content:center;margin-bottom:12px">
        <i class="fa-solid fa-globe" style="margin-right:8px"></i> Portfólio ElvaTech
      </div>
      <p style="margin:0 0 16px;font-size:14px;color:var(--text2);line-height:1.6">
        Conheça mais sobre a nossa equipa, serviços, projectos e formas de contacto no site oficial.
      </p>
      <a href="${PORTFOLIO_URL}" target="_blank" rel="noopener noreferrer" class="btn btn-blue" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none;margin-right:8px">
        <i class="fa-solid fa-arrow-up-right-from-square"></i> elvatechport.onrender.com
      </a>
    </div>
  `;
}
