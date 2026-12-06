# Backend central do AlunoTec

Node.js 22.16+ com `pg` para PostgreSQL. A opção central é `ALUNOTEC_STORAGE=postgres` e exige `DATABASE_URL` do Session pooler do Supabase. A conexão TLS verifica o certificado. O SQLite continua disponível como modo local explícito e como fonte da migração, sem fallback automático do modo central.

## Fluxo de ativação

1. `CONFIGURAR-CONEXOES.bat`: configura Gmail e URI PostgreSQL em `.env`.
2. `MIGRAR-PARA-SUPABASE.bat`: verifica o SQLite, cria backup e importa em uma transação.
3. `INICIAR.bat`: prepara dependências de produção e inicia a aplicação.
4. `TESTAR-SUPABASE.bat`: verifica conexão e estado da migração sem gravar dados.

Os atalhos ficam na pasta principal `AlunoTec`. A URI de banco não é uma chave de API. O configurador aceita o modelo com `[YOUR-PASSWORD]` e pede a senha separadamente, sem ecoá-la.

## Dados e autenticação

Todas as tabelas da aplicação ficam no esquema privado `alunotec`. A API Node continua autenticando e autorizando os usuários. Esta revisão não troca para Supabase Auth: a aba Authentication pode permanecer vazia porque as contas estão em `alunotec.users`, com hashes scrypt e salts preservados. Isso mantém o fluxo de senha inicial e recuperação por e-mail já definido para o site.

Contas, sessões, recibos de notificação, recuperação de senha, instituições, professores, identificadores e cadernos docentes usam o mesmo PostgreSQL. Dados escolares permanecem em `app_state`, acessados pela API e protegidos pela revisão esperada. O cliente não recebe URI, senha de banco, hash ou chave local.

A lista `admin-emails.json` define os três fundadores: Márcio, Estevam e AlunoTec. Eles usam o perfil interno `ADMINISTRADOR`, com `isFounder` calculado pela API a partir da identidade autenticada e da lista privada. O navegador não concede esse privilégio.

Somente fundadores podem criar escolas e administradores. Administradores comuns ficam vinculados por `users.institution_id` à própria escola e criam apenas logins institucionais e professores. Institucionais e professores não criam contas ou escolas. A autorização administrativa é persistida no campo privado `users.admin_authorized`; contas administrativas legadas sem autorização permanecem bloqueadas. Um administrador autorizado sem escola não recebe acesso à escola mais recente: precisa ser vinculado por um fundador.

Listagens, alterações, convites e dados escolares são limitados pelo vínculo verificado no servidor. Uma mudança de vínculo por fundador revoga as sessões, preservando identificador e senha. O código de cinco dígitos é somente um identificador.

## Transações e concorrência

As operações usam o mesmo cliente PostgreSQL dentro de cada transação, com savepoints para chamadas internas. Respostas de gravação só são enviadas depois do commit. Alterações da cópia escolar e dos cadernos são protegidas por bloqueio transacional e revisão. Tentativas inválidas de recuperação são confirmadas mesmo com resposta HTTP 400; um código só pode ser consumido uma vez.

A chave dos códigos fica em `app_metadata`. Os backends que apontam para o mesmo banco leem a mesma chave, sem exigir a cópia de `code.key` para cada computador. Durante a migração, o valor local original é preservado. Configurações incompatíveis são recusadas, não regeneradas silenciosamente.

As duas tabelas públicas da primeira fase são mantidas. Seus dados são incorporados na migração quando não houver conflito. Nenhum registro remoto diferente é sobrescrito. Uma repetição da mesma importação é reconhecida pelo histórico de migração e mantém as alterações posteriores.

## Comandos

Dentro de `backend`:

```sh
npm ci
npm start
```

Para executar todos os testes, incluindo PostgreSQL real em WebAssembly com dados fictícios:

```sh
npm ci
npm test
```

A dependência `@electric-sql/pglite` é apenas de desenvolvimento. Os atalhos instalam somente a dependência de produção, sem scripts de instalação. `node_modules` não acompanha o ZIP.

## Variáveis

- `DATABASE_URL`: URI PostgreSQL privada do projeto Supabase.
- `ALUNOTEC_STORAGE`: `postgres` para centralização ou `sqlite` para modo local.
- `GMAIL_USER`: Gmail remetente, definido para `aluno.tec2k26@gmail.com`; a configuração de envio é independente das senhas de login.
- `GMAIL_APP_PASSWORD`: senha de app de 16 caracteres do remetente.
- `HOST`, `PORT`: endereço local e porta da API.
- `SUPABASE_CA_FILE`: certificado raiz opcional; caminhos relativos são resolvidos dentro de `backend`.
- `ALUNOTEC_DB`: caminho legado do SQLite, usado somente no modo local e na migração; caminhos relativos são resolvidos dentro de `backend`.

`SUPABASE_URL` e `SUPABASE_SECRET_KEY` não são usadas no modo central. Credenciais são lidas apenas do `.env`, nunca do `.env.example`. Alterar a senha administrativa de bootstrap no `.env` não redefine uma conta que já existe.

## Diagnóstico e rotas

`GET /api/health` consulta o banco. No modo central informa `database: supabase-postgres`, `centralized: true` e o resultado real da conexão. As rotas de login, sessões, professores, escola, chamadas, diário, notas, notificações e estado mantêm os contratos anteriores. `POST /api/accounts` aceita `ADMINISTRADOR` somente com sessão fundadora e CSRF válido; o cadastro institucional exige uma escola autorizada. A inicialização adiciona o campo de autorização às instalações já migradas, sem exigir uma nova importação. `GET /api/integrations/status` e `POST /api/integrations/check` são administrativos.

`GET /api/institutions` retorna todas as escolas para fundadores e apenas a escola própria para administradores comuns. `POST /api/institutions` e `POST /api/institutions/:id/select` são exclusivos dos fundadores. A seleção troca o contexto de trabalho, encerra a sessão anterior e emite novos cookie e CSRF. O cliente aguarda o salvamento do contexto atual antes de substituir a cópia escolar em memória.

Arquivos de `backend`, `.env`, bancos e lista de administradores não são servidos por HTTP. O caminho da entrada continua `/index.html` e o painel `/admin/dashboard.html`.
