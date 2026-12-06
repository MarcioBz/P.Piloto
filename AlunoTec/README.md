# AlunoTec — banco central no Supabase

O servidor Node.js continua abrindo o sistema. No modo central, contas, senhas protegidas, sessões, cadastros, registros docentes e notificações ficam no PostgreSQL do Supabase. O SQLite antigo é preservado para backup e migração; não é usado como substituto quando o banco central está indisponível.

## Preparar a atualização

Para corrigir as faixas da imagem e os saltos do formulário ao atualizar a entrada, aplique [docs/RECARGA-DO-LOGIN.md](docs/RECARGA-DO-LOGIN.md).

Se a migração já foi concluída, use o pacote pequeno e siga [docs/FUNDADORES-E-PERMISSOES.md](docs/FUNDADORES-E-PERMISSOES.md). Não repita a importação. Preserve o `.env`, o certificado e os dados locais em uso.

Para uma primeira centralização:

1. Encerre o servidor antigo com `Ctrl+C`.
2. Extraia a pasta `AlunoTec` inteira. Preserve seu `backend/.env` e a pasta `backend/data` atuais se você alterou configurações ou cadastros depois de enviar o projeto para revisão.
3. Abra `CONFIGURAR-CONEXOES.bat`. Para centralizar, escolha **S** na pergunta sobre PostgreSQL. No projeto Supabase existente, abra **Conectar → Session pooler** e copie a URI. Ela começa com `postgresql://`; não é a URL HTTPS nem uma chave de API. Se a URI vier com `[YOUR-PASSWORD]`, o configurador pede a senha do banco separadamente e codifica os símbolos corretamente.
4. Execute `MIGRAR-PARA-SUPABASE.bat`. Ele mostra as quantidades, pede confirmação, salva um backup local e importa os registros em uma transação. Não apaga o SQLite nem as duas tabelas antigas do Supabase.
5. Execute `INICIAR.bat` e abra **http://127.0.0.1:3000/index.html**. Mantenha a janela aberta.

A primeira execução dos atalhos prepara a dependência PostgreSQL com `npm ci`. Requer Node.js **22.16 ou superior**; Node.js 24 é recomendado. As perguntas do configurador permanecem visíveis; as credenciais são digitadas de forma oculta.

## Qual arquivo preencher

O servidor lê apenas **`backend/.env`**. O `.env.example` é um modelo sem segredos reais. O configurador preenche `DATABASE_URL` e `ALUNOTEC_STORAGE=postgres`, preservando as outras configurações. As variáveis `SUPABASE_URL` e `SUPABASE_SECRET_KEY` da primeira fase podem permanecer no `.env`, mas não são usadas pelo modo central.

A senha de PostgreSQL é a senha do banco definida na criação do projeto Supabase. Ela é diferente da senha do Gmail e da Secret key da API. Se não lembrar dela, redefina a senha do banco no painel do projeto; não é necessário apagar o projeto.

## E-mails e acesso

Os fundadores definidos em `backend/admin-emails.json` são **marcio.bezerramd@gmail.com**, **nobreestevan@gmail.com** e **Aluno.Tec2K26@gmail.com**. Os três gerenciam todas as escolas e podem cadastrar administradores, logins institucionais e professores. Somente os fundadores cadastram novas escolas e administradores.

Administradores comuns cuidam somente da escola vinculada pelos fundadores. Podem criar logins institucionais em **Dados e cópia de segurança → Contas de acesso** e professores na aba **Professores**. Institucionais e professores não criam contas nem escolas. O fundador escolhe a escola a gerenciar na aba **Instituição**, usando **Selecionar escola**.

A autenticação continua na API Node com e-mail e senha individual; as contas ficam no esquema privado `alunotec`, não na aba Authentication do Supabase. Os três fundadores entram pela opção administrativa do login.

O Gmail remetente é **Aluno.Tec2K26@gmail.com**, configurado em `GMAIL_USER` e `GMAIL_APP_PASSWORD` do `.env`. Gere a senha de aplicativo nessa conta Google e informe-a no configurador local. Trocar o remetente não altera as senhas de acesso de Márcio ou Estevam. As senhas iniciais e os códigos de recuperação são enviados ao e-mail individual do usuário cadastrado. As senhas iniciais valem por 24 horas e exigem troca no primeiro acesso. O código de cinco dígitos continua como identificador, não substitui o login por e-mail e senha.

O login administrativo do Márcio foi corrigido para esse mesmo endereço. A inicialização atualiza a conta existente sem trocar seu identificador; o acesso passa a usar uma senha enviada ao endereço corrigido. Para atualizar uma instalação já migrada, siga [docs/CORRECAO-EMAIL-MARCIO.md](docs/CORRECAO-EMAIL-MARCIO.md).

## Verificar a conexão

Execute `TESTAR-SUPABASE.bat`. O teste não altera dados e não envia e-mails. Ele distingue conexão válida de migração pendente.

Depois de iniciar, `/api/health` deve informar `database: "supabase-postgres"`, `centralized: true` e `cloudConnected: true`. Nessa versão, o diagnóstico consulta o banco central; não simula uma conexão.

No terminal do VS Code, use `cd backend`, `npm ci` e `npm start`. No PowerShell, execute o atalho com `.\INICIAR.bat`. No Explorador do Windows, dê dois cliques no arquivo.

## Outro computador

Depois da migração inicial, o outro computador precisa do mesmo projeto atualizado e da mesma `DATABASE_URL`. Não precisa copiar o SQLite nem migrar novamente uma cópia antiga. Ambos consultam as mesmas contas, sessões e dados; a chave dos identificadores também fica centralizada. Cada backend que envia e-mails precisa da configuração Gmail ou deve ser substituído pelo mesmo backend hospedado.

Preferências de acessibilidade, foto local e outras preferências pessoais continuam no navegador. Dados que existam somente no navegador não fazem parte de um arquivo SQLite; o mecanismo de sincronização do site e a cópia de segurança continuam disponíveis.

As telas, os relatórios, a importação CSV, os calendários, o skeleton e as permissões existentes foram preservados. Somente Administrativo exporta ou imprime relatórios.

As permissões, o vínculo dos administradores e a troca de remetente estão em [docs/FUNDADORES-E-PERMISSOES.md](docs/FUNDADORES-E-PERMISSOES.md).

O roteiro detalhado está em [docs/CENTRALIZACAO-SUPABASE.md](docs/CENTRALIZACAO-SUPABASE.md). Instruções anteriores sobre manter contas no SQLite ou conectar pela Secret key foram substituídas por esta revisão.
