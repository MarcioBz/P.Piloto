# AlunoTec — versão local revisada

Sistema escolar em HTML, CSS e JavaScript. O modo local continua disponível e guarda dados no navegador. O pacote também inclui um backend Node.js com banco SQLite para criar uma cópia compartilhada dos dados entre navegadores que acessem o mesmo servidor.

## Como abrir

1. Faça uma cópia da sua pasta atual e exporte os dados em **Configurações → Cópia de segurança**.
2. Extraia o pacote completo mantendo as subpastas.
3. No Windows, execute `INICIAR.bat` e abra **http://127.0.0.1:3000**. A conta administrativa inicial já está configurada em `backend/.env`.
4. Entre com a conta administrativa, abra **Instituição** e cadastre a escola pelo nome e INEP. Entregue o código de cinco dígitos gerado ao agente educacional.
5. Em **Professores**, cadastre as eletivas e atribuições. Cada professor recebe um código individual de cinco dígitos para usar no botão **Professor** do login.

Para usar o backend com banco de dados, configure `backend/.env` e execute `INICIAR.bat` no Windows. Depois abra **http://127.0.0.1:3000**. Veja [backend/README.md](backend/README.md) para preparar a conta administrativa e sincronizar os dados. Para abrir apenas em modo local, continue usando Live Server ou `python3 servidor-local.py`.

O navegador separa dados por endereço e porta. `file://`, `localhost:5500` e `127.0.0.1:5500` usam armazenamentos diferentes. Se trocar o endereço, exporte os dados no anterior e restaure o JSON no novo. Copiar os códigos pelo GitHub não transfere os cadastros escolares.

## Fluxo de uso

1. Cadastre a Base Comum e as Eletivas em **Turmas**.
2. Abra uma turma e cadastre ou importe seus alunos. O CSV aceita nome, WhatsApp e status; cria novos cadastros. Para preservar IDs, vínculos e histórico entre dispositivos, use a cópia JSON.
3. Use **Eletiva** na linha do aluno para vinculá-lo a uma eletiva. **Transferir** muda a turma, preservando a origem. **Alunos** também permite consultar os remanejamentos de frequência.
4. Em **Frequência**, escolha a turma da Base Comum, data e turno, marque os alunos e salve. Para corrigir uma linha salva, clique em **Editar**, altere e clique em **Salvar** nessa linha.
5. Consulte os filtros e relatórios em **Relatórios**. Os arquivos PDF e Excel são gerados localmente, com os filtros aplicados. A impressão usa a janela do navegador.
6. Em **Configurações**, exporte uma cópia JSON completa. A restauração valida o arquivo, pede confirmação e guarda a versão anterior em **Desfazer última restauração**. Os anexos de justificativa entram na cópia.

Os anos do seletor global vêm das turmas cadastradas. Os relatórios mantêm as informações salvas na chamada; uma transferência atual não reescreve o histórico. As listas usam ordenação alfabética em português. Homônimos conservam seus identificadores próprios.

A página Eletivas consulta vínculos e leva ao cadastro correspondente em Turmas. As chamadas desta versão são das turmas da Base Comum; cadastrar uma eletiva não gera presença ou falta automaticamente.

## O que o modo local oferece

Cadastro e consulta de turmas/alunos, eletivas, remanejamentos, chamada, anexos, painel, relatórios PDF/XLSX, identificação da escola, perfil local, notificações e backup/restauração.

O modo local é uma conveniência da interface e não protege dados contra outras pessoas que usam o mesmo navegador. No modo de servidor, o backend autentica administradores, escolas e professores, aplica permissões às APIs e sincroniza os dados da escola. Os arquivos estáticos do site não são um serviço hospedado na internet; para outros dispositivos, hospede o backend com HTTPS.

O banco SQLite e a API Node.js atendem o uso inicial do site. O portal remoto protege os registros do professor. Os anexos locais continuam no navegador e entram na cópia JSON; o backend ainda não armazena anexos no servidor.

## Arquivos e validação

- `shared/`: navegação, perfil, entrada local, vínculos e estilos comuns.
- `admin/`, `aluno/`, `turmas/`, `frequencia/`, `eletivas/`, `relat/`, `inst/`, `config/`: páginas e suas funções.
- `docs/REVISAO_TECNICA.md`: correções, verificações e limites da revisão.
- `docs/CONTRATOS_DE_DADOS.md`: campos e chaves compartilhados.
- `docs/GUIA-DO-CODIGO.md`: mapa dos módulos e comentários das funções.

Os cadastros usados nos testes são fictícios e ficaram apenas no navegador de teste. O pacote não carrega alunos ou chamadas de demonstração.


## Matrícula e polos

A página Matrícula foi ampliada com polos, cadastro único do aluno, ficha escolar e as quinze perguntas da ficha de saúde. Em Turmas, Adicionar aluno reutiliza uma matrícula por polo, com pesquisa e preenchimento do nome e telefone.

Esta revisão recupera o padrão visual original da Matrícula, com cartões de polos e formulário em pop-up. Professores e suas dependências foram preservados conforme o projeto enviado. A pasta `AlunoTec` é a única versão do sistema neste pacote.

A documentação de uso, dados e impressão está em [docs/MATRICULA-IMPLEMENTACAO.md](docs/MATRICULA-IMPLEMENTACAO.md). Os arquivos e os resultados de validação estão em [docs/MATRICULA-ARQUIVOS.md](docs/MATRICULA-ARQUIVOS.md) e [docs/MATRICULA-TESTES.md](docs/MATRICULA-TESTES.md).

O armazenamento local funciona sem banco remoto. A proposta SQL e o adaptador de sincronização vêm preparados e desativados; a ativação depende do servidor autenticado descrito em [docs/MATRICULA-API.md](docs/MATRICULA-API.md).

