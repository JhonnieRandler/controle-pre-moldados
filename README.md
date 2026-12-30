# Controle de Pré-moldados

Fabricação (e, depois, montagem) dos pré-moldados da laje estaqueada do Terminal de Contêineres — Consórcio Santa Dulce, OTF3.
Mesma base dos outros controles: Firebase `otws-csd`, login Google, coleção `acessos`, mesma aparência.

- **Cadastro das peças:** `js/dados/pecas.js`, gerado por `python ferramentas/gerar_pecas.py` a partir dos PDFs do projeto
  executivo (quantidades dos desenhos de **arranjo**; peso, volume e área de forma dos desenhos de **forma**). Rode de novo
  quando sair revisão. Divergências conhecidas entre forma e arranjo ficam em `DIVERGENCIAS` no script (vale o arranjo).
- **Planta:** `js/dados/planta.js`, gerado por `python ferramentas/gerar_planta.py` dos DWGs de arranjo (precisa do ODA File Converter, `ezdxf`, `shapely` e `numpy`). Cada rótulo PM do desenho vira uma peça; o contorno vem do bloco do Revit da peça (o tipo está no nome do bloco) ou, se a peça está em linhas soltas, das linhas em volta do rótulo. A peça é levada para a planta pelos cruzamentos dos eixos com as estacas do cadastro (`../estacas/js/dados/cadastro.js`) e, no 01A e no 02, ajustada pelos capitéis sobre as estacas. Rode depois do `gerar_pecas.py`: ele confere as quantidades com a tabela do arranjo. O segmento 03 vem do DWG-00030, 1ª e 2ª fase na mesma folha (a planilha da Engenharia troca o título dele com o do 00022/00023: vale o carimbo do desenho). Sem ele na pasta, o script volta às peças do **projeto básico** (BSC-ARJ-00008 a 00010), tracejadas e fora das quantidades. A situação de cada desenho (cores "situação do projeto") vem da Lista de Documentos mais recente (`04. LD - LISTA DE DOCUMENTOS`); rode o script de novo quando ela mudar.
- **Fabricação:** por contagem — cada lançamento diz quantas peças de um tipo, num segmento, foram concretadas num dia
  (`controles/premoldados/fabricacao/concretagem`). Histórico em `controles/premoldados/historico` (só acrescenta).
- **Cores por projeto:** `planta.js` só diz de quais desenhos cada tipo depende. A situação vem do controle de projetos publicado no Painel Gerencial
  (`controles/premoldados/projetos/cores`, só para quem tem acesso aprovado; o detalhe por desenho, só gestão e administradores).
- **Quem lança:** administrador e Produção com a marcação **Pré-moldados** (`acessos/{e-mail}.pode`). Quem só tem essa
  marcação não grava nada das estacas (regras do Firestore).
- Login, regras do Firestore e visual comum ficam no repositório `controles` (`../controles/`), numa cópia só para todos os sites.
- Teste sem gravar: na página, troque `PM.gravar` por uma função que não grava.
