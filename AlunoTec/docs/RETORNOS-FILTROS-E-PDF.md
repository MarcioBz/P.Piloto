# Retornos, filtro de situação e gráficos no PDF

## Alterações

- Frequência: o retorno para as turmas fica entre os indicadores e o cartão Chamada de frequência, à esquerda, seguindo o estilo do botão de Turmas. O identificador, a ação de retorno e a seleção de Base Comum/Eletivas foram preservados.
- Alunos: o retorno recebeu o mesmo componente visual e uma distância de 20 px até o próximo cartão.
- Turmas: o botão existente usa o estilo compartilhado, com o mesmo símbolo e comportamento.
- Alunos: o filtro de situação passa a usar o seletor personalizado já existente, com opções em verde, indicador da seleção e navegação pelo teclado. O mesmo campo atende Base Comum e Eletivas, mantendo Todos, Ativos, Inativos e Remanejados.
- Relatórios: o download em PDF inclui os gráficos disponíveis na opção escolhida, mesmo quando o painel de análise está recolhido. Realidade de sala e de sistema incluem a evolução da frequência; as outras opções com análise incluem também Situação Geral. O relatório individual permanece sem gráfico, como na tela.
- Matrícula: o cabeçalho utiliza o mesmo `shared/banner.css` das outras abas, com a imagem de sala, o degradê verde, a tipografia e o tamanho de ícone compartilhados. O símbolo é a ficha de cadastro já usada no menu.
- A frase do banner de Matrícula é “Cada matrícula é o começo de uma história de oportunidades.” e usa o mesmo componente `hero-quote` das outras abas, incluindo a linha decorativa e a adaptação para telas menores.
- O botão Cadastrar novo polo fica acima do título Polos, alinhado à esquerda dentro do cartão da lista. Seu identificador e a abertura do formulário de cadastro permanecem os mesmos.

## Exportação

Os gráficos são desenhados como vetores no próprio gerador PDF existente, sem dependências externas. Os percentuais, cores, legendas, datas e períodos sem chamada vêm do mesmo modelo usado na tela. A exportação utiliza os filtros aplicados, não as datas ainda em edição.

As figuras ficam após a tabela, em páginas com o timbre existente. Cada figura é mantida inteira, sem cortes entre páginas. A paginação das tabelas e o rodapé somente na última página foram preservados. Quando não há gráfico, o PDF produzido é idêntico ao da versão anterior para os mesmos dados.

## Arquivos

Arquivos de aplicação modificados:

- `frequencia/frequencia.html`
- `aluno/aluno.html`
- `aluno/aluno.js`
- `turmas/index.html`
- `shared/responsive-shell.css`
- `relat/relat.html`
- `relat/relat.js`
- `matricula/matricula.html`
- `matricula/matricula.css`

Arquivos de verificação adicionados: `tests/reports-pdf.cjs` e `tests/helpers/report-data.cjs`. O manifesto de preservação e seu verificador foram atualizados para registrar este escopo.

## Validação

- 97 testes e verificações automatizadas aprovados: exportação, calendários, skeleton, área do professor, login, encaixe do login e integridade da matrícula.
- 12 páginas verificadas quanto a identificadores e referências; 38 arquivos JavaScript verificados quanto à sintaxe.
- Nove PDFs de teste gerados com dados fictícios: visão geral, sala, individual, comparativo, semanal, mensal, ausências, um único dia e tabela extensa.
- PDFs A4 lidos e renderizados para inspeção visual; conferidos gráficos, legendas, lacunas entre períodos, tabela com 75 linhas, paginação e rodapé. O cenário extenso possui dez páginas e inclui os gráficos na última.
- Exportação sem gráficos comparada byte a byte com a versão anterior, sem diferenças.
- Interface conferida pela estrutura HTML, ordem dos estilos e reutilização dos controles existentes. Não foi executada uma navegação visual no navegador nesta etapa.

Os dados fictícios existem apenas nos testes. Esta alteração não grava, migra nem modifica cadastros, matrículas ou chamadas.

## Ajuste posterior de posicionamento e Matrícula

Esta etapa corrige a posição do retorno da Frequência para o espaço entre os indicadores e Chamada de frequência, padroniza o cabeçalho da Matrícula e coloca Cadastrar novo polo acima de Polos. Somente `frequencia/frequencia.html`, `matricula/matricula.html` e um complemento ao final de `matricula/matricula.css` foram alterados na aplicação, em relação ao ZIP AlunoTec-Retornos-e-PDF (versão 6).

Foram repetidos os 19 testes de integridade da matrícula e a conferência de IDs, referências e sintaxe das 12 páginas e 38 arquivos JavaScript. Também foram conferidas a ordem e a hierarquia dos elementos no HTML, a preservação dos identificadores e a reutilização do banner existente. Não foi executada navegação visual no navegador nesta etapa.
