# Eletivas do professor — AlunoTec

Entrega baseada exclusivamente no `P.Piloto-main(3).zip` enviado como projeto atual. SHA-256 da entrada: `61ca597bc4eb8cfc9450b872b36ca883ea50061354e9e3a19455df30c2ede55b`.

## Conteúdo implementado

A rota existente `professores/area.html` foi ampliada. O banner compartilhado e o cadastro administrativo de Professores foram preservados. Nesta consolidação, a entrada de login e o símbolo de Matrícula recuperam as atualizações já entregues anteriormente; as rotas e o comportamento do menu/topbar permanecem os mesmos. A área administrativa de Eletivas também foi preservada.

A página apresenta indicadores, atribuições por semestre e cartões das eletivas autorizadas pela API, com disciplina, alunos, status e quatro ações:

- **Frequência:** lista por data, presença/ausência, preenchimento dos restantes como presentes, salvamento e consulta de chamadas anteriores. Justificativas existentes são consultadas e preservadas; o tratamento dos atestados permanece no fluxo do agente.
- **Diário:** eletiva/turma, data, bimestre, conteúdo, atividades, observações e assinatura nominal. Permite criar, consultar e editar o mesmo registro com controle de revisão. A assinatura associa o nome informado à identidade confirmada pelo servidor; não é uma assinatura digital certificada.
- **Notas:** avaliação, nota bimestral, observações e data. Aceita zero e notas de 0 a 10 com até duas casas decimais, incluindo vírgula. Envia somente alunos alterados e mantém a identificação ao editar.
- **Relatórios:** consulta das informações da eletiva, frequência, diário e notas no bimestre selecionado. `records.report()` produz um objeto versionado que poderá alimentar uma emissão futura. Não há botão de exportação sem funcionalidade.

Há quatro bimestres. Alterar esse filtro não muda o vínculo semestral. Trocar o semestre não exclui os registros anteriores. O calendário e os seletores são os componentes existentes do AlunoTec. O bimestre atual vem do calendário escolar informado pela API, sem presumir que os períodos escolares coincidem com trimestres civis. Se não informado, o indicador diz “Não informado” e os quatro períodos continuam selecionáveis.

Formulários usam confirmação de descarte de alterações. Durante gravações, o conteúdo fica temporariamente indisponível para evitar misturar turmas/períodos. Respostas antigas não são aplicadas após trocar o contexto. A sessão e as atribuições são verificadas novamente ao retornar à página; revogação limpa os dados apresentados.

## Fonte de dados e situação da integração

**O ZIP recebido não contém um servidor de autenticação nem um banco compartilhado ativo. Essa situação foi mantida.** `shared/teacher-service-config.js` permanece com `enabled: false`, conforme a decisão anterior de deixar a integração preparada. O servidor local incluído no projeto serve arquivos estáticos e não implementa os endpoints.

O conteúdo e os fluxos do professor estão implementados contra a API autenticada. Enquanto o serviço não existir, a tela apresenta a necessidade de configuração. Não compara o código do professor com `localStorage`, não cria uma sessão local e não mostra turmas fictícias. Os testes usam uma API controlada somente nos arquivos de testes.

Para ativação, o servidor deve implementar os contratos de [AUTENTICACAO-PROFESSORES.md](AUTENTICACAO-PROFESSORES.md) e [API-ELETIVAS-PROFESSOR.md](API-ELETIVAS-PROFESSOR.md), migrar os cadastros/chamadas existentes e confirmar os recursos na sessão. Só então deve ser habilitado o adaptador. Uma futura implementação com Supabase pode atender a esses endpoints por uma camada de servidor autenticada; nenhuma conexão Supabase ou política RLS foi criada ou simulada nesta entrega.

## Frequência compartilhada

Foi extraído o núcleo da chamada existente para `shared/attendance-core.js`. Agente e professor reutilizam identificação, estados, montagem da chamada, botões e contadores. Não há um segundo cadastro de alunos/turmas nem outra chave de frequência para professores.

A chave continua sendo:

```text
ano|idDaTurma|dataISO|turno
```

O modo local do agente continua usando `alunotec_frequencia_v1`. Com o serviço ativo e preparado, Eletivas usa o recurso `/attendance` para leitura e gravação. O cache local só é atualizado depois da confirmação do servidor. Chamadas do professor são recebidas automaticamente na abertura, no retorno à página e a cada 30 segundos com a página visível, desde que não haja rascunhos pendentes.

O professor edita somente chamadas de sua autoria, sem intervenção do agente. Chamadas do agente, sem autoria conhecida ou protegidas ficam em consulta. Se alguém alterar uma chamada enquanto outra pessoa a edita, a API deve recusar a revisão antiga; a interface conserva o rascunho e informa o conflito. Registros locais legados conflitantes são preservados e precisam ser conciliados na migração, antes da ativação.

O núcleo preserva os alunos já presentes no histórico da chamada mesmo se saíram do cadastro atual. Não modifica remanejamentos, identidade de origem, estado justificado ou metadados dos atestados. Os arquivos binários dos atestados continuam no IndexedDB existente do dispositivo; esta entrega não cria uma sincronização de anexos.

Offline: o modo local atual do agente permanece disponível quando o serviço está desativado. No modo compartilhado, falhas de conexão não são apresentadas como gravação concluída. O rascunho do professor permanece somente na página até salvar; não foi criado armazenamento offline de dados privados do professor nem uma falsa fila de sincronização.

## Organização dos dados

| Registro | Identificação e relação |
| --- | --- |
| Professor e atribuições | IDs existentes; ano e semestre referenciam as eletivas do cadastro único |
| Chamada | Ano, turma, data, turno, bimestre, alunos do dia, autoria e revisão |
| Diário | ID estável, professor, turma, ano, bimestre, data, textos, assinatura e revisão |
| Nota | ID estável; unicidade por professor/turma/ano/bimestre/aluno; notas, observações, data e revisão |
| Alunos da data | Lista autorizada pelo servidor, considerando remanejamentos e o histórico existente |

O semestre faz parte da autorização, e não da identidade da nota ou da chamada. Isso impede duplicar os mesmos registros ao alternar o seletor de atribuições. O servidor deve determinar o professor e a escola pela sessão. IDs ou permissões enviados pelo navegador não autorizam acesso.

## Arquivos desta entrega

| Arquivos | Alteração |
| --- | --- |
| `professores/area.html`, `area.css`, `area.js` | Conteúdo, identidade visual e fluxos da área já existente |
| `professores/records.js` | Validação, diário, alterações de notas e relatório por bimestre |
| `shared/attendance-core.js` | Modelo da chamada reutilizado pelas duas áreas |
| `shared/attendance-sync.js` | Leitura/gravação compartilhada e cache compatível do agente |
| `shared/teacher-service.js` | Extensão do adaptador HTTP existente |
| `frequencia/frequencia.html`, `frequencia.js` | Carregamento dos módulos e integração necessária das eletivas |
| `tests/teacher-electives.cjs`, `teacher-portal.cjs`, `helpers/portal-dom.cjs` | Regressões com dados fictícios e API controlada |
| `tests/verify-files.py`, `scope.py`, `preserved-files.json` | Verificação de referências, sintaxe e preservação da base enviada |
| `docs/ELETIVAS-PROFESSOR.md`, `API-ELETIVAS-PROFESSOR.md` | Funcionamento, limites e contrato de ativação |

O conteúdo do menu, a topbar, o banner, o gerenciamento administrativo de Professores, Matrícula, Turmas, Alunos, Relatórios e as configurações de ativação dos serviços permanecem preservados. `shared/app-shell.js` recupera somente o ícone de ficha cadastral da Matrícula. O login recupera o design, o encaixe para notebook e a recuperação de senha já entregues. Consulte `ATUALIZACOES-CONSOLIDADAS.md`.

## Verificação

Na pasta `AlunoTec`, executar:

```bash
node --test tests/teacher-electives.cjs tests/teacher-portal.cjs
node tests/enrollment.cjs
python tests/verify-files.py
python tests/scope.py
```

Os testes cobrem isolamento de professor/turma/período, diário e edição, notas zero/decimais, relatórios, ações dos quatro botões, chamadas compartilhadas, revisão e conflito HTTP 409, preservação do legado, persistência local, transporte com CSRF e recusa de acesso indevido. A API controlada não é um serviço instalado no produto. Os testes de eventos usam um DOM mínimo e não avaliam renderização visual, modal nativo ou CSS. A revisão visual em navegador e o teste entre computadores com autenticação/banco real dependem de uma instalação de validação; não foram apresentados como realizados.

Resultados nesta entrega: **26 testes de Eletivas/API/eventos e 19 testes existentes de Matrícula aprovados (45 ao todo)**; 12 páginas com referências/IDs conferidos; 35 arquivos JavaScript com sintaxe verificada; os arquivos fora do escopo preservados byte a byte, com contagem atual informada por `tests/scope.py`. O manifesto identifica separadamente as alterações de produto e de verificação.
