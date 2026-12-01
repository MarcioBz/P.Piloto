# Atualizações reunidas no AlunoTec

Esta revisão corrige a ausência, no último ZIP de Eletivas, de ajustes do login e do símbolo de Matrícula já entregues anteriormente.

A base é `AlunoTec-Eletivas-Professor.zip`, versão 1, e foram recuperados os arquivos aprovados de `AlunoTec-Icone-Matricula.zip`, versão 8. As Eletivas e sua integração com Frequência foram mantidas integralmente.

## Conteúdo recuperado

- Login com apresentação à esquerda e cartão branco sobre fundo verde à direita.
- Encaixe por medida da janela para notebooks com zoom em 100%, mantendo a rolagem quando necessária para acessar o conteúdo.
- Institucional e Professor lado a lado; Convidado abaixo.
- Formulário do professor em pop-up, com o código individual de cinco dígitos.
- Janela Esqueci minha senha, com o fluxo de código por e-mail preparado para o serviço real.
- Símbolo de ficha cadastral na opção Matrícula do menu. A frequência continua com o símbolo de calendário.

Os arquivos do login foram recuperados byte a byte da entrega anterior. O shell recebeu somente a troca do símbolo e sua definição SVG. Os itens, rotas, topbar, perfis, permissões e funcionamento do menu permanecem iguais.

## Arquivos

Recuperados/atualizados:

- `index.html`
- `login/login.css`, `login/login.js`
- `login/teacher-login.css`, `login/teacher-login.js`
- `login/fit.js`
- `login/recovery.css`, `login/recovery.js`
- `shared/app-shell.js` — somente o símbolo de Matrícula
- `docs/LOGIN-REFERENCIA.md`, `docs/RECUPERACAO-SENHA.md`
- `tests/login.cjs`, `tests/login-fit.cjs`

Documentação/manifesto ajustados: `docs/ELETIVAS-PROFESSOR.md`, `tests/scope.py`, `tests/preserved-files.json` e este documento.

Os módulos de `professores/`, de Frequência e do adaptador de serviço entregues na etapa de Eletivas permanecem sem alterações. O cadastro administrativo de Professores também foi preservado.

## Conferência

```bash
node tests/login.cjs
node tests/login-fit.cjs
node --test tests/teacher-electives.cjs tests/teacher-portal.cjs
node tests/enrollment.cjs
python tests/verify-files.py
python tests/scope.py
```

Resultado: 12 verificações do login/recuperação, 8 do encaixe, 26 de Eletivas/API/eventos e 19 de Matrícula aprovadas; 65 verificações automatizadas ao todo. Os cenários de layout usam medidas controladas. Não substituem uma revisão visual no notebook do usuário.

A configuração de autenticação, banco e envio de e-mails permanece desativada e preparada para integração real. Esta consolidação não altera essa configuração nem simula login ou envio de código.
