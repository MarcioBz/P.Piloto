# Recarga de Frequência e Turmas

Na gravação, as duas páginas mostram por um instante o conteúdo sem o menu e uma faixa verde ocupando a altura da tela. A marcação inicial usava `app-shell` ou `app-layout`, com `main-area`. O shell só acrescentava `app` e `main` depois de carregar o JavaScript. Antes dessa montagem, as regras do banner compartilhado e a cobertura inicial do skeleton não alcançavam essas estruturas.

## Correção

Frequência e Turmas agora já usam `app` e `main` no HTML, preservando `main-area`, os identificadores e os controles existentes. O banner recebe seu contêiner desde o início e o conteúdo permanece coberto durante a preparação da página.

A regra do skeleton também cobre as duas estruturas antigas até sua normalização. A versão do CSS foi atualizada nas duas páginas para evitar uma cópia anterior em cache. O efeito de carregamento, a navegação nativa, a preferência por movimento reduzido e os temporizadores de liberação permanecem.

## Aplicar

1. Extraia o conteúdo de `AlunoTec-Recarga-Frequencia-Turmas.zip` dentro da pasta **AlunoTec**, substituindo os arquivos.
2. Com o servidor em funcionamento, pressione `Ctrl+F5` no navegador e confira a atualização das duas abas.

O pacote contém apenas os arquivos desta correção, a documentação e o manifesto de verificação. Não inclui `.env`, certificado, bancos ou chaves. A configuração de Gmail e Supabase e as senhas permanecem as mesmas. Não é necessário executar configuração ou migração novamente.

## Verificação

Passaram os 67 testes existentes de navegação, integração das telas, permissões, frequência docente e acessibilidade. A comparação dos HTMLs confirma que os IDs e os atributos de inputs, selects, botões e formulários não foram alterados. As referências das 12 páginas e a sintaxe dos 95 arquivos JavaScript/testes também foram verificadas.

A análise visual usa a gravação enviada. Os testes exercitam os controladores com DOM controlado e a estrutura dos HTMLs; não substituem a conferência da renderização no navegador após aplicar o pacote.
