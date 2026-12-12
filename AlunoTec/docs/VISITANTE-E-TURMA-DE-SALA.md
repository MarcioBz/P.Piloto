# Visitante, turmas de sala e painel docente

Atualização de 10/12/2026 sobre a versão completa já revisada.

## Eletivas e remanejamento

O complemento **Turma de sala** mostra o vínculo atual da Base Comum, depois do remanejamento. O mesmo critério é aplicado às listas de Eletivas em Alunos, Turmas e na página de Eletivas. A Frequência da eletiva usa **Turma de sala** e considera a data da chamada.

A turma de origem e os eventos continuam no histórico. Não é necessário alterar ou recadastrar alunos. Se não existir vínculo identificado com a Base Comum, a interface informa que a turma de sala não foi identificada.

## Professor

Início e Relatórios continuam usando os dados gerais da própria escola e os componentes administrativos. A escrita em frequência, diário e notas permanece limitada às atribuições docentes.

O espaçamento dos indicadores foi corrigido no estilo compartilhado: ícones e textos possuem separação explícita, com linhas e legendas mais legíveis. Na seleção de turmas de Relatórios, foi incluído o estilo compartilhado dos grupos por série. Assim, cada série ocupa a largura disponível e seus cartões ficam lado a lado, ajustando a quantidade de colunas à tela.

## Visitante

O Início reutiliza os cartões, gráficos, seletores de turma, situação das turmas e últimas chamadas do painel administrativo. As últimas chamadas mostram somente turma, data e contagens. Atalhos levam a consultas gerais. Atividades pessoais e operações de chamada não são expostas.

Relatórios usa o mesmo catálogo visual, cartões por série, tabelas, calendário e desenhos dos gráficos. Estão disponíveis:

- Visão geral, Realidade de sala e Realidade do sistema.
- Resumo semanal, Frequência por período e Evolução mensal.
- Acompanhamento das eletivas, Comparativo entre turmas e Fechamento mensal.

Conforme a confirmação do usuário, **Relatório individual e Alunos com maior ausência não aparecem**. Nomes, identificadores de alunos, documentos, contatos, contas, códigos, anexos, diários e históricos individuais não são enviados ao Visitante. A página não lê o cache escolar de uma sessão anterior e mantém somente os indicadores públicos em memória.

O quadro de exportação e os botões de baixar, exportar e imprimir foram retirados. A folha de impressão também respeita a consulta restrita. As permissões de exportação dos demais perfis continuam iguais.

## Backend e atualização

Duas consultas autenticadas foram acrescentadas:

| Rota | Conteúdo |
|---|---|
| `GET /api/guest/school-overview` | Metadados de turmas, anos disponíveis e contagens do Início |
| `GET /api/guest/reports` | Resumos, tabelas e gráficos agregados, com filtros validados |

Ambas usam exclusivamente a escola da sessão de Visitante. Um parâmetro de outra escola não muda esse escopo. Relatórios individuais são recusados pela API, mesmo que a URL seja digitada manualmente. O endpoint público anterior permanece compatível; as APIs privadas e de escrita continuam bloqueadas.

O cálculo do Início foi compartilhado entre servidor e interface. Os relatórios públicos usam no servidor o mesmo modelo de cálculo de `relat/relat.js`; não estimam alunos distintos a partir de totais.

Atualize **frontend e backend juntos**, preserve `backend/.env`, certificados e dados de execução, reinicie o servidor e recarregue com **Ctrl+F5**. Esta atualização não exige SQL adicional, outro projeto Supabase nem repetição da migração.

## Quando aparece “Rota de API não encontrada”

Essa mensagem significa que o servidor em execução não reconheceu a consulta pública que a tela solicitou. As rotas estão incluídas nesta versão e são verificadas com o servidor real nos testes. Uma causa provável é ter atualizado os arquivos mantendo aberto o processo Node anterior; outra é ter substituído apenas parte do projeto.

1. Na janela antiga do servidor, pressione **Ctrl+C** e feche a janela.
2. Atualize a pasta completa, incluindo **backend**, preservando seu `backend/.env`, certificados e dados de execução.
3. Abra o **INICIAR.bat** da pasta atualizada e aguarde o endereço aparecer.
4. Volte à página e pressione **Ctrl+F5**.

A tela agora apresenta esse procedimento em um cartão do AlunoTec, em vez da mensagem técnica solta. O nome da escola é obtido da sessão verificada, o seletor de ano fica oculto enquanto a consulta está indisponível e o botão **Tentar novamente** recupera o acesso depois do reinício. O mesmo tratamento cobre uma rota de relatório ausente; falhas de sessão recebem uma orientação específica para entrar novamente. Nenhum dado individual ou cache administrativo é usado como substituto.

Não é necessário recriar a instituição, trocar senhas ou repetir a migração do Supabase.

## Verificação

A suíte completa terminou com **277 testes aprovados, nenhuma falha e três cenários pulados por modo ou plataforma**. Foram verificados os componentes reais em DOM controlado, os cálculos públicos e administrativos, a data do remanejamento, os filtros, a ausência de dados pessoais, a autenticação e o isolamento entre duas escolas num PostgreSQL descartável.

As 13 páginas passaram pela verificação de IDs e referências; 125 arquivos JavaScript/testes passaram pela verificação de sintaxe. A importação CSV, a base visual da Matrícula e os lançadores BAT permanecem protegidos pelas verificações de preservação.

O DOM controlado não renderiza CSS. A revisão visual final em navegador e Windows permanece pendente; não houve acesso ao banco de produção ou envio real de e-mails.
