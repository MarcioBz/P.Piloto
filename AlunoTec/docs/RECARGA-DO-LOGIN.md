# Carregamento da tela de login

Ao atualizar a página repetidamente, a foto PNG de 1,6 MB podia aparecer em faixas durante o carregamento. A logo não reservava sua altura no HTML. Além disso, o botão de entrada local começava visível e só era ocultado depois da verificação da sessão no modo central, alterando a altura do formulário.

## Ajustes

- A foto do login usa uma cópia WebP sem perda: mesmos pixels e dimensões, de 1.605.539 para 1.210.100 bytes. O arquivo original continua disponível para as outras telas.
- O navegador recebe a prioridade de carregamento no início do HTML. A foto entra no fundo somente depois de carregar e terminar a decodificação; durante a espera ou uma falha, a base clara mantém o texto legível e o formulário disponível.
- A logo informa suas dimensões para reservar espaço antes do download. O indicador de conexão também tem altura mínima e aparência inicial definida.
- A entrada local começa oculta e só é revelada nas instalações que já permitem esse acesso. O modo central continua exigindo contas cadastradas.
- O e-mail inicial fica vazio, conforme a preferência informada. O servidor reconhece o tipo de imagem WebP.

O encaixe responsivo, os formulários de acesso, a recuperação de senha, a autenticação e as regras de fundadores e escolas continuam usando os fluxos existentes.

## Aplicar

1. Encerre o servidor com `Ctrl+C`.
2. Extraia o conteúdo de `AlunoTec-Correcao-Recarga-Login.zip` dentro da pasta **AlunoTec**, substituindo os arquivos.
3. Abra `INICIAR.bat`. No navegador, use `Ctrl+F5` uma vez para carregar a atualização.

O pacote pequeno não contém `.env`, certificado, dados locais ou chaves privadas. Esta correção não exige configurar novamente Gmail ou PostgreSQL nem repetir a migração. Aplique o código aos demais computadores que iniciam o servidor.

## Verificação

Os testes simulam uma imagem lenta, várias recargas com cache, falha de decodificação, ausência de imagem e navegadores sem `decode()`. Também verificam que o acesso local só aparece no modo permitido e que a API serve a foto inteira com `Content-Type: image/webp`, em SQLite e PostgreSQL descartáveis.

A conversão foi conferida pixel a pixel contra a imagem original. As referências de 12 páginas e a sintaxe de 95 arquivos JavaScript/testes foram verificadas. A suíte completa aprovou 200 testes; dois cenários específicos de SQLite permanecem ignorados no contrato PostgreSQL.

Os testes de carregamento usam controladores reais e eventos de imagem controlados. Não houve renderização em navegador nesta revisão: o executável de Chromium não está disponível neste ambiente. A gravação enviada orientou a análise visual. Nenhuma conta real ou credencial foi usada nos testes.
