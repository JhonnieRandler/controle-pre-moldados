"""Gera js/dados/pecas.js (cadastro dos pré-moldados da laje) a partir dos PDFs do projeto executivo.

Quantidades: tabela "QUANTIDADE" de cada desenho de ARRANJO (fonte oficial, combinado com a Engenharia).
Peso, volume e área de forma: quadro "QUANTITATIVO UNITÁRIO" dos desenhos de FORMA.
Para cada número de desenho usa o PDF mais recente da pasta (a revisão nova entra sozinha).

Uso:  python ferramentas/gerar_pecas.py            (roda de dentro de premoldados/)
"""
import glob, json, os, re, sys, datetime
import fitz  # pymupdf

PASTA = os.path.expanduser(r"~/CONSORCIO IRMA SANTA DULCE/OTF3 - TECNICA/ENGENHARIA/PROJETOS/"
                           r"02. PROJETOS EXECUTIVOS - EXE/01. CIVIL/04. SUPERESTRUTURA")
SAIDA = os.path.join(os.path.dirname(__file__), "..", "js", "dados", "pecas.js")

# desenho de arranjo -> (segmento, fase); os que ainda não estão na pasta entram como pendentes.
# Vale o carimbo do desenho: a planilha da Engenharia troca os títulos do 00022/00023 (arranjo geral e seções) e do 00030 (arranjo do 03)
ARRANJOS = {
    "00015": ("01A", "1ª fase"), "00016": ("01A", "2ª fase"), "00017": ("01A", "3ª fase"),
    "00018": ("01B", "1ª fase"), "00019": ("01B", "2ª fase"),
    "00020": ("02", "1ª fase"), "00021": ("02", "2ª fase"),
    "00030": ("03", "1ª e 2ª fase"),
    "00202": ("04", "1ª fase"), "00203": ("04", "2ª fase"), "00204": ("04", "3ª fase"), "00205": ("04", "3ª fase"),
}
FORMAS = ["00032", "00033", "00034", "00035", "00036", "00037", "00038", "00039", "00040", "00041", "00042", "00043",
          "00044", "00045", "00057", "00058", "00059", "00060", "00061", "00062", "00063",
          "00208", "00209", "00210", "00211", "00212", "00213"]
# divergências conferidas à mão entre o quadro do desenho de forma e o arranjo (vale o arranjo)
DIVERGENCIAS = [
    {"tipo": "PM-215", "seg": "02", "forma": 110, "desenhoForma": "DWG-00058-A1"},
    {"tipo": "PM-216", "seg": "02", "forma": 4, "desenhoForma": "DWG-00058-A1"},
    {"tipo": "PM-232", "seg": "03", "forma": 18, "desenhoForma": "DWG-00032-0"},
]
# quadro de PDF sem texto (letras viraram desenho), lido à mão: tipo -> (área, volume, peso). Vale só para a revisão citada
QUADRO_A_MAO = {"DWG-00039-B": {"PM-201": (15.4, 3.64, 9.83), "PM-201A": (15.4, 3.64, 9.83), "PM-202": (15.05, 3.53, 9.53)}}
NUM = r"(\d+(?:[.,]\d+)?)"


def pdf_de(numero):
    l = [f for f in glob.glob(os.path.join(PASTA, f"WS-F3-CON-ENG-GEN-CIV-DWG-{numero}-*")) if f.lower().endswith(".pdf")]
    return max(l, key=os.path.getmtime) if l else None


def texto(f):
    return re.sub(r"\s+", " ", " ".join(p.get_text() for p in fitz.open(f)))


def rotulo(f):  # "DWG-00019-A"
    return re.search(r"(DWG-\d+-[^.]+)\.", os.path.basename(f), re.I).group(1).upper()


def familia(tipo):
    n = int(re.search(r"\d+", tipo).group())
    return "Capitel" if n < 100 else "Viga" if n < 200 else "Laje"


def num(s):
    return float(s.replace(",", "."))


def main():
    if not os.path.isdir(PASTA):
        sys.exit("Pasta dos projetos não encontrada: " + PASTA)
    quantidades, pendentes, fontes = [], [], []
    for n, (seg, fase) in ARRANJOS.items():
        f = pdf_de(n)
        if not f:
            pendentes.append(f"Segmento {seg} · {fase}: DWG-{n} ainda não emitido")
            continue
        m = re.search(r"QUANTIDADE((?: PM-\d+[A-Z]? \d+)+)", texto(f))
        if not m:
            sys.exit(f"Tabela de quantidade não encontrada em {f}")
        fontes.append(rotulo(f))
        for tipo, q in re.findall(r"(PM-\d+[A-Z]?) (\d+)", m.group(1)):
            quantidades.append({"seg": seg, "fase": fase, "tipo": tipo, "qtd": int(q), "desenho": rotulo(f)})

    tipos = {}
    antigo = re.compile(NUM + r" ÁREA DE FORMA \(m²\) VOLUME DO CONCRETO \(m³\) PESO \(ton\.\) QUANTITATIVO UNITÁRIO "
                        r"PRÉ-MOLDADO (PM-\d+[A-Z]?) " + NUM + " " + NUM)
    novo = re.compile(r"VOLUME \(m³\) PESO \(ton\.\) (PM-\d+[A-Z]?) " + NUM + " " + NUM + " " + NUM, re.I)
    for n in FORMAS:
        f = pdf_de(n)
        if not f:
            continue
        t = texto(f)
        fontes.append(rotulo(f))
        quadro = [(tipo, num(a), num(v), num(p)) for a, tipo, v, p in antigo.findall(t)] + \
                 [(tipo, num(a), num(v), num(p)) for tipo, a, v, p in novo.findall(t)] + \
                 [(tipo, *q) for tipo, q in QUADRO_A_MAO.get(rotulo(f), {}).items()]
        if not quadro:
            sys.exit(f"Quadro de quantitativo não lido em {f}: confira o PDF e preencha QUADRO_A_MAO")
        for tipo, a, v, p in quadro:
            tipos.setdefault(tipo, {"area": a, "volume": v, "peso": p, "forma": rotulo(f)})
    # variantes "A" sem quadro próprio herdam o do tipo base (mesma forma)
    for q in quantidades:
        t = q["tipo"]
        if t not in tipos and t[:-1] in tipos and t[-1].isalpha():
            tipos[t] = dict(tipos[t[:-1]])
    for t in {q["tipo"] for q in quantidades}:
        tipos.setdefault(t, {"area": None, "volume": None, "peso": None, "forma": None})
        tipos[t]["familia"] = familia(t)
    for d in DIVERGENCIAS:
        d["arranjo"] = next((q["qtd"] for q in quantidades if q["seg"] == d["seg"] and q["tipo"] == d["tipo"]), 0)

    dados = {"gerado": datetime.date.today().isoformat(), "fontes": sorted(set(fontes)), "pendentes": pendentes,
             "tipos": dict(sorted(tipos.items(), key=lambda kv: (len(kv[0]), kv[0]))),
             "quantidades": quantidades, "divergencias": DIVERGENCIAS}
    os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
    with open(SAIDA, "w", encoding="utf-8") as fh:
        fh.write("/* Gerado por ferramentas/gerar_pecas.py a partir dos PDFs do projeto executivo. Não edite à mão:\n"
                 "   rode o script de novo quando sair revisão de arranjo ou de forma. */\n")
        fh.write("window.PECAS = " + json.dumps(dados, ensure_ascii=False, indent=1) + ";\n")
    total = sum(q["qtd"] for q in quantidades)
    sem = sorted(t for t, v in tipos.items() if v["peso"] is None)
    print(f"{len(quantidades)} linhas, {total} peças, {len(tipos)} tipos; sem peso: {sem}; pendentes: {pendentes}")
    # conferência com o levantamento de 21/12/2026
    por_seg = {}
    for q in quantidades:
        por_seg[q["seg"]] = por_seg.get(q["seg"], 0) + q["qtd"]
    print(por_seg)


if __name__ == "__main__":
    main()
