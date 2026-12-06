# Fechamento do painel de acessibilidade

O botão de fechar passa a ter fundo branco opaco, X verde-escuro maior e mais espesso, borda definida e realce de teclado. A área clicável mede 46 × 46 pixels. A aparência também é mantida no modo de alto contraste. O clique e a tecla Escape usam os eventos existentes e devolvem o foco ao botão que abriu o painel.

## Aplicar

Extraia o conteúdo de `AlunoTec-Fechar-Acessibilidade.zip` dentro da pasta **AlunoTec**, substituindo os arquivos. Na página aberta, pressione `Ctrl+F5` para carregar o CSS atualizado. Este pacote é somente de apresentação e documentação: não substitui o `.env`, certificado, banco ou configuração de e-mail.

## Senha pessoal e limite de tentativas

Depois de trocar a senha inicial por uma senha pessoal, os próximos acessos usam essa mesma senha pessoal. A inicialização do servidor preserva as senhas já definidas. Trocar o Gmail remetente também não redefine essas senhas.

A mensagem “Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.” é o limite de tentativas de login. Enquanto o bloqueio está ativo, uma tentativa com senha correta também é recusada antes da autenticação. Aguarde o prazo sem insistir; depois use a senha pessoal atual. Não é necessário solicitar uma nova senha por causa dessa mensagem.

Nesta versão de desenvolvimento local, o contador fica na memória do processo Node. Encerrar o servidor local com `Ctrl+C` e iniciar novamente limpa esse contador; a senha pessoal permanece no banco. Essa operação não é uma troca de senha. O pacote visual não altera o limite de tentativas nem o fluxo de autenticação.

## Verificação

Foram executados os testes existentes de acessibilidade, troca da senha inicial e preservação das senhas após reiniciar e mudar o remetente. Os testes usam DOM controlado e PostgreSQL descartável, sem mensagens ou credenciais reais. O contraste das cores foi calculado; a aparência final deve ser conferida no navegador após aplicar o arquivo.
