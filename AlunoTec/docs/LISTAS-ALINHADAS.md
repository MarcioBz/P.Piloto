# Listas de alunos e frequência alinhadas

Atualização de 10/12/2026, aplicada sobre a versão anterior do projeto.

## Alunos

A tabela agora tem quatro colunas: Nº, Nome do aluno, Status e Ações. Foram removidas as colunas separadas **Eletiva vinculada** e **Turma da frequência**. Os vínculos continuam nos complementos junto ao nome, e os dados completos permanecem disponíveis nas consultas e no histórico.

Os complementos usam três posições de largura consistente: eletiva, origem e remanejamento. Assim, os selos ficam alinhados verticalmente entre as linhas. Alunos remanejados recebem **Remanejado**, em azul; os demais recebem **N/remanejado**, em verde. O estado Ativo/Inativo continua independente dessa indicação.

A organização também vale para Turmas, tanto na Base Comum quanto nas turmas de eletiva, e para a lista da aba Eletivas. Nomes completos mantêm espaço próprio. Textos longos dos complementos podem ser consultados pelo título do selo; em telas menores, a tabela permite rolagem horizontal para conservar a organização.

## Frequência

O nome do aluno passa a ocupar o espaço restante da tabela. Número, origem, eletiva, chamada, anexo e ações usam larguras mais compactas. Os botões de presença mantêm seus ícones e suas cores, com medidas menores e menos espaço entre os controles.

Todos os nomes apresentam o selo de remanejamento na mesma posição. A indicação usa a situação do aluno para a data consultada; um remanejamento futuro não é antecipado na apresentação.

Os campos de anexo, a edição individual e os botões de salvar/cancelar continuam presentes. Nenhuma chamada, matrícula, turma, conta ou histórico é alterado por essa revisão visual.

## Aplicação e validação

Atualize os arquivos do projeto e recarregue com Ctrl+F5. Esta revisão não altera arquivos executáveis do backend e não exige SQL ou alteração no Supabase. Preserve a configuração e os dados de execução existentes.

A suíte completa terminou com **268 testes aprovados, nenhuma falha e três cenários pulados por modo ou plataforma**. Os testes novos exercitam os três complementos das listas, o selo antes/depois da data de remanejamento, a renderização das quatro células da tabela de Alunos e o selo da Frequência. As 13 páginas e os 118 arquivos JavaScript/testes passaram pelas verificações de referências, IDs e sintaxe.

A validação de componentes usa DOM controlado; não representa inspeção visual completa no navegador Windows. A conferência do visual final continua necessária na instalação da equipe.
