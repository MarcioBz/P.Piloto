> Nota histórica: as regras de login e escopo deste documento foram substituídas por [Login, perfis e permissões](LOGIN-PERFIS-E-PERMISSOES.md).

# Sincronização, contas e avisos

A arquitetura atual usa o PostgreSQL central do Supabase para contas, sessões e dados escolares. O Node executa a aplicação e autentica os usuários. O SQLite da instalação anterior é preservado para backup e migração; não substitui automaticamente o banco central quando há falha de conexão. O roteiro está em [CENTRALIZACAO-SUPABASE.md](CENTRALIZACAO-SUPABASE.md).

## Contas e permissões

| Perfil | Cadastro de contas | Alcance |
| --- | --- | --- |
| Fundador | Administradores, institucionais e professores | Todas as escolas; também cria escolas |
| Administrador | Institucionais e professores | Somente a escola vinculada pelo fundador |
| Institucional | Nenhum | Dados autorizados da própria escola |
| Professor | Nenhum | Próprias atribuições docentes |

Os três fundadores são **marcio.bezerramd@gmail.com**, **nobreestevan@gmail.com** e **Aluno.Tec2K26@gmail.com**, definidos na lista privada do servidor. Entram pela opção administrativa. O roteiro para cadastrar escolas, vincular administradores e atualizar uma instalação está em [FUNDADORES-E-PERMISSOES.md](FUNDADORES-E-PERMISSOES.md).

Cada pessoa usa um e-mail individual, que não pode pertencer a duas contas ou perfis diferentes. O login usa e-mail e senha. O código de cinco dígitos permanece como identificador, sem liberar acesso por si só.

## Senhas e remetente

O remetente das mensagens é **Aluno.Tec2K26@gmail.com**. O configurador grava `GMAIL_USER` e `GMAIL_APP_PASSWORD` somente em `.env`, usando uma senha de aplicativo gerada nessa conta Google. Escolher **N** para PostgreSQL mantém a URI e o certificado já configurados.

Contas novas recebem uma senha inicial aleatória no próprio endereço, válida por 24 horas e com troca obrigatória. Contas que já têm senha definida a preservam. Sem envio confirmado, a tela informa a pendência. A senha atual não é armazenada em texto puro.

A recuperação usa um código de seis dígitos enviado ao e-mail individual do usuário, com validade de dez minutos, uso único e limite de tentativas. A troca encerra as sessões anteriores. A administração autorizada pode reenviar uma senha inicial; um administrador comum não pode redefinir senhas de administradores ou fundadores.

## Dados de cada escola

O servidor deriva o escopo da escola do vínculo autenticado. Um parâmetro do navegador não muda esse vínculo. Fundadores escolhem o contexto na aba Instituição; a troca aguarda o salvamento atual, renova sessão e CSRF e carrega a cópia da escola escolhida. Administradores comuns não escolhem outras escolas.

As gravações escolares comparam a revisão esperada. Uma revisão concorrente é recusada; falhas conservam a cópia e o envio pendente no navegador. Não repita uma importação antiga para atualizar uma instalação que já consulta o banco central.

## Notificações

O autor das alterações vem da sessão do servidor, com nome, perfil e e-mail. O navegador não pode inventar outro autor. Alterar o nome de uma conta não reescreve a autoria de eventos antigos.

Institucionais recebem avisos da própria escola. Professores recebem avisos gerais e das próprias atribuições, respeitando os limites administrativos. Marcar como lido ou limpar afeta apenas a conta atual e mantém o histórico de auditoria. Alertas locais de frequência também usam recibos por conta.

## Verificação

Os testes usam SQLite e PostgreSQL descartáveis, HTTP local, SMTP controlado e controladores com DOM controlado. Verificam isolamento entre escolas, permissões, primeiro acesso, recuperação, notificações individuais, revisões, preservação de dados e perguntas do terminal. Não enviam e-mails reais nem alteram o Supabase do usuário durante os testes. As permissões de abas e exportação permanecem.
