> Nota histórica: as regras de login e escopo deste documento foram substituídas por [Login, perfis e permissões](LOGIN-PERFIS-E-PERMISSOES.md).

# Acessos e vínculo de eletivas — 04/12/2026

Nota da atualização seguinte: os acessos agora usam e-mail e senha individual. Consulte [SINCRONIZACAO-CONTAS-E-AVISOS.md](SINCRONIZACAO-CONTAS-E-AVISOS.md) para a regra atual e as instruções de ativação.

Os três fundadores, o vínculo dos administradores e os limites de cadastro estão em [FUNDADORES-E-PERMISSOES.md](FUNDADORES-E-PERMISSOES.md).

## Perfis aplicados

| Perfil | Abas disponíveis | Edição | Relatórios |
|---|---|---|---|
| Administrativo | Todas | Completa na própria escola; fundadores têm acesso global | Consulta, PDF, Excel e impressão |
| Institucional | Início, Frequência, Alunos, Turmas, Relatórios e Matrícula | Frequência, Alunos, Turmas e Matrícula | Somente consulta |
| Visitante | Início e Relatórios | Sem edição | Somente consulta |
| Professor | Início, Relatórios e Eletivas | Registros das eletivas vinculadas ao seu código | Somente consulta das suas turmas |

O Institucional não tem os itens independentes Eletivas, Instituição e Professores. Ele continua podendo gerenciar as turmas e os alunos pela área Turmas, conforme autorizado. No código do backend, Institucional corresponde a AGENTE_EDUCACIONAL e Visitante a CONVIDADO.

Menu, atalhos e acesso direto por URL seguem a mesma matriz. A API conserva a verificação por sessão e CSRF: o Institucional não substitui dados de professores/instituição/configurações administrativas. O envio de seus cadastros é combinado com o estado atual, preservando as demais informações da escola.

Visitante mantém a entrada local existente e consulta a cópia deste navegador. Ao entrar como Visitante, a conta online anterior é encerrada; não é criado um acesso público ao banco da escola.

## Eletivas

1. Um fundador cadastra a instituição e vincula o administrador à escola, caso ainda não exista.
2. Em Turmas → Eletivas, crie as turmas no ano letivo correto.
3. Em Professores, abra o cadastro, confira ano/semestre e selecione as eletivas.

Antes de consultar o catálogo remoto, o cadastro de professores espera a confirmação do salvamento das turmas. Ao abrir o seletor, a lista é atualizada novamente e o preenchimento do professor permanece intacto. Uma gravação concluída no servidor durante a troca de página é reconhecida sem criar um conflito quando as cópias são iguais.

No modo local, o seletor usa o cadastro local mesmo que a configuração da API esteja habilitada. Cadastros antigos sem ano explícito usam o ano da cópia escolar na projeção do catálogo; a consulta não regrava os registros antigos. Uma falha de sincronização mostra o erro e preserva os dados, em vez de afirmar que o catálogo está vazio.

## Área do professor e relatórios

O login docente confirma a identidade na API, não guarda o código no navegador e abre seu Início. As três abas reutilizam o menu, o cabeçalho, os cartões e o banner existentes. Início e Relatórios consultam somente os cadernos autorizados de cada turma, ano, semestre e bimestre. Não acessam a cópia geral de alunos/matrículas do navegador. Respostas fora do professor/período são recusadas; filtros refazem a consulta.

O servidor preserva diários, notas e chamadas de outros professores. As opções de PDF, Excel e impressão de relatórios são ocultadas para perfis de consulta e suas ações também são verificadas no controlador. A folha de impressão desses relatórios aplica a mesma restrição. Os recursos de edição da Eletiva e a exportação administrativa foram conservados.

As guias do navegador mostram apenas o nome da página, inclusive quando uma turma é aberta/fechada ou quando o professor muda entre Início, Relatórios e Eletivas. As referências dos arquivos afetados receberam uma nova versão para evitar cache antigo.

## Atualização

1. Encerre o servidor com Ctrl+C.
2. Copie os arquivos deste pacote para o projeto, preservando seu backend/.env e toda a pasta backend/data. Não apague o banco nem a chave dos códigos.
3. Execute novamente INICIAR.bat e abra http://127.0.0.1:3000. Faça login no perfil que deseja conferir.

O pacote não inclui um banco novo e não executa migrações destrutivas. A configuração recebida foi mantida. Não é preciso recriar a escola ou os professores para aplicar as permissões.

## Validação e limites

- `node --test tests/*.cjs`: 125 entradas de teste aprovadas; inclui API real com SQLite temporário, credenciais fictícias, limites do Institucional, isolamento docente, sincronização antes do vínculo, consulta local/remota, títulos e bloqueio dos botões de relatório.
- `python tests/verify-files.py`: referências, IDs e sintaxe dos arquivos.
- `python tests/scope.py`: hashes de preservação, CSS-base da Matrícula, importação CSV e estrutura das duas fichas.

Os testes de interface usam DOM controlado; esta atualização não teve conferência visual em navegador. Os testes antigos com adaptadores não comprovam a integração completa de frequência professor → agente no backend recebido. Essa integração, a falha antiga de exclusão de professor e o provedor de recuperação por e-mail continuam pendências anteriores; esta revisão aplica os limites da API do Institucional e os fluxos descritos acima.

## Arquivos modificados ou adicionados

Lista relativa à pasta AlunoTec da versão anterior entregue:

- `README.md`
- `admin/dashboard.html`
- `admin/dashboard.js`
- `aluno/aluno.html`
- `aluno/aluno.js`
- `backend/server.js`
- `config/backup.html`
- `config/config.html`
- `config/teachers.js`
- `docs/ACESSOS-E-ELETIVAS.md`
- `docs/INTEGRACAO-DAS-TELAS.md`
- `eletivas/eletivas.html`
- `eletivas/eletivas.js`
- `frequencia/frequencia.html`
- `frequencia/frequencia.js`
- `index.html`
- `inst/inst.html`
- `inst/inst.js`
- `login/teacher-login.js`
- `matricula/matricula.html`
- `matricula/matricula.js`
- `professores/area.css`
- `professores/area.html`
- `professores/area.js`
- `professores/overview.js`
- `relat/relat.html`
- `relat/relat.js`
- `shared/access-control.css`
- `shared/access.js`
- `shared/app-shell.js`
- `shared/backend-auth.js`
- `shared/backend-client.js`
- `shared/backend-state.js`
- `shared/banner.js`
- `shared/navigation-skeleton.js`
- `shared/permissions.js`
- `tests/backend-integration.cjs`
- `tests/backend-runtime.cjs`
- `tests/helpers/backend-dom.cjs`
- `tests/helpers/teachers-dom.cjs`
- `tests/login.cjs`
- `tests/permissions.cjs`
- `tests/preserved-files.json`
- `tests/reports-pdf.cjs`
- `tests/scope.py`
- `tests/teacher-overview.cjs`
- `turmas/index.html`
- `turmas/script.js`
