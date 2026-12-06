> Histórico de uma revisão anterior. A arquitetura e o roteiro atuais estão em [CENTRALIZACAO-SUPABASE.md](CENTRALIZACAO-SUPABASE.md).

# Correção da abertura do projeto e do configurador

O ZIP recebido estava sem nove arquivos da pasta principal, incluindo `index.html` e `INICIAR.bat`. O backend iniciava e respondia à API, mas o painel redirecionava para a entrada ausente. Por isso `/index.html` retornava “Arquivo não encontrado”. Os arquivos ausentes foram restaurados da mesma versão anterior; os outros arquivos recebidos foram mantidos como base.

O configurador escrevia a pergunta diretamente na saída e depois entregava uma pergunta vazia ao `readline`. Em terminais com redesenho de linha, os comandos de limpeza apagavam o texto. Agora as perguntas comuns são desenhadas pelo próprio `readline`; a ocultação continua limitada às senhas e chaves. O histórico interno foi desativado para impedir a recuperação de uma credencial com as setas.

## Abrir o sistema

1. Extraia a pasta completa `AlunoTec`.
2. Abra `INICIAR.bat` e mantenha a janela aberta.
3. Acesse `http://127.0.0.1:3000/index.html` no navegador.

No terminal do VS Code, estando na pasta `AlunoTec`, o comando equivalente é `node .\backend\server.js`.

O atalho opcional `servidor-local.py` também inicia esse mesmo backend, em vez de criar outro servidor de arquivos na porta 5500.

O servidor agora verifica os arquivos essenciais antes de abrir o banco local. Se a pasta estiver incompleta, a mensagem informa os nomes ausentes em vez de iniciar um serviço que só devolve 404 na entrada. Se a porta estiver ocupada, o terminal explica que já existe outro processo naquela porta.

## Verificar o Supabase

Execute `TESTAR-SUPABASE.bat`. Ele usa exclusivamente `backend/.env` e faz leituras em um escopo vazio das tabelas `alunotec_school_state` e `alunotec_audit_events`. Não altera dados nem envia e-mails. O resultado confirma o acesso às tabelas; as regras de gravação e conflitos continuam verificadas pelos testes isolados do backend.

`/api/health` informa se o servidor carregou uma configuração do Supabase. `cloudConnected: false` significa que nenhuma consulta bem-sucedida foi confirmada naquele processo ou que a última consulta falhou. O endereço de diagnóstico não executa a consulta por conta própria.

## Contas e arquivos preservados

O `backend/.env`, o banco em `backend/data` e sua chave local foram preservados. O projeto continua usando a lista administrativa definida em `backend/admin-emails.json`. A revisão não cria senhas conhecidas nem libera edição sem autenticação.

As contas administrativas novas ainda dependem do envio de sua senha inicial. Preencha a senha de app do Gmail remetente no configurador para habilitar esse envio. Alterar a variável de senha administrativa no `.env` não redefine contas que já existem no SQLite.

Os testes usam bancos e credenciais fictícios. Nenhuma mensagem real é enviada durante a verificação.

## Resultado da verificação desta revisão

- Os 152 testes automatizados passaram, incluindo a abertura HTTP da entrada e do painel, a interrupção por Ctrl+C, a ocultação das chaves, as permissões dos perfis e a preservação dos cadastros.
- O SQLite recebido passou na verificação de integridade. O `.env`, o banco e a chave local foram preservados.
- A consulta de leitura ao Supabase com a configuração recebida respondeu **401 — Invalid API key**. É necessário copiar a URL e a Secret key válidas do mesmo projeto no Supabase e atualizar o `.env` localmente. A revisão não substitui a chave privada por um valor inventado.
- A senha de app do Gmail está vazia na configuração recebida. O envio das senhas iniciais ainda depende desse preenchimento na conta remetente.
