# Indicadores, cabeçalhos e pesquisa — 03/12/2026

## Ícones dos indicadores

Os 34 emblemas existentes em Início, Alunos, Frequência, Turmas, Matrícula, Professores, área do professor e Relatórios usam uma família comum de 18 desenhos SVG. O traço é arredondado, com pequenos preenchimentos suaves e acabamento verde discreto. A base mede 46 px com desenho de 25 px; em telas menores, 40 px com desenho de 23 px.

Os símbolos foram adicionados à biblioteca SVG já existente em `shared/app-shell.js`, com nomes exclusivos de indicadores. Os símbolos anteriores e as funções do menu e da barra superior permanecem idênticos. Não há nova biblioteca, fonte de ícones ou dependência de rede.

O acabamento fica em `shared/metric-icons.css`, aplicado apenas aos emblemas identificados com `at-metric-icon`. Os cartões, valores, legendas e cálculos continuam nos componentes existentes. O quadro que identifica Professores foi mantido como conceito; os símbolos grandes dos banners e da navegação não foram trocados.

## Início

Frequência de hoje e Situação das turmas agora usam o mesmo cabeçalho, tipografia, espaçamento e seletor. Os títulos e subtítulos ficam em uma linha. Os seletores medem 210 × 46 px quando estão ao lado do texto. Quando o cartão fica estreito, o seletor desce e ocupa a largura disponível, evitando comprimir o título.

## Alunos

O seletor de ano dentro de Pesquisar alunos foi removido. A pesquisa ocupa a largura disponível e sobe com a retirada da linha do rótulo do ano. A lista segue o ano global da barra superior e continua reagindo ao evento de troca de ano.

Foram removidas somente a montagem e a escuta do seletor duplicado. Busca por nome, separação de Base Comum/Eletivas, situação, remanejamento e dados dos alunos foram preservados.

## Matrícula

Polos e sua descrição ficam à esquerda. Cadastrar novo polo fica na parte direita do cabeçalho, acima do selo de ano letivo. O selo continua mostrando o ano escolhido no sistema, sem valor fixo. Em telas estreitas, o cabeçalho e as ações se organizam em coluna.

## Arquivos

- `shared/app-shell.js` e o novo `shared/metric-icons.css`.
- `admin/dashboard.html` e `admin/dashboard.css`.
- `aluno/aluno.html`, `aluno/aluno.css` e `aluno/aluno.js`.
- `frequencia/frequencia.html` e `turmas/index.html`.
- `matricula/matricula.html` e `matricula/matricula.css`.
- `config/config.html`, `professores/area.html` e `relat/relat.html`.

A documentação anterior e os registros de escopo foram atualizados para refletir este ajuste.

## Verificação

- 74 testes existentes aprovados: proteção do cadastro de professor, Eletivas e área do professor, navegação com skeleton, PDFs com gráficos e integridade da Matrícula.
- Verificação adicional das funções reais de Alunos com troca do ano global, separação das turmas por ano e fallback do ano salvo.
- 34 emblemas associados aos 18 símbolos disponíveis; fragmentos SVG conferidos como XML válido.
- Todos os IDs e atributos dos controles foram mantidos, exceto o seletor de ano removido de Alunos.
- Comparação com a versão anterior confirma que somente os desenhos foram acrescentados ao arquivo do shell; as funções de navegação e os símbolos antigos permanecem iguais.
- 12 páginas verificadas quanto a IDs e referências; sintaxe dos 38 arquivos JavaScript e dos testes aprovada.
- Cálculos, dados, proteção do rascunho de professor, fichas de matrícula, impressão e exportação dos gráficos preservados.

A conferência desta etapa usa a estrutura HTML, os SVGs e testes de lógica. Não foi executada navegação visual no navegador.
