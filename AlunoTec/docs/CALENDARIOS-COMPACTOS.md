# Calendários compactos e organização da Frequência

Base: `AlunoTec-Skeleton.zip`, versão 4, SHA-256 `6a03d452807cbdcb42a23d506e771314e38a36acbdbb988ccd270c6c2c04200d`.

## Calendários de todo o projeto

O componente compartilhado `shared/calendar.js` agora apresenta dois campos editáveis no cabeçalho: Mês e Ano. É possível digitar ou abrir as listas para selecionar. O mês aceita nome, abreviação sem ambiguidade e número de 1 a 12; o ano usa quatro dígitos. As listas têm o padrão verde do sistema e funcionam com mouse ou teclado.

Enter aplica a navegação pelo período digitado; sair do campo também aplica um valor válido. A data do formulário só muda ao escolher um dia na grade, Hoje ou Limpar. No fechamento mensal, a confirmação continua sendo o mês escolhido na grade. Escape primeiro fecha a lista aberta e descarta a edição daquele campo, mantendo o calendário aberto.

Os limites de cada tela continuam sendo respeitados. Na chamada limitada ao ano letivo, por exemplo, o seletor não libera datas de outro ano. Em campos sem essa restrição, como datas de nascimento, é possível navegar por anos anteriores. As listas evitam milhares de linhas; anos fora da faixa sugerida podem ser digitados com quatro dígitos.

O pop-up passou de 480 para no máximo 380 pixels de largura. Cabeçalho, espaçamentos e dias também foram compactados, com adaptação para celulares e janelas mais baixas. Mantém rolagem quando necessária, sem esconder os controles. Os botões de data externos preservam seu tamanho e aparência.

A atualização alcança todas as telas que usam o componente: Frequência, Relatórios, Turmas, Matrícula e área do professor, incluindo datas geradas dinamicamente nos formulários. Hoje, Limpar, datas selecionadas, dia atual, marcas de chamadas, legendas, campos obrigatórios e eventos input/change foram preservados.

## Frequência

A escolha Base Comum/Eletivas está em um cartão próprio, com o título e a orientação para escolher o tipo de turma. O cartão não contém busca nem outro seletor de ano. O ano letivo global da barra superior continua como antes.

As turmas, séries e a chamada aparecem no cartão seguinte. Os dois tipos de turma, seus contadores, o botão Voltar às turmas e os IDs usados pelo script continuam sendo os mesmos. O aviso Chamada salva acompanha os dados da turma selecionada. `frequencia/frequencia.js` não foi alterado.

## Arquivos

- `shared/calendar.js`, `shared/calendar.css`: controles editáveis, listas, navegação e visual compacto.
- `frequencia/frequencia.html`, `frequencia/frequencia.css`: dois cartões separados, com as funções existentes.
- `turmas/index.html`, `relat/relat.html`, `matricula/matricula.html`, `professores/area.html`: atualização das URLs do componente para evitar cache antigo.
- `tests/calendar.cjs`, `tests/helpers/calendar-dom.cjs`: testes de regras e eventos com DOM controlado.
- `tests/preserved-files.json`, `tests/scope.py`: registro das alterações autorizadas.

O skeleton, o login atualizado, o símbolo da Matrícula, o cadastro de Professores, o menu, a topbar e os registros existentes foram preservados.

## Verificação

```bash
node --test tests/calendar.cjs tests/navigation-skeleton.cjs tests/teacher-electives.cjs tests/teacher-portal.cjs
node tests/login.cjs
node tests/login-fit.cjs
node tests/enrollment.cjs
python tests/verify-files.py
python tests/scope.py
```

Os 14 testes do calendário cobrem nomes/números de mês, seleção pelas listas, digitação e teclado, anos fora da faixa sugerida, datas bissextas, limites, modo mensal, Hoje/Limpar, marcas e retorno do foco. Também verificam que um dia removido ao mudar o período não confirma uma data antiga.

A separação dos cartões e a preservação dos IDs da Frequência foram conferidas estruturalmente. Os testes de eventos usam um DOM controlado e não equivalem a uma renderização real no navegador. A conferência visual no computador do usuário permanece manual.

Resultado desta entrega: 14 verificações do calendário e 74 regressões existentes aprovadas; 88 verificações automatizadas ao todo, além das conferências de referências e preservação de arquivos.
