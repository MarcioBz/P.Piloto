# Listas de alunos, acesso lembrado e painel geral do Professor

Atualização de 10/12/2026 sobre a revisão anterior do AlunoTec. Os ajustes posteriores que removem colunas e alinham os selos estão em [Listas alinhadas](LISTAS-ALINHADAS.md).

## Alunos e Turmas

A atualização posterior removeu as colunas separadas de Turma da frequência e Eletiva vinculada em Alunos. Os vínculos continuam junto ao nome e o histórico do aluno permanece preservado.

O nome e os complementos agora ocupam faixas próprias na mesma linha. O nome tem mais espaço à esquerda; eletiva, origem e remanejamento ficam organizados à direita, com espaçamento consistente. A regra vale para Base Comum e Eletivas na aba Alunos e para as listas de alunos das turmas. Em telas estreitas, a tabela permite rolagem horizontal para conservar os nomes completos e a linha dos complementos.

A coluna **Ano/série** foi retirada da tabela de Alunos. Sua indicação aparece no canto direito do cabeçalho, junto da região do filtro de situação. Eletivas com alunos de séries diferentes apresentam as séries disponíveis nesse contexto.

Os controles **Presente**, **Ausente** e **Justificado** receberam um conjunto com contorno suave, ícones em áreas próprias e seleção verde, vermelha ou azul. O estado selecionado continua identificado por `aria-pressed`; os registros e as permissões não mudaram. As opções em modo de leitura mantêm legibilidade.

## Lembrar de mim

A falha não dependia de hospedagem: a API já emitia o cookie persistente, mas a entrada não restaurava o e-mail nem retomava a sessão ao retornar à página.

Com a opção marcada, o sistema guarda apenas o e-mail como preferência desse navegador e mantém a sessão validada pelo servidor por até sete dias. Ao voltar à entrada, verifica a sessão, o perfil e o e-mail no servidor antes de abrir o painel. Sem a opção, o formulário continua usando cookie de sessão e validade de até doze horas.

A senha não é salva em `localStorage`, `sessionStorage` ou backups escolares. Quando o navegador oferece o gerenciador nativo de senhas, ele pode salvar e preencher a credencial. A aplicação não força a autorização desse gerenciador. Navegadores sem essa API continuam funcionando com e-mail lembrado, cookie persistente e preenchimento padrão do formulário.

O fluxo foi testado em HTTP local, com endereço `127.0.0.1`. Use o servidor iniciado por `INICIAR.bat` e o mesmo endereço e porta para reaproveitar as preferências desse navegador. Sair encerra a sessão no servidor; o e-mail pode continuar preenchido para o próximo acesso. Desmarcar a opção remove a preferência da aplicação.

## Início e Relatórios gerais do Professor

O Início reutiliza o mesmo controlador e os componentes visuais do administrativo. Os cartões, gráficos, filtros de turma e últimas chamadas recebem os dados gerais da escola, incluindo a Base Comum. Os dois perfis compartilham `shared/dashboard-panels.css`, com escopo local, preservando os menus e as outras áreas. Alterações futuras dos cartões e painéis devem ser feitas nesse arquivo compartilhado.

Relatórios usa o mesmo catálogo, filtros, tabelas, gráficos e cálculos da Central de Relatórios. A consulta inclui a Base Comum e todas as eletivas da própria instituição, sem ficar limitada às eletivas atribuídas ao professor. O ano letivo selecionado e os períodos aplicados continuam disponíveis; uma atualização não descarta o filtro aplicado.

Essa ampliação é somente de consulta. O Professor continua sem os botões de imprimir, exportar e salvar PDF. Alterar frequência, diário e notas permanece restrito às turmas atribuídas ao seu cadastro, no ano e semestre corretos. Cadernos de outros professores e operações administrativas continuam protegidos.

A API `GET /api/teacher/school-overview` confirma a sessão docente e obtém a escola pelo vínculo validado no servidor. Parâmetros enviados pelo cliente não mudam a instituição consultada. A resposta inclui somente os campos escolares necessários aos indicadores e relatórios: não contém contas, credenciais, telefones, documentos pessoais ou configurações administrativas. O snapshot bruto continua indisponível ao Professor.

Os dados são mantidos em memória, sem reutilizar o cache de uma sessão administrativa anterior. Sessões inválidas, respostas de outra instituição e falhas de atualização não mantêm dados antigos disponíveis no painel.

## Instalação e validação

Atualize o projeto completo, incluindo frontend e backend. Preserve `backend/.env`, certificados e dados locais existentes; encerre o servidor com Ctrl+C, aplique os arquivos e abra novamente `INICIAR.bat`. Atualize o navegador com Ctrl+F5.

Esta atualização não exige um novo Supabase nem SQL manual. A estrutura protegida de credenciais introduzida na revisão anterior continua sendo criada automaticamente na inicialização, se ainda estiver ausente.

A suíte completa passou com **265 testes aprovados, nenhuma falha e três cenários pulados por plataforma ou modo de execução**. Os testes incluem leitura docente geral com duas instituições, restrições de escrita e cadernos, comparação dos cálculos administrativos/docentes, dados históricos, cookies persistentes, preenchimento de acesso e atualização dos componentes reais em DOM controlado. As 13 páginas e os 118 arquivos JavaScript/testes passaram pelas verificações de recursos, IDs e sintaxe.

Não houve acesso ao Supabase em produção nem uso das credenciais reais da equipe. Os testes de interface em DOM controlado não representam uma inspeção visual completa em navegador. A aparência final deve ser conferida na instalação Windows e nos tamanhos de tela usados pela equipe.
