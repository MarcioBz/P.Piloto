# AlunoTec — banco central no Supabase

O servidor Node.js continua abrindo o sistema. No modo central, contas, senhas protegidas, sessões, cadastros, registros docentes e notificações ficam no PostgreSQL do Supabase. O SQLite antigo é preservado para backup e migração; não é usado como substituto quando o banco central está indisponível.

## Preparar a atualização

A correção atual trata quedas de conexão PostgreSQL para evitar que um erro do cliente encerre o Node. Atualize os arquivos e reinicie o servidor, preservando seu `backend/.env`. Não é necessário repetir a migração. Veja [Correção da conexão PostgreSQL](docs/CORRECAO-CONEXAO-POSTGRES.md).

Se o Visitante mostrar **Rota de API não encontrada**, encerre o processo antigo com **Ctrl+C**, atualize também a pasta **backend** e abra **INICIAR.bat** novamente. O Node precisa ser reiniciado depois de substituir seus arquivos. Preserve seu `backend/.env`.

A atualização atual traz Turma de sala nas eletivas, ajustes no painel docente e Início/Relatórios gerais para o Visitante, sem dados pessoais nem exportação. Veja [Visitante e turma de sala](docs/VISITANTE-E-TURMA-DE-SALA.md).

A revisão visual mais recente remove colunas repetidas em Alunos, alinha os complementos e compacta a Frequência. Veja [Listas alinhadas](docs/LISTAS-ALINHADAS.md).

Para os ajustes mais recentes de nomes, complementos, acesso lembrado e consultas docentes gerais, veja [Listas, acesso e painel geral](docs/LISTAS-ACESSO-E-PAINEL-GERAL.md).

A revisão de 10/12/2026 inclui os acessos da equipe, os painéis de Visitante/Professor e a correspondência entre PDF e impressão. Atualize frontend e backend juntos, conforme [Acessos e painéis escolares](docs/ACESSOS-E-PAINEIS-ESCOLARES.md).

Para corrigir as faixas da imagem e os saltos do formulário ao atualizar a entrada, aplique [docs/RECARGA-DO-LOGIN.md](docs/RECARGA-DO-LOGIN.md).

Se a migração já foi concluída, atualize os arquivos do projeto e siga [docs/FUNDADORES-E-PERMISSOES.md](docs/FUNDADORES-E-PERMISSOES.md). Não repita a importação. Preserve o `.env`, o certificado e os dados locais em uso.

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

A regra atual de acesso está em [Login, perfis e permissões](docs/LOGIN-PERFIS-E-PERMISSOES.md). Administração, Secretária escolar e Coordenação usam o mesmo formulário principal; o servidor identifica automaticamente o perfil. Funcionários possuem contas individuais vinculadas à escola e senhas iniciais numéricas de 8 dígitos, exibidas com botão de copiar no cadastro da instituição.

Institucional usa INEP de 8 dígitos e código do agente de 5 dígitos. Professor entra com o código individual de 5 dígitos. Convidado exige escolher uma instituição e recebe indicadores gerais em modo de consulta, sem dados pessoais de alunos.

O perfil ADMINISTRADOR possui acesso global na nova regra. Secretárias e coordenadores gerenciam somente sua instituição. A lista privada `backend/admin-emails.json` mantém Márcio, Estevam e AlunoTec como fundadores, que podem conceder administração a outras contas.

O banco compartilhado continua no mesmo Supabase, com autenticação na API Node e contas no esquema privado `alunotec`. A atualização acrescenta estruturas sem reiniciar o banco nem substituir senhas existentes. Atualizem os arquivos e reiniciem os servidores dos dois computadores, preservando `backend/.env`.

O Gmail remetente continua **Aluno.Tec2K26@gmail.com**. A recuperação por e-mail e as senhas iniciais das contas administrativas continuam disponíveis. As credenciais do remetente não são incluídas no pacote nem devem ser publicadas no GitHub.


O endereço remetente é independente dos logins dos fundadores. Márcio, Estevam e AlunoTec mantêm contas administrativas individuais; mudar o Gmail de envio não altera essas contas. O histórico da correção do endereço do Márcio está em [docs/CORRECAO-EMAIL-MARCIO.md](docs/CORRECAO-EMAIL-MARCIO.md).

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

A aba Instituição tem lista com indicadores e filtros, cadastro em janela, anos escolares e vários coordenadores. Veja [Instituição e equipe](docs/INSTITUICAO-E-EQUIPE.md).

A revisão geral e a otimização de imagens estão documentadas em [docs/REVISAO-GERAL.md](docs/REVISAO-GERAL.md).

Se a inicialização mostrar conflito com um e-mail administrativo antigo, aplique [docs/CORRECAO-INICIALIZACAO-CONTAS.md](docs/CORRECAO-INICIALIZACAO-CONTAS.md).
