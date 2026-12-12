# Correção do e-mail do Márcio

O endereço correto do login fundador do Márcio é **marcio.bezerramd@gmail.com**. A correção anterior continua incluída na versão atual. O Gmail remetente passou a ser **Aluno.Tec2K26@gmail.com**, também fundador, conforme [FUNDADORES-E-PERMISSOES.md](FUNDADORES-E-PERMISSOES.md). O endereço de Estevam permanece **nobreestevan@gmail.com**.

## Atualizar uma instalação existente

Use o pacote atual de fundadores e permissões, preservando seu `.env`, certificado e dados locais. Configure o Gmail do AlunoTec com a senha de aplicativo dessa conta e responda **N** para PostgreSQL se a conexão já funciona. Reinicie o servidor. Não é necessário repetir a migração nem recriar o projeto Supabase.

## Preservação da conta

A lista `backend/admin-emails.json` informa o endereço atual do Márcio e o endereço anterior. Ao iniciar, o servidor corrige o mesmo registro administrativo, preservando seu identificador e os dados vinculados. O endereço anterior não concede acesso.

A correção ocorre em uma transação e é reconhecida nas próximas inicializações, sem criar outra conta. Ao corrigir um endereço ainda antigo, o servidor revoga sessões e códigos de recuperação e aguarda uma senha enviada ao endereço corrigido. Uma instalação já corrigida preserva a senha definida. O histórico anterior continua intacto.

Se o endereço atual já contém uma conta administrativa, a correção já está concluída e os endereços históricos não são reprocessados. A conta atual mantém senha, sessões e identificador.

Se o endereço atual pertence a outro perfil, ou se a migração depende de contas históricas conflitantes, a correção desse fundador fica pendente e as contas são preservadas. O servidor continua funcionando e mostra um aviso para revisão pela administração. Ele não combina contas nem promove outro perfil automaticamente. Veja [Correção da inicialização](CORRECAO-INICIALIZACAO-CONTAS.md).

O configurador exige uma nova senha de aplicativo ao trocar o Gmail remetente. A senha de aplicativo de Márcio não serve para enviar pelo Gmail do AlunoTec. Essa configuração não redefine a senha usada por Márcio para entrar no sistema.

## Verificação

Os testes conferem preservação do identificador, dados e histórico, revogação das sessões na correção, login novo e bloqueio do antigo, envio controlado ao endereço corrigido, repetição sem reenvio, continuidade do servidor diante de conflitos e preservação das contas envolvidas. Usam PostgreSQL descartável e mensagens fictícias; nenhum e-mail real é enviado durante a revisão.
