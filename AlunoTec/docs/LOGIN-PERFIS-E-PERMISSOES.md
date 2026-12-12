# Login, perfis e permissões — versão atual

Esta revisão substitui as regras de acesso descritas nas notas anteriores. O mesmo projeto Supabase pode ser mantido. As contas continuam na API Node e no esquema privado `alunotec`, sem migração para Supabase Auth.

## Entradas

| Perfil | Entrada | Escopo |
| --- | --- | --- |
| Administração | Formulário principal: e-mail e senha | Todas as instituições, com seleção explícita do contexto de trabalho |
| Secretária escolar | Mesmo formulário: e-mail e senha inicial numérica de 8 dígitos | Somente a instituição vinculada |
| Coordenação | Mesmo formulário: e-mail e senha inicial numérica de 8 dígitos | Somente a instituição vinculada |
| Agente educacional | Institucional: INEP de 8 dígitos e código de 5 dígitos | Somente a instituição autenticada |
| Professor | Professor: código individual de 5 dígitos | Início e Relatórios gerais da própria escola; escrita apenas nas turmas atribuídas no ano e semestre |
| Visitante | Convidado: escolher uma instituição e confirmar | Indicadores gerais dessa instituição, em leitura |

O formulário principal nunca permite escolher o perfil. O servidor verifica a senha e identifica o usuário. Não há botões separados para secretária ou coordenador.

## Cadastro e gestão

Em **Instituição**, cadastre nome e INEP. Os campos de secretária e coordenador são opcionais: quando preenchidos, cada pessoa deve ter nome e e-mail individual. O cadastro gera o código do agente e uma senha de 8 dígitos diferente para cada funcionário. A confirmação apresenta as senhas e botões para copiar. Elas não são incluídas nas listagens comuns nem armazenadas em texto puro. A última credencial de secretaria, coordenação e agente pode ser consultada por administradores em uma rota específica protegida; sua cópia fica criptografada no servidor. Credenciais antigas sem essa cópia permanecem indisponíveis até alteração explícita.

Para adicionar mais funcionários a uma instituição existente, use **Editar instituição**, na linha da escola. Para editar nome, e-mail, status, vínculo e alternar entre Secretaria e Coordenação, use **Dados e cópia de segurança → Contas de acesso**. Mudanças de vínculo ou perfil encerram as sessões anteriores, preservando o identificador e a senha pessoal.

Qualquer administrador autorizado pode cadastrar, selecionar, editar e excluir instituições e gerar novo código do agente. A exclusão exige digitar o INEP e remove os dados escolares daquela instituição. Os funcionários desvinculados ficam inativos; contas administrativas são preservadas. A concessão de novas contas administrativas continua exclusiva dos fundadores cadastrados em `backend/admin-emails.json`.

**Atenção ao atribuir ADMINISTRADOR:** esse perfil tem acesso global na nova regra. Para secretários de uma escola, escolha SECRETARIA_ESCOLAR. Contas antigas que já eram ADMINISTRADOR mantêm esse perfil; não são convertidas automaticamente.

Secretária e coordenador acessam Início, Matrícula, Alunos, Turmas, Frequência, Eletivas, Relatórios e Professores, com operações da própria escola. Não acessam Instituição nem configurações administrativas.

O agente acessa Início, Matrícula, Alunos, Turmas, Frequência e Relatórios. Não gerencia professores, instituições ou contas. A rotação do código encerra as sessões institucionais existentes.

Professores são cadastrados na aba **Professores** pela administração, secretaria ou coordenação da escola. O e-mail é opcional para contato; a credencial de entrada é o código de 5 dígitos. Os códigos e atribuições já existentes são preservados. Professores inativos não entram e suas sessões são encerradas.

O visitante recebe indicadores agregados de alunos, turmas, eletivas e frequência, com o mesmo painel geral e o catálogo visual dos relatórios administrativos. As consultas por turma e período não incluem relatórios individuais nem ranking nominal de faltas. Nomes de alunos, documentos, contatos, anexos, códigos e registros individuais não são públicos. Não há consulta ao cache escolar do navegador nessa área. As APIs de dados privados e de escrita rejeitam esse perfil.

## Atualizar os dois computadores

1. Encerrem os servidores antigos com **Ctrl+C**. Guardem uma cópia da pasta atual.
2. Atualizem os arquivos do projeto nos dois computadores. Preservem `backend/.env`, o certificado local e eventuais dados e cópias de segurança. O pacote não contém credenciais reais.
3. Mantenham a mesma `DATABASE_URL` e iniciem pelo **INICIAR.bat**. A API acrescenta as estruturas necessárias no banco, preservando contas, hashes, códigos e dados. Quem já migrou para PostgreSQL não deve repetir a importação do SQLite.
4. Saiam do acesso anterior e entrem novamente. A primeira abertura da versão nova atualiza os scripts do navegador. Os funcionários passam a carregar a cópia da instituição autenticada.

Não é necessário criar outro Supabase nem trocar as senhas existentes. Todos os servidores que atendem esse banco devem usar esta versão. Um segundo projeto seria apenas um ambiente separado para testes.

## Segurança e validação

- Senhas com scrypt e salt individual; reserva persistente por HMAC para não repetir senhas iniciais de funcionários.
- Cookies HttpOnly e SameSite=Strict, sessões persistidas e CSRF nas operações autenticadas de escrita.
- O vínculo e o perfil vêm do banco; parâmetros enviados pelo navegador não elevam privilégios ou mudam a escola.
- O limite de falhas de login é compartilhado pelo banco entre servidores; o bloqueio dura até 15 minutos.
- O servidor impede abrir diretamente páginas de outro perfil. As APIs também verificam cada operação.
- A opção Lembrar acesso restaura o e-mail e retoma a sessão validada, com cookie por até 7 dias. Senhas são preenchidas pelo gerenciador do navegador, sem armazenamento na aplicação. Sem a opção, o formulário principal usa cookie de sessão e validade de até 12 horas.
- Em hospedagem HTTPS, configure `ALUNOTEC_COOKIE_SECURE=true` no servidor.

Execute `npm ci` e `npm test` em `backend` para os testes automatizados. Os cenários usam dados fictícios em SQLite e PostgreSQL local via PGlite, incluindo dois servidores compartilhando o mesmo banco. Não conectam ao Supabase real nem enviam mensagens reais.

Também execute `python tests/verify-files.py` e `python tests/scope.py` na pasta AlunoTec para conferir referências, sintaxe e preservação de áreas fora do escopo. A validação de interface usa DOM controlado; não representa uma inspeção visual em navegador real.

A atualização dos painéis de Professor e Visitante, das credenciais e das exportações está descrita em [Acessos e painéis escolares](ACESSOS-E-PAINEIS-ESCOLARES.md).

A consulta geral docente e o acesso lembrado estão detalhados em [Listas, acesso e painel geral](LISTAS-ACESSO-E-PAINEL-GERAL.md).
