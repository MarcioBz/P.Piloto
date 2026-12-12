# Revisão geral do AlunoTec

Data: 10/12/2026. Base: ZIP atual enviado nesta conversa, com 230 arquivos. A revisão usa essa versão recebida, e não uma cópia anterior do projeto.

## Resultado

A verificação inicial não apresentou falhas. Após os ajustes de inicialização, acessos, painéis e relatórios, a suíte terminou com 286 testes aprovados, nenhuma falha e três verificações puladas por dependência de modo ou plataforma. As 13 páginas também passaram pela verificação de referências e IDs, e os 126 arquivos JavaScript/testes passaram pela verificação de sintaxe.

A revisão corrigiu textos desatualizados, melhorou o contraste de textos auxiliares e reduziu o pacote retirando arquivos sem uso e uma imagem duplicada. A revisão de contraste, textos e imagens foi seguida de uma correção da inicialização em `backend/server.js`: contas conflitantes não derrubam o servidor nem são promovidas automaticamente. As regras de negócio e a matriz de permissões continuam preservadas. A atualização de acessos acrescenta automaticamente a tabela privada de credenciais cifradas, sem trocar de projeto Supabase nem repetir a migração. Veja [os ajustes dos acessos e painéis](ACESSOS-E-PAINEIS-ESCOLARES.md). Veja [a correção da inicialização](CORRECAO-INICIALIZACAO-CONTAS.md).

A revisão seguinte reorganizou os nomes e complementos dos alunos, moveu o ano/série para o cabeçalho, melhorou os controles de frequência e completou o acesso lembrado. Início e Relatórios do Professor agora reutilizam os componentes e os dados gerais da própria escola, incluindo Base Comum, com restrições de escrita mantidas. Veja [Listas, acesso e painel geral](LISTAS-ACESSO-E-PAINEL-GERAL.md).

A revisão mais recente removeu as colunas separadas de Eletiva vinculada e Turma da frequência em Alunos, alinhou os complementos e acrescentou o selo verde N/remanejado. A Frequência usa colunas de apoio compactas e mais largura para o nome. Veja [Listas alinhadas](LISTAS-ALINHADAS.md).

A atualização atual aplica **Turma de sala** com o vínculo vigente da Base Comum nas eletivas, corrige o espaçamento dos indicadores docentes e distribui os cartões das turmas lado a lado. O Visitante reutiliza o Início e os relatórios gerais administrativos, com dados agregados calculados no servidor, sem identificação de alunos ou exportação. Veja [Visitante e turma de sala](VISITANTE-E-TURMA-DE-SALA.md).

O tratamento de uma rota pública ausente agora apresenta instruções para atualizar e reiniciar o servidor, em vez de deixar a aba Visitante vazia com o erro técnico. O botão Tentar novamente foi verificado tanto no Início quanto na consulta de relatórios; falhas de autorização continuam recusadas.

A atualização de 11/12/2026 corrige o encerramento do Node após um `ECONNRESET` do cliente PostgreSQL. Conexões rompidas são tratadas e descartadas; uma próxima requisição pode abrir outra conexão no mesmo banco, sem repetir gravações automaticamente. Veja [Correção da conexão PostgreSQL](CORRECAO-CONEXAO-POSTGRES.md).

## Design, cores e leitura

A identidade visual se apoia em verde para ações e navegação, títulos escuros, cartões claros e banners com foto de sala. Essa organização está presente nas telas internas, com componentes compartilhados para navegação, seletores, calendário e identificação de perfil.

Foram ajustadas 17 declarações de cor em textos auxiliares de Início, Alunos, Frequência, Eletivas, Instituição e janelas de login. Alguns textos pequenos estavam claros demais sobre cartões brancos. O ajuste mantém a família de cores e escurece o texto, sem alterar as cores de presença, falta, justificativa ou status.

Exemplos de contraste calculado sobre fundo branco:

| Texto | Antes | Depois |
|---|---|---|
| Apoio em verde acinzentado | `#718178`, 4,11:1 | `#566b5e`, 5,74:1 |
| Orientação do login institucional | `#718793`, 3,76:1 | `#526b77`, 5,63:1 |
| Avisos inferiores de acesso | `#667e89`, 4,28:1 | `#4e6671`, 6,06:1 |

As fotos de sala do login e dos painéis possuem os mesmos pixels e dimensões. O compartilhamento da imagem não muda recorte, enquadramento ou qualidade; esses continuam sendo definidos pelo CSS de cada tela.

A leitura do código indica pontos de manutenção futuros: há vários tons de verde próximos e estilos legados específicos de cada aba. Convém consolidar essas cores quando houver uma nova alteração de layout. Nesta revisão, as mudanças de cor se limitaram aos textos identificados, preservando a organização existente.

A entrada usa Arial e as telas internas usam Inter com alternativas locais. A fonte externa pode não carregar em todas as redes; os estilos possuem fontes alternativas. Uma avaliação visual em Windows, celular, zoom e texto ampliado continua necessária para confirmar quebras de linha, impressão e proporções reais.

## Textos e instruções corrigidos

- O README da raiz ainda mandava usar Python/Live Server e descrevia o armazenamento como local. Agora explica a inicialização com Node, os perfis e o compartilhamento pelo banco central.
- A instalação manual para executar o servidor passou a indicar dependências de produção. As dependências de testes ficam no fluxo de desenvolvimento.
- Foi removida a indicação ambígua de que o login do Márcio teria o mesmo endereço do Gmail remetente. Remetente e contas administrativas são independentes.
- O rótulo da conta institucional na listagem foi padronizado como Agente educacional.
- A mensagem de ano letivo agora confirma a seleção e a preservação do histórico, sem afirmar que o salvamento é apenas local ou que uma gravação remota já terminou.
- A descrição da cópia de segurança explica que ela exporta os dados escolares carregados, sem incluir senhas de contas, sessões ou configuração do servidor. Ela não representa um backup completo das tabelas de autenticação do banco.
- A orientação inicial sobre contas administrativas foi alinhada à regra atual: administradores gerenciam instituições; fundadores concedem acesso administrativo.

## Funções verificadas

| Área | O que a suíte exercita | Resultado desta revisão |
|---|---|---|
| Login e perfis | Formulário principal, códigos institucional/docente, visitante com escolha explícita, senha inicial e recuperação | Aprovado nos cenários executados |
| Segurança | CSRF, cookies/sessões, excesso de tentativas, inativação, revogação e operações não autorizadas | Aprovado nos cenários executados |
| Instituições | Cadastro, edição, anos escolares, secretária, coordenadores, geração de códigos e confirmação de acessos | Aprovado nos cenários executados |
| Isolamento | Restrições por instituição, troca de escola, IDs de outra escola e permissões de professores | Aprovado nos cenários executados |
| Matrículas e turmas | Duplicidade, vínculo, edição, histórico por ano, importação CSV e recuperação após falhas | Aprovado nos cenários executados |
| Frequência e docentes | Presenças/faltas/justificativas, sincronização, conflitos, períodos, diário e notas | Aprovado nos cenários executados |
| Relatórios | Filtros, cálculos, gráficos, PDF, impressão e restrições de exportação | Aprovado nos cenários executados |
| Backup e atualização | Validação, restauração, desfazer, escopo escolar e retomada de sincronização | Aprovado nos cenários executados |
| Interface | Seletores, carregamento, mensagens, teclado, menus e controladores em DOM controlado | Aprovado nos cenários executados |
| Arquivos | Recursos de 13 páginas, IDs únicos, sintaxe e preservação de Matrícula/CSV | Aprovado |

Os testes de API usam servidores e bancos descartáveis, incluindo SQLite e PostgreSQL em WebAssembly. Os testes de interface executam controladores reais em DOM controlado. Eles não renderizam CSS nem equivalem a uma navegação completa no navegador do usuário.

As três verificações puladas são dois cenários específicos de inicialização e a execução nativa dos arquivos BAT com CMD no Windows. O formato ASCII/CRLF dos lançadores e seu checkout pelo Git foram verificados.

Não houve acesso ao Supabase em produção, envio real pelo Gmail ou utilização das credenciais da equipe. A conexão externa, a entrega de e-mails e a aparência final em navegador permanecem fora da validação realizada aqui.

## Otimização do tamanho

O ZIP recebido tinha 7.112.568 bytes (aproximadamente 7,11 MB), com 8.970.467 bytes de arquivos descompactados.

| Alteração | Economia bruta nos arquivos |
|---|---:|
| Retirada do `AlunoTec.rar` legado na raiz, sem referência na execução | 2.735.684 bytes |
| Retirada da foto PNG duplicada, reaproveitando a WebP já existente | 1.605.539 bytes |
| Otimização sem perda do ícone PNG, de 550.853 para 466.377 bytes | 84.476 bytes |
| Economia bruta dessas três ações | 4.425.699 bytes |

Os pixels RGBA da sala foram comparados antes da deduplicação. O ícone foi decodificado novamente depois da compactação e comparado ao original; dimensões e pixels continuam iguais. Os logotipos, o timbre dos relatórios e o restante das imagens permanecem com seu conteúdo original.

O maior ganho veio dos arquivos binários, sem minificar ou compactar a escrita do código-fonte. Os testes e a documentação continuam no projeto. `node_modules`, bancos de execução e credenciais não acompanham o pacote. Dependências instaladas para desenvolver e testar podem aumentar o tamanho da pasta local; para executar, o fluxo de produção dispensa as dependências de teste.

A remoção desses arquivos reduz o conteúdo atual e o pacote entregue. Ela não reescreve o histórico do Git.

## Como aplicar

1. Encerre o servidor local antes de atualizar os arquivos.
2. Copie o projeto revisado preservando seu `backend/.env`, certificados em uso e dados locais de execução.
3. Se atualizar por cima da pasta antiga, retire os dois arquivos que não acompanham mais esta versão: `AlunoTec.rar` na raiz do repositório e `AlunoTec/assets/images/dashboard-sala.png`. Todas as telas passam a usar a sala em `AlunoTec/assets/images/login-sala.webp`.
4. Inicie normalmente por `INICIAR.bat` e atualize o navegador com Ctrl+F5.

Esta versão inclui alterações no frontend e no backend. A inicialização acrescenta a tabela privada `credential_secrets` automaticamente; atualize o projeto completo e preserve sua configuração. Não é necessário repetir a migração. Os cinco lançadores BAT continuam preservados. Consulte [as instruções e limitações das credenciais antigas](ACESSOS-E-PAINEIS-ESCOLARES.md).
