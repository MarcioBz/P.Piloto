# Backend Node.js do AlunoTec

Este backend usa Node.js e SQLite, sem pacotes externos. O arquivo do banco é criado automaticamente em `backend/data/alunotec.sqlite`.

## Preparar e iniciar no Windows

1. Instale Node.js 22.13 ou superior.
2. Use a conta definida em `backend/.env`. A conta administrativa é criada na primeira inicialização do banco. Em um projeto que já está em uso, preserve seu `.env` e a pasta `backend/data`.
3. Na pasta `AlunoTec`, execute `INICIAR.bat` ou abra um terminal e rode `cd backend` e `node server.js`.
4. Acesse `http://127.0.0.1:3000` e entre com a conta administrativa. Cadastre a escola em **Instituição**; o sistema exibe o código de cinco dígitos para o agente educacional.

A primeira cópia é criada automaticamente quando o banco está vazio e não há troca de escola. Depois, as alterações deste navegador são sincronizadas. O cartão com ações manuais fica no menu do perfil, em **Dados e cópia de segurança**, sem aparecer sobre as outras abas.

Se o servidor já tiver uma cópia diferente, a entrada permite escolher se ela será carregada. Se outra sessão gravar uma revisão mais recente, o envio pausa e mantém os dados locais. A comparação e a substituição ficam na página de cópias, com confirmação. Carregar uma cópia preserva o perfil e as preferências deste dispositivo e usa um diário de recuperação para não perder os cadastros em caso de interrupção.

Na primeira configuração, entre como administrador, cadastre a **Instituição**, depois as **Turmas/Eletivas** e os **Professores**. O cadastro de professores agora orienta diretamente para Instituição quando essa etapa ainda não foi concluída. A **Matrícula** também aceita a conta administrativa autenticada, utilizando seu cadastro e suas fichas existentes.

## O que a API oferece

- `GET /api/health`: estado do serviço.
- `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout`: autenticação administrativa por cookie HttpOnly e token CSRF.
- `POST /api/institutions`, `POST /api/institution/login`: cadastro de escola e acesso do agente por INEP e código de cinco dígitos.
- `GET/POST/PATCH/DELETE /api/teachers`, `POST /api/teacher/login`: cadastro de professor, código individual, atribuição às eletivas e autenticação.
- Área do professor: consulta de turmas atribuídas, chamada, diário e notas protegidos pela sessão e pelos vínculos cadastrados.
- `GET /api/state`, `PUT /api/state`: leitura e gravação da cópia dos dados locais, com revisão otimista para detectar gravações concorrentes.
- Páginas e arquivos estáticos do site servidos pelo mesmo processo.

A cópia compartilhada inclui as chaves de dados escolares `alunotec*` e exclui sessão, token, segredo, perfis pessoais, preferências de acessibilidade e metadados de sincronização. Nome e foto pertencem à conta e ao dispositivo e não são importados da cópia da escola. Após o primeiro envio, alterações locais são sincronizadas pelo painel; gravações pendentes permanecem no navegador durante interrupções de rede e são reenviadas quando o serviço volta. Cada escola tem seu próprio escopo de dados.

## Banco de dados

O SQLite cria as tabelas de contas, escolas, professores, sessões, vínculos, registros do professor e cópias por escola. Senhas usam scrypt e salt aleatório. Os códigos de cinco dígitos usam HMAC para validação e criptografia autenticada para consulta administrativa; tentativas repetidas são limitadas. Sessões têm identificador aleatório, cookie HttpOnly e expiração de sete dias. A revisão detecta alterações concorrentes.

O servidor escuta somente em `127.0.0.1` por padrão. Para uso por outras pessoas, configure HTTPS, backup protegido do arquivo SQLite, política de acesso e infraestrutura de hospedagem antes de expor o servidor à rede pública. Nunca envie o `.env` ou `backend/data` junto do código.

