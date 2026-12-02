# Skeleton na navegação do AlunoTec

Esta atualização parte de `AlunoTec-Consolidado-Corrigido.zip`, versão 3, com SHA-256 `6dccb47cf1c5d41028af0f8e40dd4c1c25acbb9fce912e108529911c188a639f`.

## Comportamento

Ao trocar de aba pelo menu lateral, a área de conteúdo apresenta blocos de carregamento com um brilho suave. O menu e a barra superior existentes são reaproveitados, com suas posições, controles e símbolos preservados. O efeito também acompanha a montagem inicial das páginas internas.

O desenho acompanha a área de destino: cartões em Turmas, Eletivas e Matrícula; linhas nas listas; painéis no Início/Relatórios; campos em Instituição e cópia de segurança. Os blocos são neutros, sem números, nomes de alunos ou dados simulados.

A navegação continua sendo a navegação nativa entre páginas. O efeito não cancela o clique nem altera as URLs, o histórico ou as confirmações de saída dos formulários. Ctrl/Cmd/clique do meio, abrir em outra aba, downloads e links externos não disparam a cobertura da página atual. Clicar na aba atual também não dispara uma transição de saída.

O conteúdo é revelado após o DOMContentLoaded e dois quadros de renderização. Há uma duração mínima de 180 ms e uma saída suave de 140 ms para evitar um flash. Isso não atrasa o início da navegação. O efeito representa a montagem do documento; não substitui os estados internos de consultas assíncronas ou a sincronização de cada módulo.

A preferência de movimento reduzido elimina o brilho, a duração mínima e a animação de saída. O carregamento é comunicado a leitores de tela por um status, e `aria-busy` é restaurado quando termina. Os blocos decorativos ficam fora da leitura assistiva.

O efeito é removido ao retornar pelo histórico com cache de navegação. Se uma saída for cancelada ou a navegação não concluir, a cobertura da origem é retirada em até 3,5 segundos. Uma proteção de 6 segundos evita manter a página escondida caso outro script falhe durante sua montagem.

## Páginas

Início, Frequência, Alunos, Turmas, Relatórios, Eletivas, Matrícula, Instituição e Professores. A área individual do professor e a tela existente de cópia de segurança também usam o componente compartilhado. A página de login permanece com seu design, encaixe e controles já entregues.

## Arquivos

- Criados: `shared/navigation-skeleton.js` e `shared/navigation-skeleton.css`.
- `shared/app-shell.js`: acrescenta o identificador do destino nos links existentes e informa ao componente quando o shell foi montado. Os itens, rotas e ícones não foram recriados.
- Os 11 HTMLs internos: carregam o componente no cabeçalho e atualizam a versão do script do shell para evitar cache antigo. Nenhum formulário, tabela ou conteúdo foi substituído.
- `tests/navigation-skeleton.cjs`: nove cenários do ciclo de carregamento, cancelamento, links nativos, acessibilidade e limites da cobertura, com DOM/relógio controlados.
- `tests/scope.py` e `tests/preserved-files.json`: registram as alterações autorizadas e a preservação das demais funcionalidades.

O componente não lê cadastros, não grava no armazenamento e não modifica autenticação, alunos, turmas, matrículas ou chamadas.

## Verificação

```bash
node --test tests/navigation-skeleton.cjs
node tests/login.cjs
node tests/login-fit.cjs
node --test tests/teacher-electives.cjs tests/teacher-portal.cjs
node tests/enrollment.cjs
python tests/verify-files.py
python tests/scope.py
```

Os testes com DOM controlado verificam o funcionamento dos eventos e temporizadores. Não são uma renderização real do navegador. Os breakpoints e a preferência de movimento reduzido estão implementados em CSS; a conferência visual no notebook do usuário permanece uma verificação manual.

Resultado da entrega: nove testes do skeleton e 65 verificações existentes de login, encaixe, Eletivas e Matrícula aprovados; 74 verificações automatizadas ao todo.
