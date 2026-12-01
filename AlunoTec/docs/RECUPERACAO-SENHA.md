# Recuperação de senha por código de e-mail

Foi acrescentada a janela aberta pelo botão **Esqueci minha senha?**. A entrada do agente educacional com INEP, o código individual de cinco dígitos do professor e o botão Convidado abaixo dos acessos já existiam e foram preservados.

## Fluxo acrescentado

1. Informar o e-mail da conta e solicitar o código.
2. Após a confirmação do serviço, informar o código de seis dígitos recebido, a nova senha e sua confirmação.
3. O serviço valida o desafio e troca a senha. A interface mostra sucesso somente quando recebe a confirmação dessa operação.

O código de recuperação de seis dígitos é diferente do código de cinco dígitos do professor. Esta janela não troca códigos de professores nem cria uma sessão local após recuperar uma senha.

## Situação atual do envio

O projeto continua sem um serviço real de contas e de envio de e-mails configurado, conforme a arquitetura anterior. Portanto, **esta entrega prepara a interface e a integração; ainda não envia e-mails reais**. A janela abre e informa a pendência. O envio fica bloqueado até os dois métodos de recuperação existirem no adaptador real da escola.

Não há códigos de exemplo, geração de código no navegador nem armazenamento de códigos ou senhas no localStorage/sessionStorage. O desafio fica em memória e os campos são limpos ao fechar a janela. Respostas tardias de uma janela fechada não reabrem a recuperação.

## Integração com a autenticação existente

Os métodos abaixo pertencem ao mesmo `window.AlunoTecAuth` que atenderá os acessos principal e institucional. A integração real deve preservar os outros métodos desse adaptador.

| Método | Entrada | Confirmação esperada |
| --- | --- | --- |
| `forgotPassword` | `{email, delivery: "email_code"}` | `{accepted: true, delivery: "email_code", challengeId: "identificador opaco do servidor"}` |
| `resetPassword` | `{email, challengeId, code, password}` | `{changed: true}` |

Uma resposta genérica, sem a confirmação acima, não avança para a etapa seguinte. Erros rejeitam a Promise com uma mensagem segura. O identificador do desafio nunca deve ser o próprio código.

O backend deverá gerar e enviar o código ao e-mail da conta, validar expiração e tentativas, permitir uso único e substituir a senha de forma atômica. A resposta à solicitação deve ser uniforme para e-mails existentes e inexistentes. O texto da interface reflete isso: “Se o e-mail estiver cadastrado, você receberá um código”.

O serviço deverá usar HTTPS, validação de origem/CSRF conforme a arquitetura de contas, armazenamento protegido do desafio e do hash de senha e limites de solicitação/validação. O código, a nova senha e identificadores sensíveis não devem ser registrados em logs ou colocados em URLs. Após a troca, o serviço deve invalidar o desafio e tratar as sessões anteriores segundo sua política.

Essa implementação pode integrar o futuro backend/Supabase previsto no projeto. Nenhum backend, projeto Supabase, SMTP ou provedor de e-mail foi criado ou ativado nesta alteração.

## Arquivos desta etapa

Criados: `login/recovery.js`, `login/recovery.css` e este documento.

Alterados: `index.html`, o antigo acionamento de recuperação em `login/login.js`, `tests/login.cjs` e os hashes em `tests/preserved-files.json`.

Os estilos do login, o encaixe no notebook, os formulários institucional/professor, o visitante e as demais páginas permanecem inalterados.

## Validação

`node tests/login.cjs` cobre os acessos anteriores e seis cenários novos de recuperação com provedor controlado: configuração ausente, confirmação do serviço, preservação dos zeros no código, senhas divergentes, resposta incompatível, código rejeitado/expirado, limpeza de campos, resposta tardia e descarte do desafio ao reiniciar. São doze grupos de verificações no total.

As verificações de arquivos/escopo e o teste do encaixe do login também são executados. Os testes não enviam e-mails e não validam um servidor real. A conferência visual no navegador permanece pendente.
