# Janelas de acesso e listas de seleção

O acesso de Professor e a escolha de instituição do Visitante usam o acabamento da janela Institucional: ícones, cabeçalho, botão principal em largura total, fechamento visível e aviso inferior. O acesso Institucional continua com o visual existente.

Os seletores de ano letivo, perfil, situação, escola vinculada e filtro de instituições usam o componente compartilhado de listas. Ele é ativado ao abrir a página e acompanha carregamentos de opções e bloqueios dos campos. Os valores e eventos dos formulários continuam nos controles originais.

O Visitante começa sem escola selecionada. A entrada permanece indisponível durante o carregamento, quando não há escolas ou até que uma instituição seja escolhida. Fechar e reabrir a janela descarta respostas antigas de carregamento.

## Alinhamento de Instituições e Eletivas

A pesquisa, o filtro de ano escolar e Nova instituição ficam agrupados. Em espaços menores, o grupo se reorganiza pela largura disponível, inclusive com a barra lateral aberta. A lista vazia recebe uma orientação visual própria.

Os campos da janela de instituição se alinham pelo topo. O aviso sob o código do agente não aumenta a altura do campo INEP. O filtro de anos da Instituição é ativado antes do controlador da página.

O ano letivo das Eletivas usa a lista personalizada compartilhada e acompanha as mudanças da barra superior e da pesquisa sem perder a seleção.

## Janelas de acesso sem barras de rolagem

As formas decorativas de Professor e Visitante agora são camadas do fundo, sem elementos posicionados para fora do cartão. Isso elimina o excesso de largura e altura causado pela decoração. As barras externas ficam ocultas, e as telas mais baixas usam espaçamentos menores. Quando necessário em telas pequenas ou texto ampliado, a navegação por toque, roda do mouse e teclado continua disponível. A lista de escolas mantém seu próprio comportamento de seleção.

## Validação

- `node --test tests/*.cjs`: 236 testes aprovados, nenhuma falha e três verificações puladas por dependência de plataforma ou modo de execução. Inclui autenticação, permissões e controladores de interface.
- `node --test tests/select-access.cjs`: ativação inicial, escolhas, carregamento assíncrono, bloqueios, teclado, validação e estados do Visitante.
- `python3 tests/verify-files.py`: 13 páginas e 108 arquivos JavaScript/testes aprovados nas verificações de referências, IDs e sintaxe.
- `python3 tests/scope.py`: preservação das demais funcionalidades.

Os testes de interface executam os controladores reais em DOM controlado, sem renderizar CSS. A tentativa de prévia no navegador remoto não conseguiu acessar o servidor local; a conferência visual em um navegador Windows continua pendente.

Esta revisão altera a interface e seus controladores. Não exige executar SQL ou migrar o Supabase.
