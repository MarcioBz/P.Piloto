# Visual dos pop-ups e formulários da Matrícula

Os diálogos da Matrícula são filhos do `body`, enquanto a fonte do sistema estava definida apenas dentro de `.app`. Isso fazia os títulos, rótulos e botões desses diálogos usarem a fonte padrão do navegador. A fonte do AlunoTec agora alcança também os pop-ups e a consulta de alunos existentes.

## Alterações

- Cabeçalhos verdes com ícones nos pop-ups de cadastro e exclusão de polo, confirmação e matrícula.
- Tipografia, botões, espaçamentos e estados de foco padronizados.
- Pesquisa de alunos com uma única indicação de foco na caixa externa, sem o retângulo interno no campo de digitação.
- Grupos das duas fichas apresentados em cartões com títulos destacados; campos de texto, observações e alternativas seguem o mesmo padrão verde.
- Adaptação dos cabeçalhos, ações e cartões para telas menores.

O seletor de datas e os menus personalizados existentes continuam em uso. Todas as perguntas, alternativas, identificadores, atributos e regras de preenchimento das duas fichas foram preservados. Os novos estilos são restritos à tela: as fichas para impressão mantêm a tipografia e o layout anteriores.

## Arquivos

- `matricula/matricula.html`: composição dos cabeçalhos e atualização da referência do CSS.
- `matricula/matricula.css`: complementos visuais limitados à Matrícula, mantendo todo o CSS anterior como base.
- `tests/preserved-files.json` e `tests/scope.py`: registro do escopo autorizado.

## Verificação

- 19 testes de integridade da Matrícula aprovados, incluindo polos, fichas, pesquisa, vínculos, edição, impressão e persistência.
- 12 páginas conferidas quanto a IDs e referências; sintaxe dos 38 arquivos JavaScript e testes aprovada.
- Comparação com a entrega anterior confirma os mesmos IDs e atributos dos controles. Os arquivos de campos, lógica da matrícula, impressão, armazenamento, calendário e seletores permanecem idênticos.
- Os cartões recuperados do Início e as outras abas permanecem intactos.
- Conferência da estrutura HTML e dos complementos CSS; não foi executada navegação visual no navegador nesta etapa.
