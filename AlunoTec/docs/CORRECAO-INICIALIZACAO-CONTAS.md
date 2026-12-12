# Correção da inicialização com conflito de e-mail

O aviso “O e-mail administrativo anterior pertence a outro perfil” vinha da rotina antiga de correção de endereço dos fundadores. Ela era executada ao iniciar e encerrava o servidor quando encontrava uma conta conflitante. Esse erro não indica falha de certificado ou necessidade de recriar o Supabase.

## Comportamento corrigido

- Conta administrativa no endereço atual: a correção é considerada concluída. O servidor não tenta novamente os endereços históricos nem substitui a senha ou encerra sessões por esse motivo.
- Endereço atual ocupado por outro perfil: a conta mantém seu perfil. A inicialização mostra um aviso e continua com as demais contas.
- Endereços históricos conflitantes: nenhuma conta é renomeada, promovida ou combinada. A correção fica pendente para revisão pela administração, com o servidor funcionando.
- Um único administrador antigo e endereço atual livre: a correção original permanece disponível, preservando o identificador e os dados vinculados. Somente uma troca real de endereço exige uma nova senha inicial.

O aviso não concede permissões novas. Uma conta conflitante continua com o perfil e as credenciais que já possuía. Uma inconsistência real na lista de fundadores deve ser conferida pela administração, sem excluir contas ou atualizar perfis diretamente para contornar o erro.

## Aplicar

Encerre a janela antiga, substitua `backend/server.js` pelo arquivo desta versão e execute `INICIAR.bat` novamente. Esse é o único arquivo executável necessário para a correção; os demais arquivos alterados registram a documentação e os testes.

Preserve `backend/.env`, o certificado e os dados locais em uso. Não é necessário executar SQL, repetir a migração, recriar o banco ou trocar senhas por causa desta atualização.

## Verificação

Os testes usam PostgreSQL descartável e dados fictícios. Eles conferem servidor disponível, ausência de fusão ou promoção, preservação de senhas e sessões, dois reinícios com endereço antigo usado por outro perfil, login com a senha pessoal existente e continuidade do acesso de outro fundador. A migração segura de um único administrador continua coberta pelo teste original.
