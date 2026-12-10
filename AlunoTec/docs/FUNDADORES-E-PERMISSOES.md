> Nota histórica: as regras de login e escopo deste documento foram substituídas por [Login, perfis e permissões](LOGIN-PERFIS-E-PERMISSOES.md).

# Fundadores, contas e escolas

Os fundadores do projeto são **marcio.bezerramd@gmail.com**, **nobreestevan@gmail.com** e **Aluno.Tec2K26@gmail.com**. Essa lista está em `backend/admin-emails.json`. A comparação de e-mails normaliza maiúsculas e minúsculas.

| Conta | Pode cadastrar | Escolas que gerencia |
| --- | --- | --- |
| Fundador | Escolas, administradores, logins institucionais e professores | Todas as escolas |
| Administrador | Logins institucionais e professores | Somente a escola vinculada pelos fundadores |
| Institucional | Nenhuma conta ou escola | Dados autorizados da própria escola |
| Professor | Nenhuma conta ou escola | Turmas e atividades docentes às quais foi vinculado |

Administradores comuns não cadastram outros administradores nem novas escolas. Continuam podendo organizar os dados da própria escola e editar as informações cadastrais dela. Os limites já definidos para relatórios, frequência, alunos, turmas, matrículas e atividades docentes permanecem.

## Aplicar a atualização

1. Encerre o servidor com `Ctrl+C`.
2. Copie o conteúdo de `AlunoTec-Fundadores-e-Permissoes.zip` para dentro da sua pasta **AlunoTec**, substituindo os arquivos solicitados.
3. Abra `CONFIGURAR-CONEXOES.bat`. Responda **S** para Gmail e use **aluno.tec2k26@gmail.com** com a senha de aplicativo gerada nessa conta Google. Responda **N** para configurar PostgreSQL; a conexão e o certificado atuais serão preservados.
4. Abra `INICIAR.bat`. A inicialização mantém as contas existentes de Márcio e Estevam e cadastra a conta fundadora AlunoTec se ela ainda não existir. Senhas já definidas são preservadas.

Não é necessário apagar o projeto Supabase ou repetir a migração. O pacote pequeno não inclui `.env`, certificado, banco SQLite, backups nem chaves privadas. Aplique o mesmo código nos outros computadores que iniciam servidores do AlunoTec.

## Entrada dos fundadores

Os três fundadores entram pela opção administrativa da tela de login. A API reconhece o nível de fundador pelo usuário autenticado e pela lista privada do servidor. A lista de contas identifica esses registros como **Fundador**. Essa permissão não pode ser solicitada no cadastro público nem por um campo enviado pelo navegador.

A conta nova do AlunoTec recebe uma senha inicial no próprio endereço quando o Gmail de envio estiver configurado. A troca é obrigatória no primeiro acesso. Márcio e Estevam continuam usando suas próprias senhas; mudar o remetente não redefine essas senhas.

## Escolher escola e cadastrar administradores

Os fundadores podem cadastrar escolas na aba **Instituição**. Depois da primeira escola, cadastrar outra não troca silenciosamente a escola em uso. Use **Selecionar escola** na lista para mudar o contexto de professores, turmas, alunos e frequência.

A troca aguarda o salvamento da escola atual, rotaciona sessão e CSRF e carrega os dados da escola selecionada. Se houver uma falha de salvamento, a troca é interrompida para preservar o rascunho.

Para cadastrar um secretário escolar como administrador, abra **Dados e cópia de segurança → Contas de acesso**, escolha **Administrador** e informe a **Escola vinculada**. O cadastro administrativo é exclusivo dos fundadores.

O administrador recebe uma senha inicial no seu e-mail e gerencia apenas essa escola. Em Contas de acesso ele pode criar logins institucionais; os professores são cadastrados na aba **Professores**. O administrador não pode listar ou editar contas de outras escolas, mudar a própria vinculação nem gerenciar contas administrativas.

Um fundador pode corrigir o vínculo escolar de uma conta administrativa ou institucional. Ao mudar esse vínculo, o sistema encerra as sessões da conta; o próximo login usará a escola nova. O identificador e a senha definida permanecem preservados. Contas administrativas antigas sem escola não recebem acesso automático a outra escola: devem ser vinculadas por um fundador.

## Remetente e recuperação

**Aluno.Tec2K26@gmail.com** é o remetente das senhas iniciais e dos códigos de recuperação. `GMAIL_USER` e `GMAIL_APP_PASSWORD` ficam somente no `.env` do servidor. A senha de aplicativo precisa pertencer a essa conta, independentemente das senhas usadas para entrar no AlunoTec.

A recuperação é enviada ao endereço da pessoa que a solicitou. Por exemplo, o código de Estevam chega a **nobreestevan@gmail.com**, enviado pelo Gmail do AlunoTec. A conta Google remetente não substitui o e-mail de recuperação individual de cada usuário.

## Verificação

Os testes cobrem os três fundadores, a impossibilidade de um administrador criar outro, o cadastro de institucionais e professores pela administração da escola, bloqueio de cadastro por institucionais e professores, duas escolas com dados separados, tentativas de trocar escola ou elevar permissões por parâmetros, sessões antigas, mudança de vínculo, CSRF da troca de escola e preservação de senhas.

As verificações usam bancos e credenciais fictícios, HTTP local e controladores reais com DOM controlado. Não enviam e-mails reais nem modificam o Supabase do usuário.

Resultado: **195 testes aprovados**, dois cenários específicos de SQLite ignorados no contrato PostgreSQL, **11 cenários interativos** do configurador e referências e sintaxe verificadas em 12 páginas e 93 arquivos JavaScript/testes. Os cenários não substituem a configuração e o teste do novo Gmail no computador que executa o servidor.
