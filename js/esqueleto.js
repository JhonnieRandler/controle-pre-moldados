/* Miolo do esqueleto do Painel (moldura comum em controles/js/esqueleto.js). O js/iniciar.js o esconde quando os dados
   chegam (ou mostra o erro nele). */
(() => {
  const { cel, b, kpi, filtros, desenhar } = window.ESQ;
  desenhar(document.getElementById("carregando"), { rotulo: "Carregando dados dos pré-moldados", titulo: 390, botoes: [99, 68, 78], abas: [38, 128, 84, 57], publicas: [38, 84], barra: 4,
    corpo: `${filtros([321, 295, 317])}
      <div class="grid kpis">${(cel ? [131, 131, 113, 113] : [113, 113, 113, 113]).map((h) => kpi(h)).join("")}</div>
      <div class="card" style="margin-top:12px">${cel ? `${b("82%", 18, "margin:2px 0 12px")}${b("100%", 40)}${b(205, 40, "margin-top:8px")}${b(182, 12, "margin-top:11px")}`
        : `<div class="sk-topo">${b(237, 18)}${b(730, 31)}</div>`}
        ${b("100%", 0, "height:clamp(340px,48vh,580px);margin-top:9px")}${b("70%", 12, "margin:9px 0 24px")}</div>` });
})();
