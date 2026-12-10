# Correção dos lançadores no Windows

Os cinco arquivos de inicialização e configuração foram normalizados para CRLF, texto ASCII e ausência de BOM. Isso evita problemas de leitura dos comandos pelo CMD. O código da aplicação continua usando português com acentos normalmente.

Arquivos corrigidos:

- `INICIAR.bat`
- `CONFIGURAR-CONEXOES.bat`
- `MIGRAR-PARA-SUPABASE.bat`
- `TESTAR-SUPABASE.bat`
- `backend/dependencies.bat`

O lançador INICIAR chama o arquivo de dependências e depois o servidor Node. Ele não executa os outros três lançadores. MIGRAR e TESTAR também usam o arquivo de dependências.

Foi adicionada uma regra de fim de linha ao Git para manter CRLF nos arquivos BAT e CMD após checkout, independentemente de `core.autocrlf`.

Para aplicar, extraia a pasta AlunoTec do pacote atualizado sobre a pasta existente, substituindo os arquivos. Preserve `backend/.env` e os dados locais. Abra `INICIAR.bat` novamente. Esta correção não exige configurar novamente as conexões nem repetir a migração do banco.

Validação: testes do formato em bytes e de checkout real do Git passaram. Os testes de terminal também passaram. O teste de execução nativa de CMD está incluído em `tests/windows-batch.cjs` e roda somente no Windows, com scripts Node fictícios e sem acessar contas ou banco reais. O ambiente usado para preparar este pacote é Linux; a execução nativa de CMD não foi realizada aqui.
