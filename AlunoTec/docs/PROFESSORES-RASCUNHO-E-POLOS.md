# Proteção do cadastro de professor e ajustes dos polos

## Professor

O pop-up de cadastro e edição não fecha ao clicar no fundo da tela. Cancelar, o X e Esc verificam se o formulário foi alterado antes de sair.

Quando existem alterações não salvas, o aviso oferece Continuar preenchendo e Descartar e sair. Continuar, fechar o aviso pelo X ou pressionar Esc mantém os campos e as eletivas dos dois semestres. Apenas o descarte confirmado fecha o editor e limpa o rascunho.

A comparação considera nome, disciplina, status e os vínculos dos dois semestres. Abrir e cancelar sem editar, trocar somente o semestre visível ou desfazer as mudanças não gera um aviso desnecessário. Durante o salvamento, o editor permanece protegido. Uma falha ao salvar mantém os dados preenchidos.

O aviso usa os componentes visuais existentes de Professores, com ações adaptadas para telas estreitas. O código de acesso, as regras de cadastro, o armazenamento e o serviço existente não foram modificados. A proteção mantém o rascunho no formulário enquanto ele está aberto; não cria outro cadastro ou um armazenamento paralelo.

## Matrícula

Os quatro indicadores seguem a família SVG compartilhada: escola para Polos cadastrados, alunos para Alunos matriculados, elos para Vinculados a turmas e relógio para Aguardando turma. O refinamento visual comum das abas está documentado em `INDICADORES-E-CABECALHOS.md`.

O cabeçalho Polos e sua descrição ficam à esquerda. Cadastrar novo polo fica à direita, acima do selo de ano letivo, antes dos cartões. Os espaçamentos foram ajustados para computador e celular; o cadastro continua usando o mesmo botão e formulário.

## Arquivos

Aplicação: `config/config.html`, `config/teachers.js`, `config/teachers.css`, `matricula/matricula.html` e `matricula/matricula.css`.

Verificações: `tests/teacher-form.cjs`, `tests/helpers/teachers-dom.cjs`, `tests/scope.py` e `tests/preserved-files.json`. A documentação de retornos e polos também foi atualizada.

## Validação

- 11 testes novos executam o controlador real do cadastro e o armazenamento local em um DOM controlado, com dados fictícios: clique fora, Cancelar, X, Esc, manter e descartar, edição, reversão de alterações, vínculos dos semestres e salvamento em andamento ou com falha.
- 26 testes existentes de Eletivas e da área do professor continuam aprovados.
- 19 testes de integridade da Matrícula aprovados.
- 12 páginas verificadas quanto a IDs e referências; sintaxe dos 38 arquivos JavaScript e dos testes aprovada.
- Confirmados os mesmos IDs e atributos dos controles da Matrícula, a ordem do título e botão e a escala dos quatro ícones. Campos, impressão, cadastro de turmas, serviços, navegação e cartões do Início permanecem intactos.

Os testes com DOM controlado não avaliam CSS ou o comportamento nativo de um navegador. Não foi executada navegação visual no navegador nesta etapa.
