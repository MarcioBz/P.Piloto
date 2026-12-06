# Administradores e remetente dos e-mails

Esta versão distingue **fundadores** de **administradores de escola**. O roteiro atual de instalação está em [FUNDADORES-E-PERMISSOES.md](FUNDADORES-E-PERMISSOES.md).

Os fundadores são **marcio.bezerramd@gmail.com**, **nobreestevan@gmail.com** e **Aluno.Tec2K26@gmail.com**. Somente eles podem criar administradores e novas escolas. Cada administrador comum recebe uma escola vinculada e pode cadastrar logins institucionais e professores dessa escola. Não pode criar outro administrador, cadastrar uma escola nem acessar dados de outra escola.

Institucionais e professores não criam contas. O servidor verifica os vínculos nas listagens, alterações e envios de senha, mesmo se a requisição for alterada fora do formulário.

O Gmail remetente é **Aluno.Tec2K26@gmail.com**. Configure-o localmente pelo assistente, usando a senha de aplicativo dessa conta Google. A configuração de envio não redefine as senhas de acesso existentes. As mensagens chegam ao e-mail individual de cada conta cadastrada.

A atualização anterior que permitia a qualquer administrador criar outros administradores foi substituída por estas regras. Instalações já migradas não precisam de nova importação. Preserve o `.env`, o certificado e os dados locais em uso ao aplicar o pacote atual.
