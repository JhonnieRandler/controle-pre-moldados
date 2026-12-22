# Controle de Pré-moldados

Fabricação (e, depois, montagem) dos pré-moldados da laje estaqueada do Terminal de Contêineres — Consórcio Santa Dulce, OTF3.
Mesma base dos outros controles: Firebase `otws-csd`, login Google, coleção `acessos`, mesma aparência.

- **Cadastro das peças:** `js/dados/pecas.js`, gerado por `python ferramentas/gerar_pecas.py` a partir dos PDFs do projeto
  executivo (quantidades dos desenhos de **arranjo**; peso, volume e área de forma dos desenhos de **forma**). Rode de novo
  quando sair revisão. Divergências conhecidas entre forma e arranjo ficam em `DIVERGENCIAS` no script (vale o arranjo).
- **Fabricação:** por contagem — cada lançamento diz quantas peças de um tipo, num segmento, foram concretadas num dia
  (`controles/premoldados/fabricacao/concretagem`). Histórico em `controles/premoldados/historico` (só acrescenta).
- **Quem lança:** administrador e Produção com a marcação **Pré-moldados** (`acessos/{e-mail}.pode`). Quem só tem essa
  marcação não grava nada das estacas (regras do Firestore).
- `firebase/conta.js` e `firebase/firestore.rules` são idênticos aos dos outros repositórios: alterou um, copie para todos.
- Teste sem gravar: na página, troque `PM.gravar` por uma função que não grava.
