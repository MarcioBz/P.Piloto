# Acessos, painéis e relatórios escolares

Atualização de 10/12/2026, aplicada sobre a revisão geral do projeto recebido.

## Atualizar a instalação

1. Encerre o servidor com Ctrl+C.
2. Atualize o projeto completo: esta versão inclui mudanças no frontend e no backend.
3. Preserve o `backend/.env`, certificados, banco local e demais arquivos de execução existentes. Não publique esses arquivos no GitHub.
4. Abra `INICIAR.bat` e atualize o navegador com Ctrl+F5.

Mantenha o mesmo projeto Supabase. A inicialização cria automaticamente a tabela privada `alunotec.credential_secrets`, em uma atualização aditiva e idempotente. Não repita a migração de dados e não substitua o banco. O SQL e o migrador do repositório também incluem a nova tabela para instalações e migrações futuras.

## Senhas e códigos da instituição

Na lista de instituições, **Ver senhas e códigos** abre a consulta. **Alterar senha ou código** abre a mesma janela com a finalidade de alteração. Ambas exigem selecionar explicitamente uma conta: agente educacional, secretária escolar ou um dos coordenadores cadastrados. Abrir a janela, selecionar uma conta ou mostrar/copiar sua credencial não gera outra senha.

A última credencial registrada fica criptografada no servidor com AES-256-GCM e associada à identidade da conta. O login continua usando hash scrypt com salt individual. A chave é derivada do segredo já compartilhado pela aplicação; nenhuma nova variável de ambiente é necessária. Não altere nem perca esse segredo, pois as cópias cifradas dependem dele.

Somente administradores podem listar, revelar ou alterar essas credenciais. A revelação e a alteração exigem sessão e CSRF. Listagens comuns, snapshots escolares, relatórios públicos e eventos de auditoria não recebem senhas em texto puro. O navegador limpa a credencial mostrada quando a janela é fechada e não a salva no armazenamento local.

**Contas anteriores:** uma senha que já existe apenas como hash não pode ser recuperada. Nesses casos a janela informa a indisponibilidade. Ela só terá uma cópia consultável depois de uma alteração explícita ou do próximo cadastro de senha; nenhuma senha antiga é trocada automaticamente pela atualização.

Alterar nome ou e-mail de um funcionário preserva sua senha. Troca de e-mail encerra as sessões anteriores. Uma alteração explícita da credencial encerra somente as sessões daquele acesso. O novo código do agente mantém cinco dígitos; as senhas iniciais geradas para secretaria e coordenação mantêm oito dígitos distintos. Se o próprio funcionário mudar a senha ou concluir a recuperação, a cópia protegida também acompanha essa alteração.

As senhas administrativas e os códigos dos professores continuam usando seus fluxos próprios. Esta janela gerencia especificamente a equipe escolar e o acesso do agente.

## Visitante e Professor

O Visitante volta a usar o visual completo: lateral verde, identificação da instituição, banner, cartões e relatório de frequência com gráfico. Continua recebendo somente indicadores agregados da escola escolhida. Não recebe alunos individuais, diários ou a cópia privada dos dados escolares.

O Visitante agora reutiliza os componentes do Início e o catálogo dos relatórios administrativos com consultas por turma e período. O servidor entrega apenas resultados agregados; relatórios individuais e ranking de alunos ficam excluídos. Veja [Visitante e turma de sala](VISITANTE-E-TURMA-DE-SALA.md).

O Início do Professor segue a organização do painel geral: total de alunos, presentes, ausentes, frequência, situação das turmas, acessos rápidos, últimas chamadas e atividades do dia. Os números agora vêm da leitura geral da escola autenticada, com o mesmo controlador e os mesmos cálculos do administrativo, incluindo a Base Comum.

A aba Relatórios do Professor reutiliza o catálogo, os filtros, os gráficos e o controlador da Central de Relatórios. A consulta inclui Base Comum e todas as eletivas da própria escola. A escrita em frequência, diário e notas continua limitada às turmas atribuídas ao Professor. A fonte é mantida em memória; os cadastros locais de uma sessão administrativa anterior não são lidos. A área de eletivas continua oferecendo frequência, diário e notas.

Professor e agente educacional não veem o quadro **Exportar relatório**, nem seus botões de PDF, Excel e impressão. A restrição também é verificada pelos controladores. As permissões de exportação dos demais perfis permanecem iguais.

## Alunos, turmas e frequência

- Alunos e a lista de alunos de uma turma deixam de ter a coluna separada **Turma de origem**.
- A coluna **Turma da frequência** perde o complemento “/ remanejamento”. Para alunos remanejados, informa a origem e a data, sem seta para a turma de destino.
- O status da lista de alunos usa apenas Ativo ou Inativo. O histórico de remanejamento continua registrado.
- Os vínculos do aluno ficam junto ao nome, com espaçamento e quebra de linha quando necessário.
- Os retornos às turmas, aos relatórios e aos polos seguem o botão com fundo branco e seta em quadrado verde.
- Presente, Ausente e Justificado recebem contornos, tamanhos e cores consistentes, além de identificação acessível da opção selecionada.

## PDF e impressão

PDF e impressão usam a mesma consulta aplicada, timbre, tabela e modelos de gráficos. Os gráficos também entram na impressão quando a análise está recolhida na tela. A tabela vem antes da página de gráficos. Cores, períodos, percentuais e ausência de registros são compartilhados entre os modelos. O relatório individual mantém seu histórico e indicadores sem gráfico, conforme a regra existente.

A confirmação de dados no login administrativo passa a usar uma janela do AlunoTec. Cópias vazias ou idênticas são carregadas sem pergunta; uma cópia diferente exige escolha e pode ser preservada para revisão. Perfil, foto e preferências pessoais permanecem separados dos dados escolares.

## Validação

A suíte completa terminou com **286 testes aprovados, nenhuma falha e três cenários pulados por modo ou plataforma**. Foram verificados os logins, isolamento entre instituições e professores, CSRF, credenciais cifradas, consulta sem alteração, troca seletiva, reinício do servidor, bloqueio de contas inativas, modelos do PDF e eventos dos componentes reais em DOM controlado.

As 13 páginas passaram pela verificação de recursos e IDs; 126 arquivos JavaScript e testes passaram pela verificação de sintaxe. A importação CSV e a base visual da Matrícula são conferidas por hashes de preservação. Um PDF com dados fictícios foi renderizado e inspecionado visualmente.

Não houve acesso ao Supabase em produção, envio pelo Gmail nem uso das credenciais reais da equipe. O ambiente não disponibilizou um navegador executável para inspecionar todas as telas renderizadas; a avaliação de aparência em Windows, celular e impressão nativa precisa ser conferida na instalação.

Os ajustes posteriores das listas, do acesso lembrado e do painel docente geral estão em [Listas, acesso e painel geral](LISTAS-ACESSO-E-PAINEL-GERAL.md).

A atualização seguinte das tabelas, dos selos e do espaço dos nomes está descrita em [Listas alinhadas](LISTAS-ALINHADAS.md).
