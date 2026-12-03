# Skeleton na navegação do AlunoTec

Esta atualização parte de `AlunoTec-Skeleton-Completo.zip`, versão 13, com SHA-256 `f35e92ac2c723a05b76da1bca9d981dbb9d5702e1e446fc3c25e1dc32507cc58`.

## Comportamento

Ao trocar de aba pelo menu lateral, a área de conteúdo e os controles da barra superior apresentam blocos de carregamento com um brilho suave. O menu continua visível durante essas trocas. O destino recebe um destaque temporário e o indicador de seleção tem uma entrada discreta de 180 ms. A seleção real e `aria-current` continuam sendo definidos pela página aberta; uma navegação cancelada restaura o destaque anterior.

Na primeira abertura de uma página interna na sessão da aba do navegador, a lateral também apresenta placeholders no lugar da marca, dos itens e do rodapé. A quantidade de linhas segue o menu já permitido ao perfil, sem inventar opções. A cobertura é encaixada dentro da lateral existente e removida junto com o restante do carregamento. Nenhum link, evento, rota, símbolo ou controle é substituído.

A marca visual `alunotec_sidebar_intro_v1` em `sessionStorage` evita repetir a apresentação da lateral ao mudar de página ou atualizar na mesma sessão. Uma nova sessão permite a apresentação novamente. Se a leitura ou a gravação dessa marca for bloqueada, a apresentação opcional da lateral é dispensada e o menu permanece disponível. No celular, a lateral mantém sua abertura e seu fechamento originais; o efeito não abre o menu automaticamente.

A barra recebe placeholders para ano letivo, notificações, conexão e perfil, incluindo o avatar. A camada temporária é encaixada dentro da própria barra, sem substituí-la ou recriar seus controles. A altura, o posicionamento e a rolagem continuam seguindo a estrutura existente. Em telas menores, os placeholders acompanham a composição compacta da barra.

Enquanto a transição está ativa, os controles reais da barra ficam visualmente ocultos e fora da interação. A lateral recebe essa proteção somente na apresentação inicial. Seus dados e eventos continuam intactos. A conclusão do carregamento revela conteúdo e controles, remove as camadas temporárias e restaura os valores anteriores de `aria-busy`.

O desenho acompanha a área de destino: cartões em Turmas, Eletivas e Matrícula; linhas nas listas; painéis no Início/Relatórios; campos em Instituição e cópia de segurança. Os blocos são neutros, sem números, nomes de alunos ou dados simulados.

A navegação continua sendo a navegação nativa entre páginas. O efeito não cancela o clique nem altera as URLs, o histórico ou as confirmações de saída dos formulários. Ctrl/Cmd/clique do meio, abrir em outra aba, downloads e links externos não disparam a cobertura da página atual. Clicar na aba atual também não dispara uma transição de saída.

O conteúdo e a barra são revelados após o DOMContentLoaded e dois quadros de renderização. Há uma duração mínima de 180 ms e uma saída suave de 140 ms para evitar um flash. Isso não atrasa o início da navegação. O efeito representa a montagem do documento; não substitui os estados internos de consultas assíncronas ou a sincronização de cada módulo.

A preferência de movimento reduzido elimina o brilho, a duração mínima, as animações de saída e a animação do indicador da lateral. O carregamento é comunicado a leitores de tela por um status, e `aria-busy` é restaurado quando termina. Os blocos decorativos ficam fora da leitura assistiva.

O skeleton também respeita a redução de animações escolhida no painel global de acessibilidade. A integração está descrita em `ACESSIBILIDADE.md` e acrescenta um cenário de teste, totalizando 19 no componente de navegação. Os 18 cenários da atualização da lateral continuam preservados.

O efeito é removido ao retornar pelo histórico com cache de navegação. Se uma saída for cancelada ou a navegação não concluir, a cobertura da origem é retirada em até 3,5 segundos. Uma proteção de 6 segundos evita manter a página escondida caso outro script falhe durante sua montagem.

## Páginas

Início, Frequência, Alunos, Turmas, Relatórios, Eletivas, Matrícula, Instituição e Professores. A área individual do professor e a tela existente de cópia de segurança também usam o componente compartilhado. A página de login permanece com seu design, encaixe e controles já entregues.

## Arquivos

- `shared/navigation-skeleton.js` e `shared/navigation-skeleton.css`: incluem a apresentação inicial da lateral e o destaque temporário de destino no componente existente, mantendo o skeleton do conteúdo e da barra superior.
- `shared/app-shell.js`: permanece idêntico à versão anterior; continua informando ao componente quando o shell foi montado. Os itens, rotas e ícones não foram recriados.
- Os 11 HTMLs internos: atualizam somente as versões das referências do CSS e JavaScript do skeleton, para evitar cache antigo. Nenhum formulário, tabela ou conteúdo foi substituído.
- `tests/navigation-skeleton.cjs`: 18 cenários do ciclo de carregamento, sessão da lateral, armazenamento bloqueado, cancelamento, links nativos, acessibilidade, limites da cobertura e preservação dos controles, com DOM/relógio controlados.
- `tests/scope.py` e `tests/preserved-files.json`: registram as alterações autorizadas e a preservação das demais funcionalidades.

O componente consulta e grava somente a marca visual citada em `sessionStorage`. Não acessa `localStorage`, cadastros, autenticação, alunos, turmas, matrículas ou chamadas.

## Verificação

```bash
node --test tests/navigation-skeleton.cjs
python tests/verify-files.py
python tests/scope.py
```

Os testes com DOM controlado verificam o funcionamento dos eventos e temporizadores. Não são uma renderização real do navegador. Os breakpoints e a preferência de movimento reduzido estão implementados em CSS; a conferência visual no notebook do usuário permanece uma verificação manual.

Resultado desta atualização: 18 testes do skeleton aprovados, incluindo a apresentação da lateral uma vez por sessão, a troca rápida de destino, o retorno pelo histórico, os temporizadores de segurança e a preservação dos itens e eventos reais. IDs, referências e sintaxe das 12 páginas e 38 arquivos JavaScript também foram conferidos. A comparação com a versão 13 confirma que os HTMLs mudaram somente as duas referências de versão do skeleton e que os demais módulos permanecem intactos.
