# Contrato da integração de Eletivas

Complemento de `AUTENTICACAO-PROFESSORES.md`. O front-end utiliza este contrato; **os serviços descritos aqui ainda precisam ser implementados e configurados**. Não há backend oculto, credencial Supabase ou autenticação simulada nesta entrega.

## Transporte e autorização

Base existente: `/api/alunotec`, na mesma origem do site. HTTPS é obrigatório, exceto em localhost. Requisições usam cookie da sessão (`credentials: same-origin`), `cache: no-store` e `X-CSRF-Token` obtido de `/session`. O servidor deve validar origem/CSRF, usar cookies HttpOnly/Secure/SameSite, não registrar códigos/senhas e limitar tentativas de códigos individuais de cinco dígitos. Nenhuma chave privilegiada deve ser publicada no navegador.

Todos os endpoints devem autorizar a cada requisição: professor ativo, escola da sessão, turma realmente atribuída no ano/semestre e acesso permitido para a operação e data. O código individual existente continua identificando o professor entre os semestres. Inativação/exclusão revoga a sessão. A API não aceita `teacherId`, perfil ou lista de turmas do navegador como autoridade.

O perfil PROFESSOR não pode acessar recursos administrativos nem baixar o cadastro escolar completo. Administrador, Secretaria e Administrativo mantêm o gerenciamento existente; AGENTE_EDUCACIONAL e esses perfis podem usar a fonte de frequência, dentro das permissões atuais. O controle visual não substitui autorização no servidor nem políticas de acesso ao banco.

Em uma futura instalação Supabase, autenticação, vínculos e políticas devem ter proteção equivalente, inclusive em consultas diretas ao banco. As tabelas devem referenciar os IDs atuais de alunos, eletivas e professores, sem recriar cadastros.

Erros são JSON `{ "message": "..." }` com HTTP 401 (sessão), 403 (permissão), 409 (revisão/conflito), 422 (validação) ou 503 (recurso não preparado). Erros não provocam retorno ao cadastro local do professor. Falta de conexão não confirma gravação.

## Sessão e atribuições

`GET /session` deve confirmar o ator real, renovar o token CSRF e informar os recursos preparados:

```json
{
  "authenticated": true,
  "role": "PROFESSOR",
  "profile": {
    "id": "id-existente-do-professor",
    "name": "Nome cadastrado",
    "subject": "Matéria cadastrada",
    "status": "active"
  },
  "csrfToken": "token-da-sessao",
  "features": {
    "teacherElectives": true,
    "sharedAttendance": true
  }
}
```

Os nomes/IDs são ilustrativos do contrato, nunca registros inseridos pelo front-end. As flags só podem ser verdadeiras depois de o servidor disponibilizar os endpoints e conciliar o histórico local existente. A sessão do agente usa seu perfil real e `sharedAttendance`.

`GET /teacher/classes?year=2026&semester=1` retorna somente atribuições do professor da sessão:

```json
{
  "classes": [
    { "id": "id-atual-da-eletiva", "name": "Nome cadastrado", "subject": "Matéria", "studentCount": 32, "status": "Ativa" }
  ],
  "totalStudents": 32,
  "currentBimester": 1
}
```

`totalStudents` deve considerar a definição escolar de alunos distintos nas atribuições. Quando ausente por compatibilidade, a interface soma os totais das turmas. `currentBimester` é determinado pelo calendário escolar do ano consultado e pode ser omitido se não definido. Não derivá-lo arbitrariamente do mês civil. O endpoint de roster anterior permanece compatível.

## Consulta dos registros

`GET /teacher/classes/:id/workbook?year=2026&semester=1&bimester=1&date=2026-02-02&shift=Todos`

Retorno obrigatório:

```json
{
  "scope": { "year": "2026", "semester": "1", "bimester": 1 },
  "class": { "id": "id-atual-da-eletiva", "name": "Nome cadastrado", "groupName": "Turma opcional", "status": "Ativa" },
  "students": [
    { "id": "id-atual-do-aluno", "name": "Nome cadastrado", "originStudentId": "id-do-cadastro-unico", "originClassId": "id-origem", "originClassName": "Turma de origem" }
  ],
  "attendance": [],
  "selectedAttendance": null,
  "diary": [],
  "grades": [],
  "permissions": { "attendance": true, "diary": true, "grades": true }
}
```

- `students` corresponde à turma **na data solicitada**, respeitando remanejamentos existentes. Não retornar alunos de outra turma nem informações pessoais desnecessárias.
- Os três conjuntos de registros são filtrados por ano, turma, professor autorizado e bimestre. Diário e notas pertencem exclusivamente ao professor da sessão. Chamadas permitidas do agente podem ser consultadas na própria turma, sem permitir edição pelo professor. Chamadas de outro professor não devem ser expostas.
- `selectedAttendance` identifica exatamente a data/turno, mesmo se a chamada já estiver em outro bimestre. Isso permite mostrar o período correto e impede criar outra chamada mudando apenas o filtro.
- Uma mesma chave nunca deve aparecer duas vezes em `attendance`. Notas têm um registro por aluno/professor/turma/ano/bimestre. Registros históricos de alunos removidos podem permanecer nos relatórios autorizados.
- `canEdit: false` em um registro bloqueia sua edição; `permissions` controla cada ação. Essas permissões também devem ser verificadas nas escritas.
- Datas ISO `YYYY-MM-DD`; ano/semestre são strings e bimestre é inteiro de 1 a 4. Todos os registros confirmados têm `revision` inteiro positivo.

## Fonte canônica da frequência

### Leitura do agente

`GET /attendance?year=2026&type=electives`

Retorno: `{ "ready": true, "calls": [ ... ] }`, somente eletivas/ano/escola permitidos para o agente. Não enviar chamadas Base Comum nesta consulta. A página do agente mantém seu cache no formato atual e avisa sobre conflitos de migração.

### Registro de chamada

`POST /attendance` é o **mesmo endpoint** para professor e agente:

```json
{
  "semester": "1",
  "operationId": "identificador-estavel-da-operacao",
  "expectedRevisions": { "2026|id-turma|2026-02-02|Todos": null },
  "calls": [{
    "id": "2026|id-turma|2026-02-02|Todos",
    "year": "2026",
    "classId": "id-turma",
    "className": "Nome cadastrado",
    "type": "electives",
    "date": "2026-02-02",
    "shift": "Todos",
    "bimester": 1,
    "students": {
      "id-aluno": {
        "status": "presente",
        "studentId": "id-aluno",
        "originStudentId": "id-cadastro-unico",
        "studentName": "Nome cadastrado",
        "originClassId": "id-origem",
        "originClassName": "Turma de origem",
        "currentClassId": "id-turma",
        "currentClassName": "Nome cadastrado"
      }
    }
  }]
}
```

O agente não envia semestre obrigatório. O servidor determina a autorização pela sessão e pela turma/data. Para o professor, o semestre seleciona a atribuição a verificar, sem entrar na unicidade da chamada.

Regras transacionais obrigatórias no servidor:

1. Unicidade na escola por **ano + turma + data + turno**, compatível com a chave existente. O bimestre não permite duplicar uma data.
2. `expectedRevisions[id]` deve coincidir com a revisão atual; `null` significa que nenhum registro pode existir. Conflito devolve 409 sem gravação parcial.
3. `operationId` é idempotente por ator/escola. Repetição do mesmo conteúdo retorna o mesmo recibo; reutilização com conteúdo diferente é rejeitada.
4. Professor só cria/edita chamada própria, em turma ativa atribuída, sem `protectedByAgent`. Nunca substitui registro de agente ou legado sem autor conhecido. Agente que corrige uma chamada assume `source: "agent"` e `protectedByAgent: true`; a identificação original do professor pode permanecer na auditoria.
5. O servidor valida alunos da data, estados `presente`, `ausente`, `justificado`, turno, calendário/bimestre e vínculos. Os nomes/snapshots devem corresponder ao cadastro existente. Um professor não cria nem remove justificativas para contornar um registro protegido.
6. Um lote, inclusive os dias de um atestado do fluxo existente, é confirmado atomicamente. Preservar alunos antigos do histórico, justificativas, metadados e autoria. Anexos binários não são enviados por este adaptador.
7. Chamadas do agente sem bimestre no payload recebem o período do calendário escolar no servidor. Toda chamada exposta ao professor tem bimestre definido.

Somente após commit retornar:

```json
{
  "committed": true,
  "calls": [{
    "id": "mesma-chave",
    "source": "teacher",
    "teacherId": "professor-da-sessao",
    "revision": 1,
    "protectedByAgent": false
  }]
}
```

Cada item deve ser a **chamada completa**, incluindo os campos do exemplo anterior. Para gravação do agente, o recibo exige `source: "agent"` e `protectedByAgent: true`. A revisão aumenta. O cliente recusa um recibo incompleto, de outra chave ou de autoria incompatível.

## Diário

`POST /teacher/classes/:id/diary`

Payload: `id` estável, `operationId`, `year`, `semester`, `bimester`, `classId`, `date`, `content`, `activities`, `observations`, `signature` (nome), `expectedRevision` (null ao criar). Textos até 20.000 caracteres. Conteúdo, atividades, assinatura e data são obrigatórios.

A API confirma autoria pela sessão, valida o calendário, preserva o ID ao editar e registra auditoria. A assinatura confirmada tem `{ "name": "nome informado", "teacherId": "id autenticado", "signedAt": "data ISO" }`.

Resposta: `{ "entry": { ...registroCompleto, "teacherId": "id autenticado", "revision": 1, "signature": { ... } } }`. O servidor também deve aplicar idempotência para evitar duplicar uma aula após perda da resposta.

## Notas

`POST /teacher/classes/:id/grades`

Payload: `operationId`, escopo `year/semester/bimester/classId` e array `grades` somente com alterações. Cada item contém `id`, escopo, `studentId`, `assessmentGrade`, `bimesterGrade`, `observations`, `recordedDate`, `expectedRevision`.

Notas são números entre 0 e 10 com até duas casas, ou null para campo não preenchido. Zero é uma nota válida. A data de lançamento é aplicada somente às linhas alteradas. Exigir um aluno existente vinculado à turma; não criar cadastro a partir do payload. A identidade da nota é aluno + professor + turma + ano + bimestre, **sem semestre**. O ID determinístico do cliente pode ser texto; a autorização e unicidade devem ser confirmadas pelo servidor.

Todas as linhas devem ser gravadas em transação com revisões e idempotência. Resposta `{ "committed": true, "grades": [ ...registrosCompletosConfirmados ] }`, cada nota com `teacherId`, `revision` incrementada e data. Não substituir notas de outros alunos/bimestres quando uma linha for atualizada.

## Migração e ativação

1. Implementar autenticação real do professor e autorização dos endpoints. Atribuições usam os IDs já existentes e os códigos continuam os mesmos.
2. Importar os cadastros existentes com IDs estáveis. Conciliar o histórico de `alunotec_frequencia_v1` com unicidade de data/turno. Chamadas locais sem autor comprovado são do agente/protegidas; não devem virar chamadas livres para o professor.
3. Definir calendário escolar e bimestres. Preservar dados e identificar conflitos antes de declarar o serviço pronto. O cache legado conflitante não é apagado silenciosamente por este adaptador; é necessária uma conciliação administrativa/migração verificada do cache.
4. Configurar persistência, políticas por perfil e vínculos, revogação, auditoria e backup no serviço definitivo. Validar chamadas simultâneas, histórico e acesso entre professores em uma instalação de teste.
5. Habilitar as flags somente após a migração. Alterar `shared/teacher-service-config.js` para o endereço implementado e `enabled: true`. O modo local não deve ser reativado como fallback após falha de autenticação.
6. Validar professor → fonte canônica → Frequência/Eletivas do agente em computadores diferentes. Conferir diário/notas após nova sessão e conflitos de edição. Nenhum desses testes reais pode ser substituído pelos testes controlados do ZIP.
