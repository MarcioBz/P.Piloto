# AlunoTec

Sistema de gestão escolar para instituições, equipes administrativas e professores. Reúne matrículas, alunos, turmas, eletivas, frequência e relatórios.

> Projeto piloto em desenvolvimento.

## Como executar

No Windows, abra `AlunoTec/INICIAR.bat`. O atalho prepara as dependências de produção e inicia o servidor Node.js. Acesse o endereço informado no terminal, normalmente `http://127.0.0.1:3000/index.html`, e mantenha o servidor aberto.

O projeto exige Node.js 22.16 ou superior. A autenticação atual usa a API Node; abrir apenas o HTML ou usar Live Server não fornece os serviços de login e de dados.

Se as conexões ainda não foram configuradas, siga o [guia de instalação e banco central](AlunoTec/README.md). Se o Supabase já está em uso, preserve `AlunoTec/backend/.env` e os dados locais existentes ao atualizar. As instalações dos dois colaboradores devem apontar para o mesmo banco para compartilhar os cadastros.

## Perfis

Administração, Secretária escolar e Coordenação usam o formulário de e-mail e senha. Agente educacional usa INEP e código institucional. Professor usa código individual. Visitante escolhe uma instituição e recebe acesso de consulta.

As permissões e o isolamento entre instituições são verificados pela API. Veja [login, perfis e permissões](AlunoTec/docs/LOGIN-PERFIS-E-PERMISSOES.md).

## Revisão geral e tamanho do projeto

A [análise geral](AlunoTec/docs/REVISAO-GERAL.md) descreve os ajustes de leitura, textos, validações e otimização do pacote.

O arquivo antigo `AlunoTec.rar`, na raiz, não é necessário para executar o sistema. Ele foi retirado do pacote revisado. Se você copiar a atualização por cima de uma pasta antiga, remova esse arquivo remanescente e a duplicata `AlunoTec/assets/images/dashboard-sala.png` para obter a mesma redução de tamanho. A imagem usada pelas telas continua em `AlunoTec/assets/images/login-sala.webp`. A foto de sala agora é compartilhada em WebP entre a entrada e os banners.

## Equipe

**Criador:** Márcio Bezerra.

**Colaboradores:** Estevam Martins e Mateus Ferreira.

## Autoria e uso

O AlunoTec é um projeto desenvolvido por Márcio Bezerra, Estevam Martins e Mateus Ferreira. Este README não concede, por si só, uma licença de reutilização do código. Qualquer utilização deve respeitar a autoria e a licença aplicável.
