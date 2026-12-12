# Queda da conexão PostgreSQL sem encerrar o AlunoTec

Atualização de 11/12/2026, preservando os ajustes anteriores do projeto.

## O erro apresentado

A captura mostra `Error: read ECONNRESET` seguido de `Unhandled 'error' event` numa instância de `pg.Client`. A conexão TLS com o PostgreSQL foi interrompida e o evento do cliente não tinha um tratamento que impedisse o encerramento do Node.

O código anterior tratava erros do pool de conexões. Durante uma transação, entretanto, o cliente está retirado do pool e pode sofrer uma desconexão enquanto a aplicação aguarda outra tarefa, entre duas consultas. Esse cliente também precisa de tratamento próprio.

A captura não permite determinar o motivo externo da interrupção: rede, equipamento intermediário, reinício do serviço ou outra condição de conexão. A correção trata a consequência no servidor do AlunoTec.

## Correção aplicada

- Cada cliente recebe um único listener de erro ao conectar ou ser adquirido. Ele permanece protegido enquanto estiver em uso e durante eventos tardios de encerramento.
- Uma conexão rompida fica marcada como inutilizável e é descartada ao finalizar sua operação. O pool abre outra conexão na próxima aquisição e reaplica o schema e o limite de tempo das consultas.
- Erros de consulta, aquisição e configuração inicial retornam mensagens sanitizadas. A URI e a senha do banco não são enviadas à interface ou ao log da API.
- Uma transação que perdeu sua conexão não pode confirmar depois disso. Falhas de rollback não encobrem o erro original e tornam a conexão indisponível para uso posterior.
- Gravações, callbacks de transação e `COMMIT` não são repetidos automaticamente. A correção não tenta adivinhar se uma confirmação interrompida foi concluída no banco.
- O TCP keep-alive foi habilitado com início das sondagens após 10 segundos, mantendo a verificação do certificado TLS e o Session pooler.

Durante a indisponibilidade, a API responde com **503**, o HTTP continua aberto e arquivos estáticos continuam acessíveis. Depois que a conexão volta, uma nova requisição consegue usar o mesmo banco. O backend não muda para SQLite.

Se a queda ocorrer durante um salvamento, confira os registros antes de enviar a alteração novamente. Uma conexão interrompida durante a confirmação pode deixar o resultado incerto; a aplicação não reenvia a operação por conta própria.

## Como aplicar

1. Encerre o processo anterior, caso ainda esteja aberto, com **Ctrl+C**.
2. Atualize o projeto completo com a nova versão. Preserve seu `backend/.env`, certificados e dados de execução.
3. Abra **INICIAR.bat** e aguarde o endereço aparecer.
4. Reabra a página ou atualize com **Ctrl+F5**.

A mudança principal está em `backend/database.js`. Não é necessário recriar o Supabase, alterar senhas ou executar novamente a migração. Os cinco lançadores BAT continuam preservados.

## Verificação

A suíte completa terminou com **286 testes aprovados, nenhuma falha e três cenários pulados por modo ou plataforma**. As 13 páginas passaram pela verificação de IDs e referências, e 126 arquivos JavaScript/testes passaram pela verificação de sintaxe.

Os testes novos usam o **pg.Pool real**, com clientes locais controlados, para reproduzir erros de cliente ocioso, cliente em uso entre consultas, gravação em andamento, confirmação, aquisição, configuração inicial e rollback. Também verificam reutilização sem acumular listeners, eventos tardios e ausência de reenvio de escritas.

Uma integração inicia o servidor HTTP sobre PostgreSQL descartável em WebAssembly: interrompe a conexão, verifica a resposta 503 e o HTTP ainda aberto, restabelece a conexão e confere um dado previamente existente no mesmo banco.

As quedas foram simuladas de forma controlada. Não houve conexão ao Supabase de produção, uso das credenciais da equipe ou teste prolongado na rede do computador do usuário. A importação CSV, a base visual da Matrícula e os lançadores do Windows continuam conferidos por preservação.

Referências da biblioteca: [eventos do pg.Client](https://node-postgres.com/apis/client#events) e [eventos do pg.Pool](https://node-postgres.com/apis/pool#events).
