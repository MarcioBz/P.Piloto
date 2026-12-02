# Página de login — 30/11/2026

A entrada foi adaptada à imagem enviada, preservando as outras páginas e os dados existentes.

- Apresentação à esquerda, com marca, foto da sala, texto e quatro benefícios.
- Painel verde à direita com cartão branco, cantos arredondados e formas decorativas suaves.
- Campos de e-mail e senha, opção de lembrar acesso, recuperação e botão Entrar no AlunoTec.
- Institucional e Professor lado a lado; Convidado ocupa a linha seguinte.
- Professor abre o formulário existente em um pop-up, com fechamento, retorno do foco e limpeza do código.
- A entrada Usar neste dispositivo foi mantida abaixo dos três acessos.
- Layout de duas colunas em computadores, medidas compactas para notebooks com pouca altura e uma coluna em telas menores.

## Arquivos alterados

- `index.html`
- `login/login.css`
- `login/login.js`
- `login/teacher-login.css`
- `login/teacher-login.js`
- `tests/scope.py`
- `tests/preserved-files.json`

Criados: este documento e `tests/login.cjs`.

As imagens e a marca já pertenciam ao projeto. O formulário institucional e os métodos existentes de autenticação foram reutilizados. Nenhum arquivo de navegação, turma, aluno, relatório, matrícula ou gerenciamento de professores foi alterado nesta revisão.

## Funcionamento dos acessos

Usar neste dispositivo mantém a entrada local de edição. Convidado mantém a visualização local. Esses modos não criam uma conta online. O indicador Online representa a conectividade informada pelo navegador.

Os acessos por e-mail, institucional e código de professor continuam dependendo do serviço autenticado da escola. Esta alteração visual não ativa nem simula esse serviço. Quando não há configuração, o acesso online continua indisponível e o acesso local segue disponível. O campo do professor permite digitar os cinco dígitos; ao tentar entrar, a interface explica que o serviço de autenticação precisa ser configurado, sem validar códigos no navegador. O rótulo do botão principal mantém o texto da imagem, acompanhado do aviso de indisponibilidade existente.

## Validação

- `node tests/login.cjs`: seis verificações aprovadas com DOM e serviço controlados. Cobrem entrada local/convidado, preservação dos bloqueios, pop-up, visibilidade da senha, envio principal e institucional, cinco dígitos com zeros iniciais, recusa de acesso e estado offline.
- `python3 tests/verify-files.py`: referências de arquivos, IDs e sintaxe JavaScript.
- `python3 tests/scope.py`: preservação dos arquivos fora do escopo e comparação das alterações autorizadas.

Também foram comparados os IDs anteriores, as definições SVG existentes, os arquivos das demais abas e o trecho de estilos do formulário institucional. Os testes controlados verificam o comportamento dos scripts; não substituem um teste com o serviço de autenticação real.

A prévia visual no navegador não foi executada nesta revisão.

## Ajuste posterior de altura

Na faixa de computador entre 821 e 1000 pixels de altura útil, foram reduzidos os espaçamentos verticais da apresentação, dos benefícios, do cartão de acesso e dos rodapés. Isso permite acomodar a tela da imagem enviada sem reduzir fontes ou ícones e sem ocultar campos ou botões. As regras anteriores para notebooks mais baixos e celulares permanecem.

Nesta etapa, somente `login/login.css`, este documento e o hash correspondente em `tests/preserved-files.json` foram atualizados. Não foi usado `overflow: hidden` no corpo da página para esconder conteúdo que não coubesse.

## Correção para o notebook com zoom em 100%

O ajuste por faixas fixas de altura foi complementado por `login/fit.js`. O script lê a área útil que o navegador informa e mede o painel, os controles e os dois rodapés após o layout. Quando necessário, calcula uma redução proporcional para acomodar o login na janela. O zoom do navegador não é alterado.

O quadro de encaixe só é ativado após a medição e é recalculado ao redimensionar a janela, carregar imagens e fontes ou exibir novos avisos. Os pop-ups institucional e do professor ficam fora desse quadro. Celulares e janelas em que o conteúdo exigiria uma redução excessiva conservam a rolagem, permitindo acessar todos os controles.

Arquivos desta correção: `index.html`, `login/login.css`, novo `login/fit.js`, novo `tests/login-fit.cjs`, este documento e os hashes em `tests/preserved-files.json`. Os demais scripts e páginas permanecem iguais à entrega anterior.

`node tests/login-fit.cjs`: oito verificações aprovadas com medidas controladas. Incluem janelas de 1920 × 938, 1536 × 750, 1366 × 625 e 1280 × 580, rodapé excedente, novos avisos, ampliação da janela e preservação da rolagem acessível. Essas medidas são cenários de teste do algoritmo; não representam uma renderização do navegador do usuário.

## Correção do campo do código do professor

O campo estava desativado junto com a autenticação ainda não configurada. Agora recebe foco ao abrir o pop-up e permite digitar os cinco dígitos, preservando zeros iniciais. O botão valida o formato e, sem provedor, mostra a pendência de configuração. Não consulta códigos em armazenamento local, não cria sessão e não libera as turmas sem autenticação real. Fechar o pop-up continua limpando o código. Durante uma tentativa real de login, o campo e o botão ficam bloqueados somente até a resposta do serviço.

Arquivos desta correção: `login/teacher-login.js`, `index.html` (versão do script para evitar cache antigo), a regressão existente em `tests/login.cjs`, este documento e os hashes correspondentes em `tests/preserved-files.json`. O design do login, seu encaixe e o símbolo de Matrícula permanecem preservados.
