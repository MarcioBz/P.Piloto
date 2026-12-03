# Acessibilidade do AlunoTec

Atualização sobre `AlunoTec-Skeleton-Lateral-Inicial.zip`, versão 14, SHA-256 `58dee4804daa45262d424c861bb60a08739b6582ab96ebac581869baeae80955`.

## Uso

O botão verde no canto inferior direito abre o painel no login e nas 11 páginas internas. O diálogo acompanha a identidade visual existente e oferece:

- Texto em 100%, 115%, 130% ou 150%, com limites nos botões de aumentar e diminuir.
- Contraste reforçado, com superfícies claras, texto escuro e áreas de navegação em verde profundo.
- Links sublinhados para facilitar sua identificação.
- Redução de animações, incluindo o brilho e a duração mínima do skeleton.
- Restauração das preferências padrão.

O painel usa um diálogo modal nativo, com título acessível e controles rotulados. Tab e Shift+Tab percorrem os controles; Esc ou o botão de fechar encerram o painel e devolvem o foco ao botão que o abriu. Clicar no fundo não fecha o painel.

Um link “Ir para o conteúdo” aparece ao receber foco pelo teclado e direciona para a área existente da tela, sem substituir controles ou apagar rascunhos. A indicação de foco também foi reforçada, incluindo os campos compostos de pesquisa, que recebem um único contorno externo.

## Preferências e integrações

Somente a chave `alunotec_accessibility_v1` é consultada ou gravada em `localStorage`. Ela contém versão e opções de exibição. O componente não acessa dados de alunos, chamadas, matrículas, professores ou sessões de autenticação. Restaurar o padrão remove somente essa chave.

As preferências são recuperadas antes da montagem das telas e compartilhadas entre abas pelo evento de armazenamento. Se a leitura ou a gravação forem bloqueadas, os controles continuam funcionando na página atual; uma mensagem informa quando não foi possível salvar. Valores inválidos são descartados.

O projeto usa fontes em pixels e tamanhos responsivos. A ampliação mede o tamanho original de cada texto sem o fator de aumento, mantém a proporção dos títulos e evita aumentos acumulados. Novos elementos e mudanças na largura da janela são considerados. Ao restaurar 100%, as medidas temporárias são removidas.

No login, a ampliação escolhida desativa o encaixe que reduziria novamente os campos. A rolagem fica disponível nesse modo; restaurar 100% recupera o encaixe anterior. O design padrão do login continua preservado.

A preferência de movimento reduzido do dispositivo tem prioridade e continua ativa mesmo depois de restaurar o padrão do painel. Quando ela está em vigor, o respectivo controle informa a origem e fica marcado e desabilitado. O skeleton também consulta a opção escolhida no painel.

Os estilos opcionais de fonte, contraste e destaque de links são limitados à tela. O painel e seu botão não aparecem na impressão. Os gráficos existentes têm suas pinturas preservadas; os geradores de PDF, seus dados e filtros não foram modificados.

## Arquivos

- `shared/accessibility.js` e `shared/accessibility.css`: componente, persistência, foco e preferências de leitura.
- Os 12 HTMLs: carregamento do componente compartilhado; as páginas internas também atualizam a versão do JavaScript do skeleton.
- `shared/navigation-skeleton.js`: consulta a preferência de movimento do painel.
- `login/fit.js`: preserva a ampliação e reage à restauração do padrão.
- `tests/accessibility.cjs` e `tests/helpers/accessibility-dom.cjs`: oito cenários de controles, persistência, armazenamento bloqueado, foco e ampliação dinâmica.
- `tests/navigation-skeleton.cjs` e `tests/login-fit.cjs`: integração com movimento reduzido e encaixe do login.
- `tests/scope.py` e `tests/preserved-files.json`: limites da alteração e preservação dos módulos existentes.

Menu, barra superior, permissões, autenticação, cadastros e modelos dos relatórios continuam com suas implementações anteriores.

## Verificação

```bash
node --test tests/accessibility.cjs tests/navigation-skeleton.cjs tests/reports-pdf.cjs
node tests/login-fit.cjs
node tests/login.cjs
python tests/verify-files.py
python tests/scope.py
```

São 8 cenários do painel, 19 do skeleton, 9 dos PDFs, 10 verificações do encaixe e 12 do login/recuperação. Os testes usam DOM e medidas controlados e conferem as implementações reais. Também são conferidas referências, IDs e sintaxe das 12 páginas e 39 arquivos JavaScript.

Não houve renderização em navegador nesta atualização. A revisão visual no notebook, a navegação real com Tab/Shift+Tab e a avaliação com leitor de tela permanecem verificações manuais; estes testes não representam uma auditoria completa de acessibilidade.
