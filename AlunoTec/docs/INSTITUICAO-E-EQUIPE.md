# Instituição: lista, anos escolares e equipe

A aba Instituição passa a usar o modelo das referências enviadas: banner existente, quatro indicadores, lista pesquisável, filtro por ano escolar e botão Nova instituição. Os indicadores mostram total de instituições, quantas têm anos configurados, quantidade de anos distintos atendidos e instituição em uso.

O cadastro e a edição ficam em uma janela com cabeçalho verde, fechamento visível, conteúdo com rolagem e rodapé com Cancelar e Salvar. O formulário contém nome da escola, código do agente gerado ao salvar, INEP de oito dígitos, anos do Ensino Fundamental de 1º a 9º, secretária e vários coordenadores. Os nomes dos anos ficam visíveis junto às caixas de seleção.

Os anos são gravados no campo `alunotec.institutions.school_years`. A inicialização acrescenta esse campo automaticamente, preservando instituições e dados antigos. Escolas antigas começam sem anos configurados; a lista informa essa condição. A janela exige selecionar pelo menos um ano para salvar. A API mantém compatibilidade com cadastros antigos que não enviavam esse campo.

Após configurar os anos, os seletores de novos cadastros em Turmas e Matrícula usam as opções da escola autenticada. A API também rejeita novos cadastros fora dessa configuração. Alterar os anos oferecidos não exclui os registros históricos das séries anteriores. O ano letivo do topo, como 2026, continua independente dos anos/séries oferecidos pela escola.

A equipe pode ser criada junto à instituição ou editada posteriormente em Editar instituição. A secretária e cada coordenador têm e-mails e senhas próprios. Adicionar coordenador cria outra linha, sem sobrescrever as anteriores. Uma linha totalmente vazia é ignorada; uma linha parcialmente preenchida precisa ser completada. E-mails não podem se repetir.

Novas contas recebem senhas numéricas exclusivas de oito dígitos. Os acessos aparecem na confirmação, com botões para copiar. Alterar somente nome ou anos da instituição mantém as senhas existentes. Alterar o e-mail de um funcionário mantém a senha e encerra suas sessões anteriores. Administradores podem consultar a última credencial protegida ou confirmar uma alteração em **Ver senhas e códigos** e **Alterar senha ou código**. Credenciais antigas que existem apenas como hash não são recuperáveis. Veja [os detalhes desta atualização](ACESSOS-E-PAINEIS-ESCOLARES.md). Remover um funcionário na edição desativa apenas a conta correspondente, sem apagar seu histórico.

O código do agente permanece com cinco dígitos. Editar a instituição preserva o código atual; Gerar código do agente o substitui e encerra os acessos institucionais anteriores. Os códigos antigos não são revelados ao reabrir a edição.

A escolha da instituição em uso continua explícita. Trocar de escola aguarda a gravação da cópia atual e rotaciona a sessão e o CSRF. Instituições só podem ser gerenciadas pela administração; funcionários não podem alterar os anos, editar outra escola ou informar contas de outra instituição. O servidor verifica esses limites independentemente da interface.

A função de excluir instituição continua na janela de edição, exigindo confirmar o INEP. Contas institucionais antigas e eventuais contas extras de secretaria continuam gerenciáveis em Dados e cópia de segurança → Contas de acesso.

## Aplicar a atualização

Encerre os servidores antigos, substitua os arquivos pela pasta AlunoTec deste pacote e preserve `backend/.env`, o certificado e eventuais dados locais. Atualize os dois computadores que compartilham o banco. Abra INICIAR.bat novamente; não é necessário repetir a importação do SQLite ou criar outro Supabase.

Os arquivos BAT continuam em CRLF, ASCII e sem BOM, com a proteção de fim de linha pelo Git. A atualização não contém senhas reais, cópias do banco ou dependências instaladas.

## Verificação

A suíte de testes verifica as permissões existentes e os novos fluxos: múltiplos coordenadores, senhas distintas, edição com hashes preservados, desativação individual, dados de outra escola rejeitados, filtros, confirmação de acessos e anos escolares validados no backend. As verificações de interface executam os controladores em DOM controlado. A inspeção visual em um navegador real continua necessária; o ambiente usado para esta revisão não possui um navegador executável instalado.
