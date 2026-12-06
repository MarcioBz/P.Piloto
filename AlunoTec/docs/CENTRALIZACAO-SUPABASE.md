# Centralização do AlunoTec

Esta revisão substitui a arquitetura parcial: contas e sessões não ficam mais no SQLite quando o modo PostgreSQL está ativo. O Node continua executando a aplicação; o banco central fica no projeto Supabase que já existe, na região São Paulo.

## O que mudou

| Dados | Armazenamento no modo central |
| --- | --- |
| Contas, hashes e salts | `alunotec.users` |
| Sessões e CSRF | `alunotec.sessions` |
| Instituições e professores | `alunotec.institutions`, `alunotec.teachers` |
| Códigos preservados e revogados | `alunotec.revoked_teacher_codes` e metadados privados |
| Frequência, diário e notas docentes | `alunotec.teacher_workbooks` |
| Cadastros escolares, turmas, matrículas e fichas | `alunotec.app_state` |
| Autor das alterações | `alunotec.audit_events` |
| Leitura e limpeza individual dos avisos | `alunotec.notification_receipts` |
| Desafios e tentativas de recuperação | `alunotec.password_recovery` |
| Histórico e identificação da migração | `alunotec.migration_log` |

A autenticação permanece na API Node, usando e-mail e senha. O banco das contas é PostgreSQL; o projeto não usa a aba Supabase Authentication para autenticar. Os três fundadores gerenciam todas as escolas. Administradores comuns ficam vinculados à própria escola e não criam administradores ou novas escolas. As permissões de relatório e a troca obrigatória da senha inicial permanecem. Veja [FUNDADORES-E-PERMISSOES.md](FUNDADORES-E-PERMISSOES.md).

## Uma vez, no computador que tem os dados atuais

Se a instalação já foi migrada, não repita este roteiro de importação. A atualização de permissões exige apenas o pacote de código, a configuração do novo Gmail remetente e o reinício do servidor.

1. Preserve a pasta atual. Se já modificou `.env` ou `backend/data` depois de enviar o projeto para revisão, traga essas versões atuais para a pasta nova antes de migrar.
2. Pare o Node antigo com `Ctrl+C`.
3. Execute `CONFIGURAR-CONEXOES.bat`.
4. Para PostgreSQL, abra seu projeto Supabase e clique em **Conectar**. Selecione **Session pooler**, na porta 5432. Copie a URI para o configurador. Se vier com `[YOUR-PASSWORD]`, informe no próximo campo a senha do banco que escolheu ao criar o projeto.
5. Execute `MIGRAR-PARA-SUPABASE.bat`, confira as quantidades e confirme a importação.
6. Execute `INICIAR.bat` e abra `http://127.0.0.1:3000/index.html`.

Não copie a URI ou a senha para o `.env.example`; o configurador grava somente em `.env`. A senha do banco, a Secret key e a senha do Gmail são credenciais diferentes. Nesta arquitetura, a Secret key da primeira fase não é necessária para a conexão da aplicação.

O migrador cria o esquema `alunotec`, que pode ser selecionado no editor de tabelas do Supabase. Não é necessário apagar o projeto nem executar novamente o SQL antigo das duas tabelas públicas.

## Preservação

Antes de importar, o migrador verifica a integridade do SQLite e seus vínculos. Cria um backup em `backend/backups`. Preserva contas, salts e hashes de senha, sessões, identificadores, vínculos, chamadas, diário, notas, cadastros e notificações.

A criação das tabelas e a importação pertencem a uma transação. Uma falha não deixa metade dos dados importados. Um registro remoto com o mesmo identificador e conteúdo diferente interrompe a migração sem substituir a versão remota. Repetir uma cópia já importada não desfaz mudanças feitas depois.

`backend/data/alunotec.sqlite` e `code.key` não são apagados. No modo central, o Node consulta o PostgreSQL e não abre esse SQLite como alternativa em caso de falha. As tabelas públicas `alunotec_school_state` e `alunotec_audit_events` também permanecem intactas; os dados existentes nelas são incorporados quando compatíveis.

Dados que estejam exclusivamente no navegador não podem ser extraídos de um ZIP. A sincronização e a cópia de segurança do site continuam disponíveis e devem ser usadas para preservar uma cópia local diferente da cópia escolar.

## Outros computadores

Depois da migração inicial, use a mesma `DATABASE_URL` e a mesma versão do backend. Não migre novamente uma cópia antiga de outro computador. As contas, senhas, sessões, avisos e dados serão os mesmos porque ambos apontam para o banco central.

Para desenvolvimento, cada notebook pode iniciar seu próprio Node consultando o mesmo banco. Para os usuários da escola, uma aplicação hospedada fornece um único endereço; hospedagem é uma etapa separada. O envio de e-mails depende da configuração Gmail no backend que atende à solicitação.

## E-mail

O remetente é **Aluno.Tec2K26@gmail.com**, definido em `GMAIL_USER` e `GMAIL_APP_PASSWORD` do `.env`. A senha de aplicativo deve ser gerada nessa conta Google. Márcio e Estevam permanecem com seus logins e senhas pessoais; o terceiro endereço também é fundador. Somente os três fundadores podem cadastrar administradores. Os e-mails de senha inicial e recuperação chegam ao endereço individual de cada usuário.

O envio gera uma senha inicial individual, válida por 24 horas, com troca obrigatória. O mesmo banco registra que a senha já foi emitida, e o bloqueio por conta impede que dois servidores emitam convites iniciais simultaneamente para a mesma conta.

## Verificação

`TESTAR-SUPABASE.bat` faz apenas leituras e não envia e-mails. Primeiro confirma a conexão PostgreSQL e depois informa se a migração foi concluída. `/api/health`, nesta revisão, consulta o banco e mostra `centralized: true` no modo central.

Os testes usam PostgreSQL real em WebAssembly e dados fictícios. Eles verificam login, sessões, alterações e encerramento de acesso compartilhados por dois servidores, conflito de revisão, permissões, recuperação com tentativas limitadas, consumo único de código, migração idempotente, rollback e preservação do SQLite. Isso não substitui o teste da URI e do Gmail reais no seu computador.

Os testes adicionais exercitam três fundadores, duas escolas com dados separados, administradores vinculados, bloqueio de elevação de privilégio e seleção de escola com salvamento prévio e renovação de sessão. Os cenários interativos do configurador verificam também que mudar o Gmail preserva a URI PostgreSQL e o certificado. A conexão com o Supabase real e o envio pelo novo Gmail dependem das credenciais preenchidas no seu computador.

O configurador reconhece os dois marcadores do painel, `[YOUR-PASSWORD]` e `[YOUR-DATABASE-PASSWORD]`, e pede a senha em um campo separado.
