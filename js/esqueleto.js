/* Skeleton loader (mesmo dos outros controles): desenha o esqueleto do Painel enquanto os dados do Firebase
   carregam. O js/iniciar.js esconde o esqueleto quando os dados chegam (ou mostra o erro nele). */
(function () {
  const b = (w, h, extra = "") => `<span class="sk" style="width:${w};height:${h}px;${extra}"></span>`;
  const kpi = () => `<div class="card sk-kpi">${b("55%", 11)}${b("60%", 26, "margin-top:10px")}${b("80%", 10, "margin-top:10px")}</div>`;
  document.getElementById("carregando").innerHTML = `
  <div class="esqueleto" aria-busy="true" aria-label="Carregando dados dos pré-moldados">
    <header>
      <div style="flex:1;min-width:220px;display:flex;gap:12px;align-items:center">${b("40px", 40, "border-radius:10px;flex:none")}<div style="flex:1">${b("min(420px,80%)", 18)}${b("min(340px,60%)", 10, "margin-top:8px")}</div></div>
      <div style="display:flex;gap:8px">${b("58px", 30)}${b("64px", 30)}</div>
    </header>
    <main>
      <div class="sk-abas">${b("64px", 16)}${b("150px", 16)}${b("100px", 16)}${b("80px", 16)}</div>
      <section class="filters seg-tabs sk-filtros">${b("320px", 30, "max-width:100%")}${b("260px", 30, "max-width:100%")}</section>
      <section class="grid kpis">${Array.from({ length: 4 }, kpi).join("")}</section>
      <section class="card" style="margin-top:12px">${b("240px", 15)}${b("100%", 0, "height:clamp(240px,40vh,460px);margin-top:10px")}</section>
      <p class="sk-texto" id="sk-texto">Carregando dados…</p>
    </main>
  </div>`;
})();
