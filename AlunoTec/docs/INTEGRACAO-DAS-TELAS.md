# Integração das telas com o backend recebido

Nota da atualização seguinte: os acessos agora usam e-mail e senha individual. Consulte [SINCRONIZACAO-CONTAS-E-AVISOS.md](SINCRONIZACAO-CONTAS-E-AVISOS.md) para a regra atual e as instruções de ativação.

Nota de atualização: as permissões e o acesso institucional à Matrícula descritos nesta etapa foram ampliados. Consulte a matriz atual em [ACESSOS-E-ELETIVAS.md](ACESSOS-E-ELETIVAS.md).

Base: `AlunoTec.zip`, fornecido nesta conversa, SHA-256 `fb6a998a4bf7a4297a21a3bd96ad9d40a1c3247770aa392d1d3a0fea29d772f9`.

## Como atualizar e usar

1. Encerre o servidor no terminal com Ctrl+C.
2. Copie os arquivos atualizados sobre a pasta atual do projeto. Preserve a pasta `backend/data` e o seu `backend/.env`; eles contêm o banco, a chave dos códigos e a configuração em uso.
3. Execute novamente `INICIAR.bat` e abra `http://127.0.0.1:3000`.
4. Na primeira configuração, um fundador cadastra a escola em Instituição e vincula os administradores. Depois, a administração da escola cadastra Turmas/Eletivas e Professores. Consulte [FUNDADORES-E-PERMISSOES.md](FUNDADORES-E-PERMISSOES.md).
5. Para usar seu nome e sua foto, abra Editar perfil. Esses dados permanecem associados à conta neste navegador.

## Correções

| Problema recebido | Comportamento após o ajuste |
|---|---|
| Nome e foto globais, inclusive importados da cópia da escola | Perfil online isolado por identidade da conta. As cópias no cliente e na API excluem dados de apresentação e acessibilidade. O perfil local legado não foi apagado. |
| Painel azul fixo sobre todas as páginas e sobre o botão de acessibilidade | Ações de cópia como cartão verde em Dados e cópia de segurança. A primeira gravação é automática quando o banco está vazio e a origem da escola está correta. |
| Professores envia o administrador de volta ao login quando falta a escola | Orientação de primeira configuração e botão Cadastrar instituição. A autorização administrativa continua sendo verificada pela API. |
| Título longo e descrição cortados no banner de Instituição | Título Instituição, descrição curta e altura adaptável, reutilizando o banner, o ícone e a frase compartilhados. |
| Matrícula aceita somente a entrada local | Administrador online pode consultar e salvar polos e matrículas após validação da sessão no servidor. Visitantes, agentes e professores continuam bloqueados nessa tela. |
| Sair usa um adaptador sem o token CSRF carregado em algumas páginas | A saída administrativa encerra a sessão pelo cliente de sincronização; a área do professor mantém seu adaptador próprio. |

A verificação da conta também prepara o repositório de matrículas usado pelo seletor de alunos em Turmas. Os formulários, a ficha de saúde, os IDs, o histórico e as impressões existentes são reaproveitados.

## Preservação dos dados

A atualização não executa migrações destrutivas e não modifica o `.env` recebido. Nenhum banco real foi iniciado durante o desenvolvimento. A validação da API usa contas, códigos e SQLite descartáveis em diretório separado.

O perfil global antigo deixa de ser aplicado à conta online, mas permanece salvo para a entrada local. Os novos perfis usam `alunotec.profile.account.v1:<identidade>`. A chave de acessibilidade também é local. Os dados escolares continuam nas chaves existentes e em `app_state`, com as revisões do backend recebido.

Uma troca de escola não apaga nem envia automaticamente os cadastros da escola anterior. Diferenças de revisão pausam o envio. Copiar uma versão do servidor para o dispositivo requer confirmação e registra previamente o estado anterior em um diário de recuperação. Falhas durante a substituição restauram a cópia anterior; uma interrupção é recuperada antes dos controladores na próxima abertura. Gravações sem mudanças não criam revisões extras.

## Arquivos principais

- `shared/backend-state.js`: identidade, isolamento de preferências, seleção das chaves compartilhadas e recuperação de cópias.
- `shared/profile.js`, `shared/access.js` e `shared/app-shell.js`: perfil por conta, verificação de sessão e saída autenticada.
- `shared/backend-auth.js`, `shared/backend-client.js` e `shared/backend-client.css`: entrada, salvamento automático, conflitos e ações manuais na página de cópias.
- `backend/server.js`: metadados de escola/escopo na sessão e exclusão de preferências pessoais nas cópias.
- `matricula/matricula.js`, `matricula/matricula.html`, `matricula/matricula.css` e `shared/enrollment-store.js`: acesso administrativo ao cadastro existente e apresentação da verificação de conta.
- `inst/inst.html`, `inst/inst.js` e `inst/inst.css`: banner, descrição e comunicação do cadastro da instituição.
- `config/teachers.js` e `config/config.html`: orientação para o cadastro da escola.
- HTMLs internos e login: novas dependências compartilhadas e versões dos arquivos modificados para evitar cache antigo.
- `tests/backend-integration.cjs`, `tests/backend-runtime.cjs` e `tests/helpers/backend-dom.cjs`: testes dos controladores e da API real.
- `tests/login.cjs`, `tests/helpers/teachers-dom.cjs`, `tests/scope.py` e `tests/preserved-files.json`: atualização dos testes para a base recebida e conferência do escopo.

## Verificações e limites

Foram aprovados 13 cenários de integração dos controladores e 6 da API real com SQLite. Também passaram as verificações existentes de matrículas (19), login/recuperação (12), encaixe do login (10), professores/eletivas (37), acessibilidade/skeleton/PDF (36), referências, sintaxe e preservação de arquivos.

Os testes de interface usam DOM e medidas controlados. Não houve renderização em navegador nesta atualização; a conferência visual no notebook continua manual.

Este ajuste trata do fluxo e da apresentação das telas apontadas. As pendências identificadas na análise anterior do backend recebido — frequência do professor para o agente, exclusão de professor, limites da API para o agente e provedor de recuperação por e-mail — não são alteradas nesta etapa. Os testes dos adaptadores existentes não equivalem à validação dessas integrações completas no backend recebido.
