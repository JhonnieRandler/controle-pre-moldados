/* Controle de Pré-moldados — app da página (carregado por js/iniciar.js depois dos dados).
   Cadastro: window.PECAS (js/dados/pecas.js, gerado dos desenhos de arranjo e de forma).
   Lançamentos: window.PM.itens = { id: { id, seg, tipo, qtd, data, por, porNome, criadoEm } }, ao vivo do Firebase.
   Fabricação por contagem: cada lançamento diz quantas peças de um tipo, num segmento, foram concretadas num dia.
   Planta: window.PLANTA (js/dados/planta.js), contorno de cada peça; a cor é o andamento do tipo no segmento. */
(function () {
  const P = window.PECAS, PM = window.PM, SES = window.SESSAO || {};
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pct = (a, b) => (b ? (100 * a) / b : 0);
  const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  // vai para innerHTML: o texto vem do banco e é tratado aqui
  const dataBR = (s) => (s ? esc(String(s).split("-").reverse().join("/")) : "");
  const dias = (s) => Math.round((new Date(hoje()) - new Date(s)) / 864e5);
  const toast = (msg) => { const t = $("#toast"); (document.querySelector("dialog[open]") || document.body).append(t); t.textContent = msg; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2600); };
  const FAMS = ["Capitel", "Viga", "Laje"], PLURAL = { Capitel: "Capitéis", Viga: "Vigas", Laje: "Pré-lajes" }, NOME_FAM = { Capitel: "Capitel", Viga: "Viga", Laje: "Pré-laje" };
  const ORDEM_SEG = ["01A", "01B", "02", "03", "04"];

  // linhas de projeto por segmento|tipo (soma se o mesmo tipo aparecer em duas fases do segmento)
  const LINHAS = new Map();
  for (const q of P.quantidades) {
    const k = `${q.seg}|${q.tipo}`, l = LINHAS.get(k);
    if (l) { l.qtd += q.qtd; if (!l.fase.includes(q.fase)) l.fase += " + " + q.fase; l.desenho += ", " + q.desenho; }
    else LINHAS.set(k, { k, seg: q.seg, tipo: q.tipo, fase: q.fase, qtd: q.qtd, desenho: q.desenho, ...P.tipos[q.tipo] });
  }
  const SEGS = ORDEM_SEG.filter((s) => [...LINHAS.values()].some((l) => l.seg === s) || P.pendentes.some((p) => p.includes(`Segmento ${s} `)));
  const ordemLinha = (a, b) => ORDEM_SEG.indexOf(a.seg) - ORDEM_SEG.indexOf(b.seg) || a.fase.localeCompare(b.fase)
    || a.tipo.localeCompare(b.tipo, "pt", { numeric: true });

  // filtros como no controle de estacas: área (toda a laje, convencional, expansão), família e vários segmentos
  let itens = PM.itens || {}, filtro = { area: "", fam: "", segs: [] }, aba = "painel";
  const AREA = { conv: (sg) => sg !== "04", exp: (sg) => sg === "04" }, AREA_NOME = { "": "Toda a laje", conv: "Laje convencional", exp: "Expansão da laje" };
  const segOk = (sg) => (!filtro.area || AREA[filtro.area](sg)) && (!filtro.segs.length || filtro.segs.includes(sg));
  const nomeRecorte = () => filtro.segs.length ? (filtro.segs.length > 1 ? "Segmentos " + filtro.segs.join(", ") : filtro.segs[0] === "04" ? "Expansão (seg. 04)" : "Segmento " + filtro.segs[0]) : AREA_NOME[filtro.area];
  const lista = () => Object.values(itens).sort((a, b) => b.data.localeCompare(a.data) || String(b.criadoEm).localeCompare(String(a.criadoEm)));
  // montagem: uma a uma, pelo código da peça; estacas arrasadas vêm dos apontamentos públicos do controle de estacas
  let mont = PM.montagens || {}, arras = PM.arrasadas || new Map();
  const MONT = "#4f9d6a";
  const montadas = (ate) => { const m = {}; for (const i of Object.values(mont)) if (!ate || i.data <= ate) m[`${i.seg}|${i.tipo}`] = (m[`${i.seg}|${i.tipo}`] || 0) + 1; return m; };
  const concAte = (k, ate) => Object.values(itens).filter((i) => `${i.seg}|${i.tipo}` === k && i.data <= ate).reduce((t, i) => t + (+i.qtd || 0), 0);
  // estoque do tipo na data: concretadas até a data − montadas até a data (montagem só com peça em estoque)
  const estoque = (k, ate) => concAte(k, ate) - (montadas(ate)[k] || 0);
  const nomeApoio = (id) => id.includes("|") ? "estaca " + id.split("|")[1] : id;
  // o que falta para montar a peça na data: estaca arrasada (capitel) ou peça de baixo montada (viga e pré-laje)
  const faltaApoio = (p, ate) => (p.apoio || []).filter((id) => { const d = id.includes("|") ? arras.get(id) : mont[id]?.data; return !d || d > ate; });
  const feitas = () => { const m = {}; for (const i of Object.values(itens)) m[`${i.seg}|${i.tipo}`] = (m[`${i.seg}|${i.tipo}`] || 0) + (+i.qtd || 0); return m; };
  const podeExcluir = (i) => PM.lanca && (PM.edicao || i.por === SES.email);

  // segmento 03 sem executivo: quantidades do projeto básico (contadas na planta; só consulta, não se lança nelas,
  // porque o executivo vai trocar os tipos de peça)
  const basicas = () => { const m = new Map();
    for (const p of window.PLANTA?.pecas || []) if (p.basico && segOk(p.seg)) { const k = `${p.seg}|${p.tipo}`;
      m.set(k, { seg: p.seg, tipo: p.tipo, fase: p.fase, familia: p.familia, qtd: (m.get(k)?.qtd || 0) + 1 }); }
    return [...m.values()].sort((a, b) => a.fase.localeCompare(b.fase) || a.tipo.localeCompare(b.tipo, "pt", { numeric: true })); };
  /* ---------- painel ---------- */
  function grupo(el, opcoes, chave) {
    el.innerHTML = opcoes.map(([v, n]) => `<button data-v="${v}"${filtro[chave] === v ? ' class="on"' : ""}>${n}</button>`).join("");
    el.onclick = (ev) => { const b = ev.target.closest("button"); if (!b) return; filtro[chave] = b.dataset.v; render(); };
  }
  function renderPainel() {
    grupo($("#p-area"), Object.entries(AREA_NOME), "area");
    grupo($("#p-fam"), [["", "Todas as peças"], ...FAMS.map((f) => [f, PLURAL[f]])], "fam");
    // segmentos: cada botão liga/desliga; nenhum = todos; fora da área escolhida fica desativado
    filtro.segs = filtro.segs.filter((sg) => !filtro.area || AREA[filtro.area](sg));
    $("#p-seg").innerHTML = `<button data-v=""${filtro.segs.length ? "" : ' class="on"'}>Todos</button>` + SEGS.map((sg) =>
      `<button data-v="${sg}"${filtro.segs.includes(sg) ? ' class="on"' : ""}${filtro.area && !AREA[filtro.area](sg) ? " disabled" : ""}>${sg}</button>`).join("");
    $("#p-seg").onclick = (ev) => { const b = ev.target.closest("button"); if (!b || b.disabled) return; const v = b.dataset.v;
      filtro.segs = !v ? [] : filtro.segs.includes(v) ? filtro.segs.filter((x) => x !== v) : [...filtro.segs, v].sort((a, c) => ORDEM_SEG.indexOf(a) - ORDEM_SEG.indexOf(c)); render(); };
    const F = feitas(), M = montadas();
    const ls = [...LINHAS.values()].filter((l) => segOk(l.seg) && (!filtro.fam || l.familia === filtro.fam)).sort(ordemLinha);
    const soma = (f) => ls.reduce((s, l) => s + f(l), 0);
    const tot = soma((l) => l.qtd), conc = soma((l) => Math.min(F[l.k] || 0, l.qtd));
    const pTot = soma((l) => l.qtd * (l.peso || 0)), pConc = soma((l) => Math.min(F[l.k] || 0, l.qtd) * (l.peso || 0));
    const vTot = soma((l) => l.qtd * (l.volume || 0)), vConc = soma((l) => Math.min(F[l.k] || 0, l.qtd) * (l.volume || 0));
    const desde = new Date(new Date(hoje()) - 6 * 864e5).toISOString().slice(0, 10), chaves = new Set(ls.map((l) => l.k));
    const sem = Object.values(itens).filter((i) => i.data >= desde && chaves.has(`${i.seg}|${i.tipo}`));
    const semN = sem.reduce((s, i) => s + (+i.qtd || 0), 0), semP = sem.reduce((s, i) => s + (+i.qtd || 0) * (P.tipos[i.tipo]?.peso || 0), 0);
    const nBas = basicas().filter((b) => !filtro.fam || b.familia === filtro.fam).reduce((t, b) => t + b.qtd, 0);
    $("#kpis").innerHTML = [
      ["Peças concretadas", `${fmt(conc)} / ${fmt(tot + nBas)}`, nBas ? `${tot ? `${fmt(tot)} do executivo + ` : ""}${fmt(nBas)} do projeto básico (segmento 03)` : `${fmt(pct(conc, tot), 1)}% das peças do projeto`],
      ["Peso concretado", `${fmt(pConc)} t`, `${fmt(pct(pConc, pTot), 1)}% de ${fmt(pTot)} t`],
      ["Peças montadas", `${fmt(soma((l) => Math.min(M[l.k] || 0, l.qtd)))} / ${fmt(tot)}`, `${fmt(soma((l) => Math.max(0, Math.min(F[l.k] || 0, l.qtd) - (M[l.k] || 0))))} em estoque · ${fmt(vConc)} m³ concretados`],
      ["Últimos 7 dias", `${fmt(semN)} peças`, `${fmt(semP, 1)} t concretadas`],
    ].map(([l, v, s]) => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="l">${s}</div></div>`).join("");

    const semPeso = Object.entries(P.tipos).filter(([, t]) => t.peso == null).map(([k]) => k);
    // o que impede fabricar, por desenho (rejeitado ou pendente), nos tipos do recorte
    const bloq = new Map();
    for (const [k, v] of Object.entries(PL?.liberacao || {})) { const [sg, tp] = k.split("|"); if (!segOk(sg) || (filtro.fam && famDe(tp) !== filtro.fam)) continue;
      for (const d of v.docs) if (d.situacao === "REJEITADO" || d.situacao === "PENDENTE") { const c = `${d.papel} ${d.dwg}`;
        if (!bloq.has(c)) bloq.set(c, { d, tipos: new Set() }); bloq.get(c).tipos.add(`${tp} (${sg})`); } }
    const av = [
      ...[...bloq.values()].sort((a, b) => (a.d.situacao === "REJEITADO" ? 0 : 1) - (b.d.situacao === "REJEITADO" ? 0 : 1))
        .map(({ d, tipos }) => `<b>${d.situacao === "REJEITADO" ? "Rejeitado" : "Pendente"}:</b> ${esc(d.papel.toLowerCase())} ${esc(d.dwg)}${d.wos === "NAP" ? " (Wosniak não aprovou)" : ""} · ${esc([...tipos].slice(0, 12).join(", "))}${tipos.size > 12 ? ` e mais ${tipos.size - 12}` : ""}.`),
      ...P.pendentes.map((p) => `${esc(p)}.`),
      ...P.divergencias.map((d) => `${esc(d.tipo)} no segmento ${esc(d.seg)}: o arranjo diz <b>${d.arranjo}</b> e o desenho de forma (${esc(d.desenhoForma)}) diz ${d.forma}. Vale o arranjo.`),
      semPeso.length ? `Sem desenho de forma na pasta (peso e volume fora da soma): ${semPeso.map(esc).join(", ")}.` : "",
    ].filter(Boolean);
    $("#avisos").innerHTML = av.length ? `<div class="info"><b>Projeto</b> (gerado em ${dataBR(P.gerado)} dos desenhos ${esc([...new Set(P.quantidades.map((q) => q.desenho))].join(", "))}):<ul style="margin:4px 0 0;padding-left:18px">${av.map((a) => `<li>${a}</li>`).join("")}</ul></div>` : "";

    // por segmento × família
    const cel = (a, b) => (b ? `<td class="num cel-bar">${fmt(a)} / ${fmt(b)}<div class="bar"><i style="width:${pct(a, b)}%;background:var(--ok)"></i></div></td>` : `<td class="num muted">—</td>`);
    const todas = [...LINHAS.values()];
    const linhaSeg = (seg) => {
      const d = FAMS.map((f) => todas.filter((l) => l.seg === seg && l.familia === f));
      const c = (arr) => arr.reduce((s, l) => s + Math.min(F[l.k] || 0, l.qtd), 0), t = (arr) => arr.reduce((s, l) => s + l.qtd, 0);
      const all = d.flat();
      if (!t(all)) { const b = basicas().filter((x) => x.seg === seg), q = (f) => b.filter((x) => !f || x.familia === f).reduce((s, x) => s + x.qtd, 0);
        return `<tr class="zero"><td><b>${seg}</b> <span class="pill todo">${b.length ? "só projeto básico" : "projeto não emitido"}</span></td>${FAMS.map((f) => b.length ? `<td class="num muted">${fmt(q(f))} no básico</td>` : '<td class="num muted">—</td>').join("")}<td class="num muted">${b.length ? fmt(q()) + " no básico" : "—"}</td></tr>`; }
      return `<tr><td><b>${seg}</b></td>${d.map((arr) => cel(c(arr), t(arr))).join("")}${cel(c(all), t(all))}</tr>`;
    };
    $("#t-resumo").innerHTML = `<table><thead><tr><th>Segmento</th>${FAMS.map((f) => `<th class="num">${PLURAL[f]}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>${SEGS.filter(segOk).map(linhaSeg).join("")}</tbody></table>`;

    // por tipo
    $("#t-tipos").innerHTML = `<thead><tr><th>Seg.</th><th>Fase</th><th>Tipo</th><th>Família</th><th class="num">Peso un. (t)</th><th class="num">Projeto</th><th class="num">Concretadas</th><th class="num">Faltam</th><th></th><th class="num">Montadas</th><th class="num">Estoque</th><th>Arranjo</th><th>Forma</th><th class="so-lanca"></th></tr></thead><tbody>`
      + ls.map((l) => {
        const c = F[l.k] || 0, f = l.qtd - c;
        return `<tr><td>${l.seg}</td><td>${esc(l.fase)}</td><td><b>${esc(l.tipo)}</b></td><td>${NOME_FAM[l.familia] || l.familia}</td><td class="num">${fmt(l.peso, 2)}</td><td class="num">${fmt(l.qtd)}</td>
          <td class="num">${fmt(c)}</td><td class="num">${f < 0 ? `<span class="pill bad" title="Mais lançamentos do que o projeto">${fmt(f)}</span>` : fmt(f)}</td>
          <td class="cel-bar"><div class="bar"><i style="width:${Math.min(100, pct(c, l.qtd))}%;background:var(--ok)"></i></div></td>
          <td class="num">${fmt(M[l.k] || 0)}</td><td class="num">${fmt(Math.max(0, c - (M[l.k] || 0)))}</td>
          <td class="muted">${esc(l.desenho)}</td><td class="muted">${esc(l.forma || "—")}</td>
          <td class="so-lanca">${f > 0 ? `<button class="btn sec sm" data-lancar="${esc(l.k)}">Lançar</button>` : ""}</td></tr>`;
      }).join("") + basicas().filter((b) => !filtro.fam || b.familia === filtro.fam).map((b) => `<tr class="muted"><td>${b.seg}</td><td>${esc(b.fase)}</td><td><b>${esc(b.tipo)}</b></td><td>${NOME_FAM[b.familia]}</td>
          <td class="num">—</td><td class="num">${fmt(b.qtd)}</td><td class="num">—</td><td class="num">—</td><td></td><td></td><td></td><td colspan="2">projeto básico (BSC-ARJ), executivo não emitido</td><td class="so-lanca"></td></tr>`).join("") + "</tbody>";
  }
  /* ---------- planta ---------- */
  // Contorno de cada peça tirado dos DWGs de arranjo (window.PLANTA, ferramentas/gerar_planta.py), em metros.
  // A fabricação é por contagem: a cor diz quanto do TIPO já foi concretado no segmento, não qual peça.
  const PL = window.PLANTA, svgNS = "http://www.w3.org/2000/svg";
  const MP = { vb: null, base: null, chave: "", recorte: null };
  const famP = (p) => p.familia || famDe(p.tipo);   // peça do básico (03) traz a família; as do executivo, pelo tipo
  const famDe = (tipo) => P.tipos[tipo]?.familia || (+tipo.match(/\d+/)[0] < 100 ? "Capitel" : +tipo.match(/\d+/)[0] < 200 ? "Viga" : "Laje");
  const COR_FAM = { Capitel: "#e7d7bb", Viga: "#d3deec", Laje: "#e4e8ed" };
  // margens em volta das peças (a mesma conta da planta das estacas: espaço para as bolhas da malha e os nomes)
  const caixaRecorte = (ext, temMalha) => { const mL = temMalha ? 16 : 8, mT = temMalha ? 22 : 12, mR = 8, mB = 14;
    return { x: ext.x0 - mL, y: ext.y0 - mT, w: Math.max(40, ext.x1 - ext.x0 + mL + mR), h: Math.max(30, ext.y1 - ext.y0 + mT + mB) }; };
  const NOMES_SEG = { "01A": "SEGMENTO 01A", "01B": "SEGMENTO 01B", "02": "SEGMENTO 02", "03": "SEGMENTO 03", "04": "EXPANSÃO DA LAJE (SEG. 04)" };
  // Paletas da planta: no Painel as cores vêm do tema (--pl-* em css/app.css); no Relatório (folha 16:9, PNG/PDF)
  // a paleta é fixa e clara, porque a imagem não enxerga o tema. Estilo sempre inline: o PNG não lê o CSS da página.
  const PAL_CLARO = { malha: "#9aa7bb", rotFundo: "#ffffff", rotLinha: "#55627a", tinta: "#2b3647", nomeSeg: "#0b1d51", nomeExp: "#7a5d22",
    arr: "#fff0c2", cura: "#bfe3cc", naoIni: "#c5ccd6", fundo: "#7d8796", bloco: "#3b7dd8", blocoTxt: "#2c5fa8" };
  const PAL_TEMA = { ...Object.fromEntries(Object.keys(PAL_CLARO).map((k) => [k, `var(--pl-${k})`])), fundo: "var(--muted)" };
  const MOLDADO = "#a3abb5";
  // cores "por projeto": situação de cada desenho de arranjo na Lista de Documentos (gerada em planta.js)
  // (controle de projetos da engenharia: análise Planave e Wosniak, gerado em planta.js)
  const SIT = { LIBERADO: { cor: "#8fd1a4", nome: "Liberado para construção" }, "SEM OBJEÇÕES": { cor: "#cfe6a0", nome: "Sem objeções, falta emitir para construção" },
    "EM ANÁLISE": { cor: "#f3d27a", nome: "Em análise" }, REJEITADO: { cor: "#f0a8a0", nome: "Rejeitado, em revisão" },
    "BÁSICO": { cor: "#c9b8e8", nome: "Só projeto básico" }, PENDENTE: { cor: "#d9dde3", nome: "Executivo pendente" } };
  // situação para fabricar de cada segmento|tipo: a PIOR entre arranjo, forma e armadura (ferramentas/gerar_planta.py)
  const liberacaoDe = (p) => p.basico ? { sit: "BÁSICO", docs: [] } : (PL.liberacao || {})[`${p.seg}|${p.tipo}`] || { sit: "PENDENTE", docs: [] };
  const docTxt = (d) => `${d.papel} ${d.dwg}${d.rev ? " rev. " + d.rev : ""}: ${(SIT[d.situacao]?.nome || d.situacao).toLowerCase()}${d.pln ? ` (Planave ${d.pln.toLowerCase()}${d.data ? " " + d.data : ""}; Wosniak ${d.wos})` : ""}`;
  // desenho da planta (peças, concreto in loco, malha, nomes, cais e estacas) no recorte op.segOk/op.fam;
  // F: concretadas por segmento|tipo; op.ate: montagens só até a data (relatório). Devolve o miolo do SVG e a extensão das peças, ou null se nada no recorte.
  function desenhoPlanta(pal, F, op) {
    const segOk = op.segOk;
    // capitéis e vigas por baixo, lajes por cima (semitransparentes): juntas formam a laje pronta
    const ps = PL.pecas.filter((p) => segOk(p.seg) && (!op.fam || famP(p) === op.fam))
      .sort((a, b) => FAMS.indexOf(famP(a)) - FAMS.indexOf(famP(b)));
    const ests = PL.estacas.filter((e) => segOk(e[0]));
    // extensão do recorte: as peças; segmento sem projeto emitido (03): as estacas
    const pts = ps.length ? ps.flatMap((p) => p.pts) : ests.map((e) => [e[3], e[4]]);
    if (!pts.length) return null;
    const ext = { x0: Math.min(...pts.map((q) => q[0])), x1: Math.max(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), y1: Math.max(...pts.map((q) => q[1])) };
    const f = (n) => (+n).toFixed(2);
    let o = "";
    // cais e terminal existente (js/dados/fundo.js, o mesmo fundo da planta das estacas), UTM -> planta por matriz
    const FC = window.FUNDO_CAIS;
    if (FC && op.cais) {
      const c = Math.cos(PL.ang), s = Math.sin(PL.ang), dx = FC.E0 - PL.origem[0], dy = FC.N0 - PL.origem[1];
      const m = [c, s, s, -c, c * dx + s * dy, s * dx - c * dy].map((v) => +v.toFixed(6)).join(" ");
      // cais existente preenchido (faces do próprio fundo, geradas em ferramentas/gerar_planta.py): a laje encosta nele
      o += `<g pointer-events="none">${(PL.existente || []).map((r) => `<polygon points="${r.map((q) => q.join(",")).join(" ")}" style="fill:${pal.fundo}" fill-opacity="0.22"/>`).join("")}</g>`;
      o += `<g transform="matrix(${m})" pointer-events="none"><path d="${FC.d}" style="fill:none;stroke:${pal.fundo}" stroke-width="0.6" opacity="0.45" vector-effect="non-scaling-stroke"/>${FC.pen ? `<path d="${FC.pen}" style="fill:none;stroke:${pal.fundo}" stroke-width="0.5" opacity="0.25" vector-effect="non-scaling-stroke"/>` : ""}</g>`;
    }
    // concreto in loco: cada pedaço já vem com o segmento das peças em volta
    if (!op.fam) o += `<g pointer-events="none">${(PL.moldado || []).filter((m) => segOk(m.seg)).map((m) => `<polygon points="${m.pts.map((q) => q.join(",")).join(" ")}" style="fill:${MOLDADO};stroke:${pal.tinta}" stroke-width="0.08"/>`).join("")}</g>`;
    if (op.estacas) o += `<g pointer-events="none">${ests.map((e) => `<circle cx="${e[3]}" cy="${e[4]}" r="${e[2] === "R" ? 0.2 : 0.35}" style="fill:${pal.naoIni}"/>`).join("")}</g>`;
    // blocos das estacas raiz (B1 a B9, DWG-00046): o mesmo desenho da planta das estacas, paralelogramo com topo e
    // base na direção das linhas da malha e laterais na diagonal das estacas, 1 m além delas
    if (op.estacas) {
      const bl = {};
      for (const e of ests) if (e[2] === "R") (bl[`${e[0]}|${e[1].split("-")[0]}`] ||= []).push({ a: e[3], b: e[4] });
      o += '<g pointer-events="none">' + Object.entries(bl).map(([kb, pts]) => {
        const n = pts.length, ma = pts.reduce((t, q) => t + q.a, 0) / n, mb = pts.reduce((t, q) => t + q.b, 0) / n,
          sbb = pts.reduce((t, q) => t + (q.b - mb) ** 2, 0), k = sbb ? pts.reduce((t, q) => t + (q.b - mb) * (q.a - ma), 0) / sbb : 0,
          u = pts.map((q) => q.a - k * q.b), u0 = Math.min(...u) - 1, u1 = Math.max(...u) + 1,
          y0 = Math.min(...pts.map((q) => q.b)) - 1, y1 = Math.max(...pts.map((q) => q.b)) + 1, ym = (y0 + y1) / 2;
        const cantos = [[u0 + k * y0, y0], [u1 + k * y0, y0], [u1 + k * y1, y1], [u0 + k * y1, y1]];
        return `<polygon points="${cantos.map((q) => q.map(f).join(",")).join(" ")}" stroke-linejoin="round" style="fill:none;stroke:${pal.bloco}" stroke-width="0.2" stroke-dasharray="0.6 0.4"/>`
          + `<text x="${f(u1 + k * ym + 0.6)}" y="${f(ym)}" font-size="1.5" font-weight="700" dominant-baseline="middle" style="fill:${pal.blocoTxt}">${esc(kb.split("|")[1])}</text>`;
      }).join("") + "</g>";
    }
    // segmentos fora do filtro ficam ao fundo, bem claros: peça de junta (PM-222 do 04 sobre a cortina do 01A/01B) não fica solta
    const fora = PL.pecas.filter((p) => !segOk(p.seg) && (!op.fam || famP(p) === op.fam));
    if (fora.length < PL.pecas.length) o += `<g pointer-events="none" opacity="0.28" style="stroke:${pal.tinta}" stroke-width="0.05">`
      + (op.fam ? "" : (PL.moldado || []).filter((m) => !segOk(m.seg)).map((m) => `<polygon points="${m.pts.map((q) => q.join(",")).join(" ")}" style="fill:${MOLDADO}"/>`).join(""))
      + fora.map((p) => `<polygon points="${p.pts.map((q) => q.join(",")).join(" ")}" style="fill:${COR_FAM[famP(p)]}"/>`).join("") + "</g>";
    o += `<g class="pl-pecas" style="stroke:${pal.tinta}" stroke-width="0.07">` + ps.map((p) => {
      const l = LINHAS.get(`${p.seg}|${p.tipo}`), n = l?.qtd || 0, c = Math.min(F[`${p.seg}|${p.tipo}`] || 0, n), lb = liberacaoDe(p);
      const cor = op.cores === "projeto" ? SIT[lb.sit]?.cor || SIT.PENDENTE.cor : mont[p.id] && (!op.ate || mont[p.id].data <= op.ate) ? MONT : n && c >= n ? pal.cura : c ? pal.arr : COR_FAM[famP(p)];
      const tit = p.basico ? `${p.tipo} · ${esc(p.fase)} · projeto básico (${esc((PL.projetos || []).find((q) => q.seg === p.seg && q.fase === p.fase)?.dwg || "BSC-ARJ")}), executivo ainda não emitido` : `${p.id} · ${esc(p.fase)} · ${fmt(c)} de ${fmt(n)} ${esc(p.tipo)} concretadas no ${p.seg}`;
      return `<polygon data-id="${p.id}"${famP(p) === "Laje" ? ' fill-opacity=".72"' : ""}${p.basico && op.cores !== "projeto" ? ' stroke-dasharray="0.3 0.2"' : ""} points="${p.pts.map((q) => q.join(",")).join(" ")}" style="fill:${cor}"><title>${tit}&#10;Para fabricar: ${esc(SIT[lb.sit]?.nome || lb.sit)}${lb.docs.map((d) => "&#10;· " + esc(docTxt(d))).join("")}</title></polygon>`;
    }).join("") + "</g>";
    // malha como na planta das estacas: cada eixo vai do topo do recorte até a última estaca dele (cada linha, da
    // esquerda até a última estaca dela); bolhas alinhadas numa faixa só (números no topo, letras à esquerda)
    if (op.malha) {
      const ate = { n: new Map(), l: new Map() }, mais = (m, k, v) => m.set(k, Math.max(m.get(k) ?? -Infinity, v));
      for (const e of ests) { const m = /^(-?\d+)-([A-Z])(\d?)$/.exec(e[1]); if (!m) continue;
        mais(ate.l, m[2], e[3]); if (!m[3]) mais(ate.n, m[1], e[4]); }   // 0-C1 (01A) sai do cruzamento: não estica o eixo
      const linha = (x1, y1, x2, y2) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" style="fill:none;stroke:${pal.malha}" stroke-width="0.18" stroke-dasharray="1.6 0.8 0.3 0.8"/>`;
      const bolha = (x, y, t) => `<circle cx="${f(x)}" cy="${f(y)}" r="1.9" style="fill:${pal.rotFundo};stroke:${pal.rotLinha}" stroke-width="0.22"/><text x="${f(x)}" y="${f(y + 0.75)}" font-size="2.1" text-anchor="middle" style="fill:${pal.tinta}">${esc(t)}</text>`;
      o += '<g pointer-events="none">';
      for (const [t, nome, x1, y1] of PL.eixos) {
        if (t === "n") { if (!ate.n.has(nome) && (x1 < ext.x0 - 1 || x1 > ext.x1 + 1)) continue;
          o += linha(x1, ext.y0 - 4.5, x1, (ate.n.has(nome) ? Math.max(ate.n.get(nome), ext.y0) : ext.y1) + 3) + bolha(x1, ext.y0 - 6.9, nome); }
        else { if (!ate.l.has(nome) || y1 < ext.y0 - 1 || y1 > ext.y1 + 1) continue;
          o += linha(ext.x0 - 5.5, y1, Math.min(ate.l.get(nome), ext.x1) + 3, y1) + bolha(ext.x0 - 7.9, y1, nome); }
      }
      o += "</g>";
    }
    // nomes dos segmentos: em cima, no meio de cada um; a expansão (04), embaixo dela
    const segs = [...new Set(ps.length ? ps.map((p) => p.seg) : ests.map((e) => e[0]))];
    o += '<g pointer-events="none">' + segs.map((sg) => { const q = ps.length ? ps.filter((p) => p.seg === sg).flatMap((p) => p.pts) : ests.filter((e) => e[0] === sg).map((e) => [e[3], e[4]]);
      const x = (Math.min(...q.map((a) => a[0])) + Math.max(...q.map((a) => a[0]))) / 2, exp = sg === "04" && segs.length > 1;
      const y = exp ? Math.max(...q.map((a) => a[1])) + 8 : ext.y0 - (op.malha ? 15.5 : 6);
      return `<text x="${f(x)}" y="${f(y)}" font-size="2.8" font-weight="700" text-anchor="middle" letter-spacing="0.3" style="fill:${sg === "04" ? pal.nomeExp : pal.nomeSeg}">${esc(NOMES_SEG[sg] || sg)}</text>`; }).join("") + "</g>";
    return { o, ext, n: ps.length };
  }
  // desenhos de cada situação, para a legenda: "(DWG-00018 rev. A, ...)"
  // tipos de cada situação no recorte, para o title da legenda
  const legProj = (k) => [...new Set(PL.pecas.filter((p) => segOk(p.seg) && (!filtro.fam || famP(p) === filtro.fam) && liberacaoDe(p).sit === k).map((p) => `${p.seg} ${p.tipo}`))].join(", ");
  function renderPlanta() {
    if (!PL) return;
    const temMalha = $("#pl-malha").checked;
    const cores = $("#pl-cores").value;
    const d = desenhoPlanta(PAL_TEMA, feitas(), { id: "pl", segOk, fam: filtro.fam, malha: temMalha, cais: $("#pl-cais").checked, estacas: $("#pl-estacas").checked, cores });
    if (!d) { $("#mapa-svg").innerHTML = '<div class="muted" style="height:clamp(340px,48vh,580px);display:flex;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:6px">Nada no recorte selecionado.</div>'; MP.recorte = null; return; }
    MP.recorte = caixaRecorte(d.ext, temMalha);
    const vb = MP.vb || MP.recorte;
    $("#mapa-svg").innerHTML = `<svg id="planta" tabindex="0" data-setas="polygon[data-id]" aria-label="Planta das peças: setas andam entre as peças, Enter abre" xmlns="${svgNS}" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" font-family="Segoe UI,Arial,sans-serif" preserveAspectRatio="xMidYMid meet">${d.o}</svg>`;
    const nb = PL.pecas.filter((p) => p.basico && segOk(p.seg) && (!filtro.fam || famP(p) === filtro.fam)).length;
    $("#pl-leg").innerHTML = (cores === "projeto"
      ? Object.entries(SIT).filter(([k]) => legProj(k)).map(([k, v]) => `<i style="background:${v.cor}" title="${esc(legProj(k))}"></i><span title="${esc(legProj(k))}">${v.nome}</span>`).join(" ") + " · "
      : `${filtro.fam ? "" : `<i style="background:${COR_FAM.Capitel}"></i>Capitel <i style="background:${COR_FAM.Viga}"></i>Viga <i style="background:${COR_FAM.Laje}"></i>Pré-laje · `}`
        + `<i style="background:var(--pl-arr)"></i>tipo em concretagem <i style="background:var(--pl-cura)"></i>tipo todo concretado <i style="background:${MONT}"></i>peça montada · `)
      + `${filtro.fam ? "" : `<i style="background:${MOLDADO}"></i>concreto in loco · `}`
      + `${$("#pl-cais").checked ? '<i style="background:var(--muted);opacity:.4"></i>cais existente · ' : ""}`
      + `${fmt(d.n - nb)} peças${nb ? ` + ${fmt(nb)} do básico (tracejadas)` : ""}`
      + (Object.keys(PL.diferencas).length ? ` · desenho × tabela: ${Object.entries(PL.diferencas).map(([k, [a, b]]) => `${esc(k)} ${a}/${b}`).join(", ")}` : "");
    enquadrar(false);
    ligarGestos($("#planta"));
  }
  // Ajusta a caixa do recorte à proporção do quadro (altura fixa), centralizada. Recorte novo (filtro): enquadra de
  // novo; só mudou o tamanho do quadro: mantém o centro e o zoom relativo (como na planta das estacas)
  function enquadrar(forcar) {
    const svg = $("#planta"), r = MP.recorte; if (!svg || !r) return;
    const box = svg.getBoundingClientRect(), ar = box.width > 0 && box.height > 0 ? box.width / box.height : 3;
    let { x, y, w, h } = r;
    if (w / h < ar) { const nw = h * ar; x -= (nw - w) / 2; w = nw; } else { const nh = w / ar; y -= (nh - h) / 2; h = nh; }
    const base = { x, y, w, h }, rec = JSON.stringify(r), chave = rec + "|" + ar.toFixed(3);
    if (forcar || !MP.vb || MP.chave !== chave) {
      if (!forcar && MP.vb && MP.base && MP.chave.split("|")[0] === rec) { const z = MP.vb.w / MP.base.w, cx = MP.vb.x + MP.vb.w / 2, cy = MP.vb.y + MP.vb.h / 2;
        MP.vb = { w: base.w * z, h: base.h * z, x: cx - base.w * z / 2, y: cy - base.h * z / 2 }; }
      else MP.vb = { ...base };
      MP.chave = chave;
    }
    MP.base = base;
    svg.setAttribute("viewBox", `${MP.vb.x} ${MP.vb.y} ${MP.vb.w} ${MP.vb.h}`);
  }
  function ligarGestos(svg) {
    const aplica = () => svg.setAttribute("viewBox", `${MP.vb.x} ${MP.vb.y} ${MP.vb.w} ${MP.vb.h}`);
    const ponto = (cx, cy, v) => { const r = svg.getBoundingClientRect(), k = Math.max(v.w / r.width, v.h / r.height);
      const ox = (r.width - v.w / k) / 2, oy = (r.height - v.h / k) / 2;
      return { x: v.x + (cx - r.left - ox) * k, y: v.y + (cy - r.top - oy) * k, k, ox, oy, r }; };
    const limita = (w) => Math.min(MP.base.w * 1.2, Math.max(MP.base.w / 40, w));
    svg.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const v = MP.vb, p = ponto(ev.clientX, ev.clientY, v), w = limita(v.w * (ev.deltaY < 0 ? 0.8 : 1.25)), h = w * (v.h / v.w);
      MP.vb = { x: p.x - (p.x - v.x) * (w / v.w), y: p.y - (p.y - v.y) * (h / v.h), w, h }; aplica();
    }, { passive: false });
    const dedos = new Map(); let arr = null, pin = null;
    const meio = () => { const [a, b] = [...dedos.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    svg.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      ev.preventDefault(); dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (dedos.size === 1) { arr = { x: ev.clientX, y: ev.clientY, vb: { ...MP.vb }, k: ponto(ev.clientX, ev.clientY, MP.vb).k, moveu: false }; return; }
      arr = null; const m = meio(); pin = { d0: m.d, v0: { ...MP.vb }, p: ponto(m.x, m.y, MP.vb) };
      for (const id of dedos.keys()) try { svg.setPointerCapture(id); } catch (e) {}
    });
    svg.addEventListener("pointermove", (ev) => {
      if (!dedos.has(ev.pointerId)) return;
      dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pin) { if (dedos.size < 2) return;
        const m = meio(), v0 = pin.v0, w = limita(v0.w * pin.d0 / m.d), h = w * (v0.h / v0.w), k = pin.p.k * w / v0.w;
        MP.vb = { x: pin.p.x - (m.x - pin.p.r.left - pin.p.ox) * k, y: pin.p.y - (m.y - pin.p.r.top - pin.p.oy) * k, w, h }; aplica(); return; }
      if (!arr) return; const dx = ev.clientX - arr.x, dy = ev.clientY - arr.y;
      if (!arr.moveu && Math.hypot(dx, dy) < (ev.pointerType === "mouse" ? 4 : 8)) return;
      if (!arr.moveu) { arr.moveu = true; try { svg.setPointerCapture(ev.pointerId); } catch (e) {} svg.classList.add("arrastando"); }
      MP.vb = { ...arr.vb, x: arr.vb.x - dx * arr.k, y: arr.vb.y - dy * arr.k }; aplica();
    });
    const solta = (ev, toque) => {
      dedos.delete(ev.pointerId);
      if (pin) { if (!dedos.size) pin = null; arr = null; return; }
      if (toque && arr && !arr.moveu) { const g = ev.target.closest("polygon[data-id]"); if (g) VX.abrir(g.dataset.id); }
      arr = null; svg.classList.remove("arrastando");
    };
    svg.addEventListener("pointerup", (ev) => solta(ev, true));
    svg.addEventListener("pointercancel", (ev) => solta(ev, false));
    svg.addEventListener("click", (ev) => { const g = !ev.detail && ev.target.closest("polygon[data-id]"); if (g) VX.abrir(g.dataset.id); });   // detail 0: veio do teclado
  }
  if (PL) {
    $("#pl-estacas").onchange = $("#pl-malha").onchange = $("#pl-cais").onchange = $("#pl-cores").onchange = renderPlanta;
    $("#pl-tudo").onclick = () => enquadrar(true);
    // quadro mudou de tamanho (janela, celular girado, volta da aba Lançamentos): reenquadra mantendo o zoom
    if (window.ResizeObserver) new ResizeObserver(() => enquadrar(false)).observe($("#mapa-svg"));
    else window.addEventListener("resize", () => enquadrar(false));
  } else $("#planta-card").hidden = true;

  // por que está excluindo ou desfazendo (fica no histórico); null = desistiu
  const pedirMotivo = (pergunta) => {
    const m = prompt(`${pergunta}\n\nEscreva o motivo (fica no histórico), ex.: lancei no tipo errado.`);
    if (m == null) return null;
    if (m.trim().length < 5) { toast("Escreva o motivo com pelo menos 5 letras."); return null; }
    return m.trim().slice(0, 300);
  };
  // botões Hoje e Ontem ao lado de um campo de data
  const chipsData = (inp) => {
    if (inp.dataset.chips) return; inp.dataset.chips = "1";
    const w = document.createElement("span"); w.className = "chips-data";
    w.innerHTML = `<button type="button" class="btn sec sm" data-d="0">Hoje</button><button type="button" class="btn sec sm" data-d="-1">Ontem</button>`;
    w.onclick = (ev) => { const b = ev.target.closest("button"); if (!b) return; inp.value = somaDias(hoje(), +b.dataset.d); inp.dispatchEvent(new Event("change")); };
    inp.insertAdjacentElement("afterend", w);
  };

  /* ===================== VISTA EXPLODIDA DA PEÇA ===================== */
  // Clique numa peça da planta: a peça e o que está em volta dela (estacas, capitéis, vigas, pré-lajes) em 3D,
  // separados por camada, e a ficha com os projetos. Espessuras: volume do desenho de forma / área da peça na planta.
  const area = (pts) => Math.abs(pts.reduce((a, q, i) => { const r = pts[(i + 1) % pts.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
  const caixa = (pts) => { const u = pts.map((q) => q[0]), v = pts.map((q) => q[1]); return { u0: Math.min(...u), u1: Math.max(...u), v0: Math.min(...v), v1: Math.max(...v) }; };
  const ESP_PADRAO = { Capitel: 1.0, Viga: 0.8, Laje: 0.3 };
  const espessura = (p) => { const vol = P.tipos[p.tipo]?.volume, a = area(p.pts); return vol && a > 0.2 ? Math.min(2, Math.max(0.12, vol / a)) : ESP_PADRAO[famP(p)]; };
  const COR3 = { Capitel: 0xc9a66b, Viga: 0x7f9cc4, Laje: 0xaab4c0, Estaca: 0x6c7684, sel: 0x1f6feb };
  const VX = {
    r: null, t: 1, alvo: 1,
    abrir(id) {
      const p = PL.pecas.find((x) => x.id === id); if (!p) return;
      const lb = liberacaoDe(p), F = feitas(), k = `${p.seg}|${p.tipo}`, l = LINHAS.get(k), n = l?.qtd || 0, c = Math.min(F[k] || 0, n);
      const t = P.tipos[p.tipo] || {}, cx = caixa(p.pts), dim = [cx.u1 - cx.u0, cx.v1 - cx.v0].sort((a, b) => b - a);
      const pill = (sit) => `<span class="pill" style="background:${SIT[sit]?.cor || SIT.PENDENTE.cor};color:#1d2530">${esc(SIT[sit]?.nome || sit)}</span>`;
      const docs = p.basico ? (PL.projetos || []).filter((q) => q.seg === p.seg && q.fase === p.fase).map((q) => ({ ...q, papel: "Arranjo (básico)" })) : lb.docs;
      $("#dlg-t").innerHTML = `${esc(p.basico ? p.tipo : p.id)} <span class="muted" style="font-weight:400">· ${NOME_FAM[famP(p)]} · Segmento ${esc(p.seg)} · ${esc(p.fase)}</span>`;
      $("#dlg-b").innerHTML = `
        <div class="vx-topo"><span>Para fabricar ${pill(lb.sit)}</span>
          ${p.basico ? "<span>Projeto básico: o executivo ainda não foi emitido</span>" : `<span>Fabricação <b>${fmt(c)} de ${fmt(n)}</b> ${esc(p.tipo)} concretadas no ${esc(p.seg)}</span>`}
          ${p.basico ? "" : mont[p.id] ? `<span>Montagem <span class="pill ok">montada em ${dataBR(mont[p.id].data)}</span></span>` : "<span>Montagem <b>não montada</b></span>"}
          <span class="vx-acoes"><button type="button" class="btn sec sm" id="vx-exp">Montar</button></span></div>
        <div class="vx-wrap" id="vx-wrap"><div class="vx-msg" id="vx-msg">A vista 3D não carregou neste navegador.</div>
          <div class="vx-card" id="vx-card" hidden><b>${esc(p.tipo)}</b> · ${NOME_FAM[famP(p)]}<br>
            ${p.basico ? "Projeto básico, sem quadro de forma" : `Concreto <b>${fmt(t.volume, 2)} m³</b> · peso <b>${fmt(t.peso, 2)} t</b>${t.area ? `<br>Área de forma ${fmt(t.area, 2)} m²` : ""}`}
            <br>Em planta ${fmt(dim[0], 2)} × ${fmt(dim[1], 2)} m · espessura ≈ ${fmt(espessura(p), 2)} m
            <br>Segmento ${esc(p.seg)} · ${esc(p.fase)}${p.basico ? "" : ` · ${fmt(n)} iguais no segmento`}</div></div>
        <div class="muted" style="font-size:11px;margin:4px 0 10px">Arraste para girar · role ou use dois dedos para aproximar · toque na peça azul para ver os dados dela; vizinhas e estacas só para situar; camadas separadas para leitura, espessuras aproximadas (volume / área).</div>
        ${p.basico ? "" : this.htmlMontagem(p)}
        <h4 style="margin:6px 0">Projetos</h4>
        <div style="overflow:auto"><table class="vx-tab"><thead><tr><th>Desenho</th><th>Revisão</th><th>Situação</th><th>Planave</th><th>Wosniak</th></tr></thead><tbody>
        ${docs.map((d) => `<tr><td><b>${esc(d.papel)}</b> ${esc(d.dwg)}</td><td>${esc(d.rev || "–")}</td><td>${pill(d.situacao)}</td>
          <td>${d.pln ? esc(d.pln.toLowerCase()) + (d.data ? " · " + esc(d.data) : "") : "–"}</td><td>${esc(d.wos || "–")}</td></tr>`).join("") || '<tr><td colspan="5" class="muted">Sem desenho identificado</td></tr>'}
        </tbody></table></div>
        <div class="muted" style="font-size:11px;margin-top:8px">${p.basico ? "Dimensões do projeto básico" : `Peso ${fmt(t.peso, 2)} t · concreto ${fmt(t.volume, 2)} m³`} · em planta ${fmt(dim[0], 2)} × ${fmt(dim[1], 2)} m${t.forma ? " · quadro do desenho " + esc(t.forma) : ""}</div>`;
      if (!$("#dlg").open) $("#dlg").showModal();
      this.ligarMontagem(p);
      $("#vx-exp").onclick = () => { this.alvo = this.alvo ? 0 : 1; $("#vx-exp").textContent = this.alvo ? "Montar" : "Separar"; };
      this.montar(p);
    },
    // montagem: apoios (o que tem de estar pronto antes), estoque do tipo e lançar ou desfazer
    htmlMontagem(p) {
      const m = mont[p.id], k = `${p.seg}|${p.tipo}`, hj = hoje(), falta = faltaApoio(p, hj);
      const ap = (p.apoio || []).map((id) => { const ok = !falta.includes(id), d = id.includes("|") ? arras.get(id) : mont[id]?.data;
        return `<span class="pill ${ok ? "ok" : "todo"}" title="${ok ? (id.includes("|") ? "arrasada em " : "montada em ") + dataBR(d) : id.includes("|") ? "estaca ainda não arrasada" : "peça ainda não montada"}">${esc(nomeApoio(id))}</span>`; }).join(" ");
      const acima = PL.pecas.filter((q) => (q.apoio || []).includes(p.id) && mont[q.id]);
      return `<div class="vx-mont"><h4 style="margin:6px 0">Montagem</h4>
        <div class="muted" style="font-size:12px;margin-bottom:6px">Apoia em: ${ap || "nenhuma peça nem estaca"}</div>
        ${m ? `<div>Montada em <b>${dataBR(m.data)}</b> por ${esc(m.porNome || m.por || "—")}${acima.length ? ` · ${acima.length} peça(s) montada(s) em cima` : ""}
            ${PM.lanca && (PM.edicao || m.por === SES.email) ? ` <button type="button" class="btn danger sm" id="vx-desfaz">Desfazer montagem</button>` : ""}</div>`
          : PM.lanca && estoque(k, hj) <= 0 ? `<div class="muted">Sem ${esc(p.tipo)} em estoque para montar: concretadas ${fmt(concAte(k, hj))}, montadas ${fmt(montadas(hj)[k] || 0)}. Lance a concretagem antes.</div>`
          : PM.lanca ? `<div class="vx-lanca"><label>Data <input type="date" id="vx-data" value="${hj}" max="${hj}"></label>
            <button type="button" class="btn sm" id="vx-montar">Lançar montagem</button>
            <span class="muted" id="vx-est">Em estoque: ${fmt(Math.max(0, estoque(k, hj)))} ${esc(p.tipo)}</span></div>
            ${falta.length ? `<div class="aviso-mont">Falta antes: ${falta.slice(0, 6).map((id) => esc(nomeApoio(id))).join(", ")}${falta.length > 6 ? ` e mais ${falta.length - 6}` : ""}.</div>` : ""}`
          : `<div class="muted">Não montada.</div>`}</div>`;
    },
    ligarMontagem(p) {
      const k = `${p.seg}|${p.tipo}`, d = $("#vx-data");
      // data com estoque zerado (montagens depois dela ou concretagem posterior): o botão fica desligado
      if (d) { chipsData(d); d.onchange = () => { const e = estoque(k, d.value); $("#vx-est").textContent = `Em estoque em ${dataBR(d.value)}: ${fmt(Math.max(0, e))} ${p.tipo}`; $("#vx-montar").disabled = e <= 0; }; }
      const b = $("#vx-montar");
      if (b) b.onclick = async () => {
        const data = d.value;
        if (!data || data > hoje()) return toast("Informe uma data que não seja futura.");
        const falta = faltaApoio(p, data);
        if (falta.length) return toast(`Não dá para montar em ${dataBR(data)}: falta ${falta.slice(0, 4).map(nomeApoio).join(", ")}${falta.length > 4 ? "…" : ""}.`);
        const e = estoque(k, data);
        if (e <= 0) return toast(`Sem ${p.tipo} em estoque em ${dataBR(data)} (concretadas ${fmt(concAte(k, data))}, montadas ${fmt(montadas(data)[k] || 0)}).`);
        const novo = { id: p.id, seg: p.seg, tipo: p.tipo, data, por: SES.email || null, porNome: PM.autor.nome || null, criadoEm: new Date().toISOString() };
        b.disabled = true;
        try { await PM.gravar(p.id, novo, null, { qual: "montagem" }); mont = { ...mont, [p.id]: novo }; toast(`Montagem lançada: ${p.id}.`); render(); this.abrir(p.id); }
        catch (er) { console.error(er); toast(er.code === "permission-denied" ? "Sem permissão para lançar montagem." : "Não gravou: " + (er.message || er)); b.disabled = false; }
      };
      const x = $("#vx-desfaz");
      if (x) x.onclick = async () => {
        const acima = PL.pecas.filter((q) => (q.apoio || []).includes(p.id) && mont[q.id]);
        if (acima.length) return toast(`Desfaça antes a montagem de ${acima.slice(0, 3).map((q) => q.id).join(", ")}${acima.length > 3 ? "…" : ""}, que apoia nesta peça.`);
        const motivo = pedirMotivo(`Desfazer a montagem de ${p.id} (${dataBR(mont[p.id].data)})?`); if (!motivo) return;
        x.disabled = true;
        try { await PM.gravar(p.id, null, mont[p.id], { qual: "montagem", motivo }); const n = { ...mont }; delete n[p.id]; mont = n; toast("Montagem desfeita."); render(); this.abrir(p.id); }
        catch (er) { console.error(er); toast("Não desfez: " + (er.code || er.message || er)); x.disabled = false; }
      };
    },
    iniciar() {
      if (this.r !== null) return !!this.r;
      if (typeof THREE === "undefined" || !THREE.OrbitControls) return false;
      const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.sc = new THREE.Scene();
      this.sc.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.9));
      const dl = new THREE.DirectionalLight(0xffffff, 0.55); dl.position.set(30, 40, 50); this.sc.add(dl);
      this.cam = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
      this.ctl = new THREE.OrbitControls(this.cam, r.domElement);
      this.ctl.enableDamping = true; this.ctl.dampingFactor = 0.12; this.ctl.screenSpacePanning = true;
      this.g = new THREE.Group(); this.sc.add(this.g);
      new ResizeObserver(() => this.tamanho()).observe(r.domElement);
      let p0 = null;   // toque (sem arrastar) na peça selecionada mostra o cartão dela; as vizinhas não respondem
      r.domElement.addEventListener("pointerdown", (ev) => { p0 = { x: ev.clientX, y: ev.clientY }; });
      r.domElement.addEventListener("pointerup", (ev) => { if (p0 && Math.hypot(ev.clientX - p0.x, ev.clientY - p0.y) < 6) this.tocar(ev); p0 = null; });
      const loop = () => {
        requestAnimationFrame(loop);
        if (!$("#dlg").open || !r.domElement.isConnected) return;
        this.t += (this.alvo - this.t) * 0.12;
        for (const m of this.g.children) m.position.y = m.userData.py + m.userData.dy * this.t;
        this.ctl.update(); r.render(this.sc, this.cam);
      };
      loop();
      return true;
    },
    tamanho() {
      const c = this.r && this.r.domElement.parentElement; if (!c) return;
      const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
      this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    },
    tocar(ev) {
      const c = this.r.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera({ x: (ev.clientX - c.left) / c.width * 2 - 1, y: -(ev.clientY - c.top) / c.height * 2 + 1 }, this.cam);
      const hit = ray.intersectObjects(this.g.children).find((h) => h.object.userData.id === this.id), card = $("#vx-card");
      if (!hit) { card.hidden = true; return; }
      const w = $("#vx-wrap").getBoundingClientRect();
      card.hidden = false; card.style.left = Math.min(ev.clientX - w.left + 12, w.width - card.offsetWidth - 8) + "px"; card.style.top = Math.max(8, ev.clientY - w.top - card.offsetHeight - 12) + "px";
    },
    montar(p) {
      if (!this.iniciar()) {   // a biblioteca 3D ainda está baixando: refaz quando chegar, se a mesma ficha continuar aberta
        const msg = $("#vx-msg"), txt = msg.textContent;
        msg.style.display = "flex"; msg.textContent = "Carregando a vista 3D…";
        carregar3D().then(() => { if (msg.isConnected && $("#dlg").open) { msg.style.display = "none"; msg.textContent = txt; this.montar(p); } }, () => { msg.textContent = txt; });
        return;
      }
      $("#vx-wrap").appendChild(this.r.domElement);
      while (this.g.children.length) { const m = this.g.children.pop(); m.geometry.dispose(); m.material.dispose(); }
      this.id = p.id;
      // vizinhança: peças e estacas até 3 m além da peça
      const b = caixa(p.pts), M = 3, cu = (b.u0 + b.u1) / 2, cv = (b.v0 + b.v1) / 2;
      const perto = (q) => { const c = caixa(q.pts); return c.u1 > b.u0 - M && c.u0 < b.u1 + M && c.v1 > b.v0 - M && c.v0 < b.v1 + M; };
      const viz = PL.pecas.filter((q) => q.seg === p.seg || perto(q)).filter(perto);
      const ests = PL.estacas.filter((e) => e[3] > b.u0 - M && e[3] < b.u1 + M && e[4] > b.v0 - M && e[4] < b.v1 + M);
      // camadas: capitéis sobre as estacas, vigas sobre os capitéis, pré-lajes sobre as vigas
      const esp = {}; for (const q of viz) esp[q.id] = espessura(q);
      const maxF = (f) => Math.max(0, ...viz.filter((q) => famP(q) === f).map((q) => esp[q.id]));
      const base = { Capitel: 0, Viga: maxF("Capitel"), Laje: maxF("Capitel") + maxF("Viga") };
      const sep = Math.max(b.u1 - b.u0, b.v1 - b.v0, 4) * 0.35, sobe = { Estaca: 0, Capitel: sep, Viga: sep * 2, Laje: sep * 3 };
      const add = (geo, cor, opac, py, dy, id) => {
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: cor, transparent: opac < 1, opacity: opac, depthWrite: opac >= 1 }));
        m.userData = { py, dy, id }; m.position.y = py + dy * this.t; this.g.add(m); return m; };
      for (const q of viz) {
        const f = famP(q), sel = q.id === p.id, h = esp[q.id];
        const forma = new THREE.Shape(q.pts.map(([u, v]) => new THREE.Vector2(u - cu, v - cv)));
        const geo = new THREE.ExtrudeGeometry(forma, { depth: h, bevelEnabled: false }); geo.rotateX(Math.PI / 2); geo.translate(0, h, 0);
        add(geo, sel ? COR3.sel : COR3[f], sel ? 1 : 0.1, base[f], sobe[f] + (sel ? sep * 0.5 : 0), sel ? q.id : null);
      }
      const L = 6;   // estacas: trecho de 6 m sob o capitel, só para situar
      for (const e of ests) { const r = e[2] === "R" ? 0.2 : 0.5, g = new THREE.CylinderGeometry(r, r, L, 20); g.translate(e[3] - cu, -L / 2, e[4] - cv); add(g, COR3.Estaca, 0.15, 0, 0); }
      this.tamanho();
      this.t = 0; this.alvo = 1; $("#vx-exp").textContent = "Montar";
      const tg = Math.tan(this.cam.fov * Math.PI / 360), alto = base.Laje + sep * 4, diag = Math.hypot(b.u1 - b.u0, b.v1 - b.v0) + 2 * M;
      const dist = Math.max((alto + L) * 1.2, diag * 1.1 / this.cam.aspect) / (2 * tg), cy = (alto - L) / 2;
      this.ctl.target.set(0, cy, 0); this.cam.position.set(dist * 0.55, cy + dist * 0.5, dist * 0.75); this.ctl.update();
    },
  };

  $("#dlg-x").onclick = () => $("#dlg").close();
  $("#t-tipos").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-lancar]"); if (!b) return;
    const [seg, tipo] = b.dataset.lancar.split("|");
    irPara("lancar"); const f = $("#f-lanc"); f.seg.value = seg; preencherTipos(); f.tipo.value = tipo; atualizarResta(); f.qtd.focus();
  });

  /* ---------- lançar ---------- */
  const f = $("#f-lanc");
  f.data.value = hoje(); f.data.max = hoje(); chipsData(f.data);
  f.seg.innerHTML = SEGS.filter((s) => [...LINHAS.values()].some((l) => l.seg === s)).map((s) => `<option>${s}</option>`).join("");
  function preencherTipos() {
    const F = feitas(), atual = f.tipo.value;
    f.tipo.innerHTML = [...LINHAS.values()].filter((l) => l.seg === f.seg.value).sort(ordemLinha)
      .map((l) => `<option value="${esc(l.tipo)}">${esc(l.tipo)} · ${NOME_FAM[l.familia] || l.familia} · faltam ${fmt(l.qtd - (F[l.k] || 0))}</option>`).join("");
    if ([...f.tipo.options].some((o) => o.value === atual)) f.tipo.value = atual;
  }
  const resta = () => { const l = LINHAS.get(`${f.seg.value}|${f.tipo.value}`); return l ? l.qtd - (feitas()[l.k] || 0) : 0; };
  function atualizarResta() { const r = resta(); f.qtd.max = Math.max(r, 0); $("#l-resta").textContent = r > 0 ? `Faltam ${fmt(r)} no projeto` : "Todas as peças deste tipo já foram lançadas"; }
  f.seg.onchange = () => { preencherTipos(); atualizarResta(); };
  f.tipo.onchange = atualizarResta;
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const qtd = Math.floor(+f.qtd.value), r = resta();
    if (!(qtd >= 1)) return toast("Informe a quantidade.");
    if (qtd > r) return toast(`O projeto tem só mais ${fmt(Math.max(r, 0))} peça(s) ${f.tipo.value} no segmento ${f.seg.value}.`);
    if (f.data.value > hoje()) return toast("A data não pode ser futura.");
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { id, seg: f.seg.value, tipo: f.tipo.value, qtd, data: f.data.value, por: SES.email || null, porNome: PM.autor.nome || null, criadoEm: new Date().toISOString() };
    const b = f.querySelector('[type="submit"]'); b.disabled = true;
    try { await PM.gravar(id, novo, null, { projeto: LINHAS.get(`${novo.seg}|${novo.tipo}`)?.qtd }); itens = { ...itens, [id]: novo }; f.qtd.value = ""; toast(`Lançado: ${qtd} × ${novo.tipo} (${novo.seg}).`); render(); }
    catch (e) { console.error(e); toast(e.code === "permission-denied" ? "Sem permissão para lançar pré-moldados." : "Não gravou: " + (e.message || e)); }
    finally { b.disabled = false; }
  };

  /* ---------- lançamentos ---------- */
  const tabelaLanc = (arr, comExcluir = true) => `<thead><tr><th>Concretagem</th><th>Seg.</th><th>Tipo</th><th class="num">Peças</th><th class="num">Peso (t)</th><th class="num">Idade (dias)</th><th>Lançado por</th><th>Em</th>${comExcluir ? "<th></th>" : ""}</tr></thead><tbody>`
    + (arr.length ? arr.map((i) => `<tr><td>${dataBR(i.data)}</td><td>${esc(i.seg)}</td><td><b>${esc(i.tipo)}</b></td><td class="num">${fmt(+i.qtd)}</td>
      <td class="num">${fmt((+i.qtd) * (P.tipos[i.tipo]?.peso || 0), 1)}</td><td class="num">${fmt(dias(i.data))}</td>
      <td>${esc(i.porNome || i.por || "—")}</td><td class="muted">${i.criadoEm ? new Date(i.criadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""}</td>
      ${comExcluir ? `<td>${podeExcluir(i) ? `<button class="btn danger sm" data-excluir="${esc(i.id)}">Excluir</button>` : ""}</td>` : ""}</tr>`).join("")
      : `<tr><td colspan="9" class="muted">Nenhum lançamento.</td></tr>`) + "</tbody>";
  function renderLanc() {
    const sel = $("#l-seg"), v = sel.value;
    sel.innerHTML = `<option value="">Todos os segmentos</option>` + SEGS.map((s) => `<option${s === v ? " selected" : ""}>${s}</option>`).join("");
    const de = $("#l-de").value, ate = $("#l-ate").value;
    const arr = lista().filter((i) => (!v || i.seg === v) && (!de || i.data >= de) && (!ate || i.data <= ate));
    $("#l-count").textContent = `${arr.length} lançamento(s) · ${fmt(arr.reduce((s, i) => s + (+i.qtd || 0), 0))} peças`;
    $("#t-lanc").innerHTML = tabelaLanc(arr);
    $("#t-hoje").innerHTML = tabelaLanc(lista().filter((i) => (i.criadoEm && new Date(i.criadoEm).toLocaleDateString("sv-SE") === hoje()) || i.data === hoje()));
  }
  ["#l-seg", "#l-de", "#l-ate"].forEach((s) => $(s).addEventListener("change", renderLanc));
  document.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-excluir]"); if (!b) return;
    const i = itens[b.dataset.excluir]; if (!i || !podeExcluir(i)) return;
    const k = `${i.seg}|${i.tipo}`, sobra = (feitas()[k] || 0) - (+i.qtd || 0), nm = montadas()[k] || 0;
    if (sobra < nm) return toast(`Não dá para excluir: ${fmt(nm)} ${i.tipo} do ${i.seg} já foram montadas e sobrariam ${fmt(sobra)} concretadas.`);
    const motivo = pedirMotivo(`Excluir o lançamento de ${i.qtd} × ${i.tipo} (segmento ${i.seg}, concretagem ${dataBR(i.data)})?`); if (!motivo) return;
    b.disabled = true;
    try { await PM.gravar(i.id, null, i, { motivo }); const n = { ...itens }; delete n[i.id]; itens = n; toast("Lançamento excluído."); render(); }
    catch (e) { console.error(e); toast("Não excluiu: " + (e.code || e.message || e)); b.disabled = false; }
  });

  /* ---------- histórico (só o administrador) ---------- */
  async function renderHist() {
    const t = $("#t-hist"); t.innerHTML = `<tbody><tr><td class="muted">Carregando…</td></tr></tbody>`;
    try {
      const h = await PM.E.historico();
      const desc = (j) => { if (!j) return "—"; try { const x = JSON.parse(j); return x.qtd != null ? `${esc(x.qtd)} × ${esc(x.tipo)} · ${esc(x.seg)} · ${dataBR(x.data)}` : `${esc(x.id)} · ${dataBR(x.data)}`; } catch (e) { return "—"; } };
      t.innerHTML = `<thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Antes</th><th>Depois</th><th>Motivo</th></tr></thead><tbody>`
        + (h.length ? h.map((l) => `<tr><td>${l.em ? l.em.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""}</td><td>${esc(l.porNome || l.por || "—")}</td>
          <td><span class="pill ${l.acao === "excluir" ? "bad" : l.acao === "criar" ? "ok" : "run"}">${esc(l.acao)}${l.tipo === "montagem" ? " montagem" : ""}</span></td><td>${desc(l.antes)}</td><td>${desc(l.depois)}</td><td>${esc(l.motivo || "")}</td></tr>`).join("")
          : `<tr><td colspan="6" class="muted">Nenhuma alteração ainda.</td></tr>`) + "</tbody>";
    } catch (e) { t.innerHTML = `<tbody><tr><td class="muted">Não foi possível ler o histórico (${esc(e.code || e.message)}).</td></tr></tbody>`; }
  }

  /* ---------- abas, tema e atualização ao vivo ---------- */
  function irPara(nome) {
    aba = nome;
    document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === nome));
    document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("on", s.id === "tab-" + nome));
    render();
    if (nome === "hist") renderHist();
  }
  $("#nav").onclick = (ev) => { const b = ev.target.closest("button[data-tab]"); if (b) irPara(b.dataset.tab); };
  $("#btnTema").onclick = () => {
    const el = document.documentElement, escuro = el.dataset.theme ? el.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    el.dataset.theme = escuro ? "light" : "dark";
    try { localStorage.setItem("dragagem.tema", el.dataset.theme); } catch (e) {}
  };
  function renderFonte() {
    const ult = lista().map((i) => i.criadoEm).filter(Boolean).sort().pop();
    const tot = [...LINHAS.values()].reduce((s, l) => s + l.qtd, 0);
    $("#fonte").textContent = [`${fmt(tot)} peças nos arranjos emitidos`, `${Object.keys(itens).length} lançamentos`,
      ult ? `último em ${new Date(ult).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : "nenhuma peça concretada ainda"].join(" · ");
  }
  /* ---------- relatório: folha 16:9 com o recorte do Painel, como nos outros controles ---------- */
  // Posição na data "até" do período: só conta o que foi lançado até essa data (como nas estacas e na dragagem).
  const REL = { per: "7", de: null, ate: null };
  const somaDias = (d, n) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  function periodoRel() {
    const hj = hoje(), seg = somaDias(hj, -((new Date(hj + "T12:00").getDay() + 6) % 7)), mes = hj.slice(0, 8) + "01";
    const mesAnt = (() => { const d = new Date(mes + "T12:00"); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 10); })();
    const pre = { "7": [somaDias(hj, -6), hj], sem: [seg, hj], semAnt: [somaDias(seg, -7), somaDias(seg, -1)], mes: [mes, hj], mesAnt: [mesAnt, somaDias(mes, -1)],
      tudo: [Object.values(itens).map((i) => i.data).filter(Boolean).sort()[0] || hj, hj] };
    let [a, b] = REL.per === "pers" ? [REL.de || somaDias(hj, -6), REL.ate || hj] : pre[REL.per] || pre["7"];
    if (a > b) [a, b] = [b, a];
    $("#rel-de").value = a; $("#rel-ate").value = b; $("#rel-per").value = REL.per;
    return [a, b];
  }
  function renderRel() {
    if ($("#rel").hidden) return;
    const [pIni, pFim] = periodoRel(), ref = pFim < hoje() ? pFim : hoje();
    const F = {}; for (const i of Object.values(itens)) if (i.data <= ref) F[`${i.seg}|${i.tipo}`] = (F[`${i.seg}|${i.tipo}`] || 0) + (+i.qtd || 0);
    const multi = filtro.area || filtro.segs.length > 1;   // recorte do painel que o select não escolhe: fica como opção própria
    $("#rel-seg").innerHTML = [["", "Todos os segmentos"], ...SEGS.map((sg) => [sg, sg]), ...(multi ? [["*", nomeRecorte()]] : [])].map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join("");
    $("#rel-fam").innerHTML = [["", "Todas as peças"], ...FAMS.map((fa) => [fa, PLURAL[fa]])].map(([v, n]) => `<option value="${v}">${n}</option>`).join("");
    $("#rel-seg").value = multi ? "*" : filtro.segs[0] || ""; $("#rel-fam").value = filtro.fam;
    const noRec = (l) => segOk(l.seg) && (!filtro.fam || l.familia === filtro.fam);
    const todas = [...LINHAS.values()], ls = todas.filter(noRec);
    const c = (l) => Math.min(F[l.k] || 0, l.qtd);
    const tot = (arr, g = () => 1) => arr.reduce((s, l) => s + l.qtd * g(l), 0), conc = (arr, g = () => 1) => arr.reduce((s, l) => s + c(l) * g(l), 0);
    const peso = (l) => l.peso || 0, vol = (l) => l.volume || 0, pc = (a, b) => fmt(pct(a, b), 1) + "%";
    const barra = (a, b, alta) => `<div class="rf-barra${alta ? " alta" : ""}"><i style="width:${Math.min(100, pct(a, b))}%"></i></div>`;
    const recorte = [nomeRecorte(), filtro.fam ? PLURAL[filtro.fam] : "Todas as peças"].join(" · ");
    // planta enquadrada num retângulo fixo (sem zoom), na paleta clara
    const W = 980, H = 500, d = desenhoPlanta(PAL_CLARO, F, { id: "rf", ate: ref, segOk, fam: filtro.fam, malha: true, cais: $("#rel-fundo").checked, estacas: false });
    let planta = "";
    if (d) { let { x, y, w, h } = caixaRecorte(d.ext, true); const ar = W / H;
      if (w / h < ar) { const nw = h * ar; x -= (nw - w) / 2; w = nw; } else { const nh = w / ar; y -= (nh - h) / 2; h = nh; }
      planta = `<svg xmlns="${svgNS}" viewBox="${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" width="${W}" height="${H}" font-family="Segoe UI,Arial,sans-serif">${d.o}</svg>`; }
    // por segmento (com o filtro de família) e por família (com o filtro de segmento)
    const segs = SEGS.filter(segOk).map((sg) => { const arr = todas.filter((l) => l.seg === sg && (!filtro.fam || l.familia === filtro.fam)), t = tot(arr), k = conc(arr);
      return `<div class="rf-seg"><div class="rf-seg-n">${sg === "04" ? "Expansão (04)" : "Segmento " + sg}</div><div class="rf-seg-v">${t ? pc(k, t) : "—"}</div>${barra(k, t)}<div class="rf-seg-q">${t ? `${fmt(k)}/${fmt(t)} peças · ${fmt(conc(arr, peso))} t` : "projeto não emitido"}</div></div>`; }).join("");
    const fams = FAMS.filter((fa) => !filtro.fam || fa === filtro.fam).map((fa) => { const arr = todas.filter((l) => l.familia === fa && segOk(l.seg)), t = tot(arr), k = conc(arr);
      return t ? `<div class="rf-lin"><div class="rf-lin-t"><span><i class="rf-dot" style="background:${COR_FAM[fa]};border:1px solid #8a9bb4"></i>${PLURAL[fa]} <small>${fmt(k)}/${fmt(t)} peças</small></span><span><b>${pc(k, t)}</b> <small>${fmt(conc(arr, peso))} de ${fmt(tot(arr, peso))} t</small></span></div>${barra(k, t)}</div>` : ""; }).join("");
    // tipos com mais peças por concretar no recorte
    const faltam = ls.map((l) => [l, l.qtd - c(l)]).filter(([, f]) => f > 0).sort((a, b) => b[1] - a[1] || ordemLinha(a[0], b[0])).slice(0, 4);
    // produção no período
    const chaves = new Set(ls.map((l) => l.k)), per = Object.values(itens).filter((i) => i.data >= pIni && i.data <= pFim && chaves.has(`${i.seg}|${i.tipo}`));
    const nP = per.reduce((s, i) => s + (+i.qtd || 0), 0), tP = per.reduce((s, i) => s + (+i.qtd || 0) * (P.tipos[i.tipo]?.peso || 0), 0);
    const vP = per.reduce((s, i) => s + (+i.qtd || 0) * (P.tipos[i.tipo]?.volume || 0), 0), dP = new Set(per.map((i) => i.data)).size;
    const nomePer = { "7": "Últimos 7 dias", sem: "Semana atual", semAnt: "Semana anterior", mes: "Mês atual", mesAnt: "Mês anterior", tudo: "Desde o início" }[REL.per] || "Produção no período";
    const semPeso = Object.entries(P.tipos).filter(([, t]) => t.peso == null).map(([k]) => k);
    const tt = tot(ls), kk = conc(ls);
    $("#rel-folha").innerHTML = `
      <div class="rf-cab">
        <div><h1>Fabricação de pré-moldados</h1><p>Laje estaqueada · Terminal de contêineres</p></div>
        <div class="rf-cab-d"><span>Posição em</span><b>${dataBR(ref)}</b></div>
      </div>
      <div class="rf-faixa"></div>
      <div class="rf-corpo">
        <div class="rf-esq">
          <div class="rf-card rf-planta"><div class="rf-card-t"><h3>Planta dos pré-moldados</h3><span class="rf-chip">${esc(recorte)}</span></div>
            ${planta || '<div class="rf-vazio">Nada no recorte</div>'}
            <div class="rf-leg">${filtro.fam ? "" : FAMS.map((fa) => `<span><i class="q" style="background:${COR_FAM[fa]};border:1px solid #8a9bb4"></i>${NOME_FAM[fa]}</span>`).join("") + `<span><i class="q" style="background:${MOLDADO};border:1px solid #8a9bb4"></i>Concreto in loco</span>`}
              <span><i class="q" style="background:${PAL_CLARO.arr};border:1px solid #8a9bb4"></i>Tipo em concretagem</span><span><i class="q" style="background:${PAL_CLARO.cura};border:1px solid #8a9bb4"></i>Tipo todo concretado</span><span><i class="q" style="background:${MONT};border:1px solid #8a9bb4"></i>Peça montada</span></div>
          </div>
          <div class="rf-segs">${segs}</div>
        </div>
        <div class="rf-dir">
          <div class="rf-card rf-hero">
            <h3>Peças concretadas</h3>
            <div class="rf-hero-l"><div class="rf-big">${pc(kk, tt)}</div></div>
            ${barra(kk, tt, true)}
            <div class="rf-kpis mini" style="margin-top:12px"><div><b>${fmt(kk)} <small>/ ${fmt(tt)}</small></b><span>peças</span></div>
              <div><b>${fmt(conc(ls, peso))} <small>t</small></b><span>${pc(conc(ls, peso), tot(ls, peso))} de ${fmt(tot(ls, peso))} t</span></div>
              <div><b>${fmt(conc(ls, vol))} <small>m³</small></b><span>${pc(conc(ls, vol), tot(ls, vol))} de ${fmt(tot(ls, vol))} m³</span></div></div>
          </div>
          <div class="rf-card"><h3>Por família</h3>${fams || '<p class="rf-vazio">—</p>'}</div>
          <div class="rf-card"><h3>Mais peças por concretar</h3>${faltam.length ? faltam.map(([l, f]) => `<div class="rf-lin"><div class="rf-lin-t"><span>${esc(l.tipo)} <small>${l.seg} · ${esc(l.familia)}</small></span><span><b>${fmt(f)}</b> <small>de ${fmt(l.qtd)}</small></span></div></div>`).join("") : '<p class="rf-vazio">Tudo concretado</p>'}</div>
          <div class="rf-card rf-sem"><h3>${esc(nomePer)} <small>${dataBR(pIni)} a ${dataBR(pFim)}</small></h3>
            <div class="rf-kpis mini q4 prod"><div><b>${fmt(nP)}</b><span>peças concretadas</span></div><div><b>${fmt(tP, tP < 100 ? 1 : 0)} t</b><span>de peças</span></div>
              <div><b>${fmt(vP, vP < 100 ? 1 : 0)} m³</b><span>de concreto</span></div><div><b>${dP}</b><span>dias c/ produção</span></div></div>
            <div class="rf-kpis mini prod q3"><div class="pt"><b>${dP ? fmt(nP / dP, 1) : "–"}</b><span>peças por dia</span></div>
              <div class="pt"><b>${dP ? fmt(tP / dP, 1) + " t" : "–"}</b><span>por dia</span></div><div class="pt"><b>${dP ? fmt(vP / dP, 1) + " m³" : "–"}</b><span>por dia</span></div></div>
          </div>
        </div>
      </div>
      <div class="rf-rod">Fabricação contada por tipo de peça e segmento, conforme os lançamentos até a data da posição; a cor da planta é o andamento do tipo no segmento. Quantidades dos desenhos de arranjo; peso e volume dos desenhos de forma${semPeso.length ? ` (sem desenho de forma, fora da soma: ${esc(semPeso.join(", "))})` : ""}. Gerado em ${dataBR(hoje())} às ${new Date().toTimeString().slice(0, 5)}.</div>`;
    const D = $("#rel-folha .rf-dir"); if (D && D.scrollHeight > D.clientHeight + 1) D.classList.add("aperta");
    escalarRel();
  }
  function escalarRel() {
    const palco = $("#rel-palco"), fo = $("#rel-folha"); if ($("#rel").hidden) return;
    fo.style.transform = `translate(-50%, -50%) scale(${Math.max(0.2, Math.min((palco.clientWidth - 24) / 1600, (palco.clientHeight - 24) / 900))})`;
  }
  const abrirRel = () => { $("#rel").hidden = false; document.body.style.overflow = "hidden"; renderRel(); };
  const fecharRel = () => { $("#rel").hidden = true; document.body.style.overflow = ""; };
  $("#b-relatorio").onclick = abrirRel;
  $("#rel-fechar").onclick = fecharRel;
  $("#rel-imprimir").onclick = () => window.print();
  window.addEventListener("resize", escalarRel);
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !$("#rel").hidden) fecharRel(); });
  // filtros do relatório = filtros do painel (mudar um muda o outro)
  $("#rel-seg").onchange = (ev) => { const v = ev.target.value; if (v === "*") return; filtro.area = ""; filtro.segs = v ? [v] : []; render(); };
  $("#rel-fam").onchange = (ev) => { filtro.fam = ev.target.value; render(); };
  $("#rel-fundo").onchange = renderRel;
  $("#rel-per").onchange = (ev) => { REL.per = ev.target.value; renderRel(); };
  ["#rel-de", "#rel-ate"].forEach((s) => $(s).addEventListener("change", () => { REL.per = "pers"; REL.de = $("#rel-de").value; REL.ate = $("#rel-ate").value; renderRel(); }));
  // imagem PNG da folha (html2canvas, baixado na primeira vez)
  const carregarScript = (src) => new Promise((ok, erro) => { if ([...document.scripts].some((s) => s.src === src)) return ok();
    const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = erro; document.head.appendChild(s); });
  $("#rel-png").onclick = async () => {
    const b = $("#rel-png"); b.disabled = true; b.textContent = "Gerando…";
    try {
      if (typeof html2canvas === "undefined") await carregarScript("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
      const cl = $("#rel-folha").cloneNode(true); cl.removeAttribute("id");
      cl.style.cssText = "position:fixed;left:0;top:0;transform:none;z-index:-1;box-shadow:none";
      document.body.appendChild(cl);
      const canvas = await html2canvas(cl, { scale: 2, backgroundColor: "#f5f7fa", logging: false });
      cl.remove();
      canvas.toBlob((bl) => { const a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = `relatorio_premoldados_${hoje()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, "image/png");
    } catch (err) { alert("Não foi possível gerar a imagem (é preciso internet na primeira vez). Use Imprimir / PDF ou uma captura de tela."); }
    b.disabled = false; b.textContent = "Baixar imagem (PNG)";
  };
  // abrir direto no modo relatório: .../premoldados/#relatorio
  setTimeout(() => { if (location.hash === "#relatorio") abrirRel(); }, 0);

  // só a aba aberta é desenhada; as outras, quando a pessoa entra nelas (irPara chama render)
  const POR_ABA = { painel: [renderPainel, renderPlanta], lancar: [preencherTipos, atualizarResta, renderLanc], lanc: [renderLanc] };
  function render() { renderFonte(); for (const f of POR_ABA[aba] || []) f(); renderRel(); }
  // ficha aberta acompanha o estoque e os apoios, sem trocar a data que a pessoa já escolheu
  const reabrir = () => {
    if (!$("#dlg").open || !VX.id) return;
    const data = $("#vx-data")?.value; VX.abrir(VX.id);
    const d = $("#vx-data"); if (d && data && d.value !== data) { d.value = data; d.dispatchEvent(new Event("change")); }
  };
  // página aberta de um dia para o outro: o que ainda estava em "hoje" acompanha o dia novo
  let diaAberto = hoje();
  const virarDia = () => {
    const hj = hoje(); if (hj === diaAberto) return;
    for (const d of [f.data, $("#vx-data")]) if (d) { d.max = hj; if (d.value === diaAberto) { d.value = hj; d.dispatchEvent(new Event("change")); } }
    diaAberto = hj; render();
  };
  setInterval(virarDia, 60000);
  document.addEventListener("visibilitychange", virarDia);
  window.aoAtualizar = (novo) => { itens = novo; render(); reabrir(); if (aba === "hist") renderHist(); };
  window.aoMontagem = (novo) => { mont = novo; render(); reabrir(); };
  window.aoArrasadas = (novo) => {   // chega a cada apontamento de qualquer estaca: só interessa se mudou um apoio da peça aberta
    const antes = arras, p = PL.pecas.find((x) => x.id === VX.id); arras = novo;
    if ((p?.apoio || []).some((id) => antes.get(id) !== novo.get(id))) reabrir();
  };
  render();
})();
