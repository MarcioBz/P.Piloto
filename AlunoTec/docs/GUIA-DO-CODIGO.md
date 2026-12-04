# Guia de leitura do código

As funções de JavaScript têm comentários de orientação com o nome exato da função para facilitar a busca no editor. Para localizar uma função, use `Ctrl+Shift+F` e pesquise pelo identificador que aparece antes dos dois-pontos no comentário.

## Entrada e contas

| Caminho | Responsabilidade |
|---|---|
| `login/login.js` | Formulário de e-mail, entrada institucional e estados da tela de login. |
| `login/teacher-login.js` | Entrada do professor pelo código individual de cinco dígitos. |
| `shared/backend-auth.js` | Conecta a tela às rotas de autenticação e separa sessões por escola. |
| `shared/access.js` | Permissões locais, modo somente leitura e acesso do agente à chamada. |
| `shared/teacher-service.js` | Requisições autenticadas usadas pelo cadastro e pela área de professores. |
| `shared/teachers-store.js` | Modelo de validação e compatibilidade do cadastro de professores no navegador. |
| `config/teachers.js` | Interface administrativa para criar, atribuir, editar e inativar professores. |

## Banco, cadastros e sincronização

| Caminho | Responsabilidade |
|---|---|
| `backend/server.js` | API Node.js, sessões, regras de acesso, códigos e banco SQLite. |
| `backend/README.md` | Inicialização do serviço, conta administrativa e operações do painel. |
| `inst/inst.js` | Cadastro da escola, nome e INEP; emissão e troca de código do agente. |
| `shared/backend-client.js` | Envio e leitura da cópia por escola, com fila local durante falta de conexão. |
| `shared/enrollment-service.js` | Contrato separado de matrículas; essa sincronização ainda fica desativada. |

## Funcionalidades do site

| Pasta | Responsabilidade |
|---|---|
| `admin/` | Painel e resumo de frequência. |
| `turmas/` | Cadastro de turmas, eletivas e alunos vinculados. |
| `frequencia/` | Chamada, anexos e consulta de frequência. |
| `aluno/` e `matricula/` | Perfil dos alunos, matrícula e movimentos. |
| `professores/` | Área autenticada do professor: chamada, diário e notas. |
| `relat/` | Filtros, relatórios e exportações. |
| `config/` | Professores, cópias de segurança e configurações. |
| `shared/` | Navegação, acesso, perfis, calendário, modelos e componentes comuns. |

## Entradas mais importantes

1. `INICIAR.bat` inicia `backend/server.js`.
2. `backend/server.js` cria o banco em `backend/data/alunotec.sqlite` e lê a conta inicial de `backend/.env`.
3. A tela de login chama `shared/backend-auth.js`.
4. O cadastro de escolas fica em `inst/inst.html`; o cadastro de professores fica em Configurações → Professores.
5. `shared/backend-client.js` sincroniza os dados da escola. A primeira gravação precisa ser iniciada no cartão **Banco de dados AlunoTec**; depois o envio ocorre automaticamente quando a conexão está disponível.

O projeto tem funções auxiliares e callbacks anônimos além das funções nomeadas. Os comentários ajudam a navegar pelas rotinas nomeadas; as seções dos arquivos continuam indicando os grupos de eventos e callbacks.
