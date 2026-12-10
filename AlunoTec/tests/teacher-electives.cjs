/* Testes de domínio e integração com API controlada; somente dados fictícios.
   Execute: node --test tests/teacher-electives.cjs */
const assert = require("node:assert/strict");
const {
  test
} = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const core = require("../shared/attendance-core.js");
const records = require("../professores/records.js");
const {
  create
} = require("../shared/attendance-sync.js");
const selected = {
  year: "2026",
  semester: "1",
  bimester: 1,
  classId: "eletiva-1"
};
const profile = {
  id: "prof-1",
  name: "Professor de Teste",
  subject: "Informática"
};
const students = [{
  id: "aluno-1",
  name: "Áluno de Teste",
  originClassId: "base-1",
  originClassName: "9º A"
}];
const teacherSession = {
  authenticated: true,
  role: "PROFESSOR",
  profile,
  csrfToken: "token-teste",
  features: {
    teacherElectives: true,
    sharedAttendance: true
  }
};
const agentSession = {
  authenticated: true,
  role: "AGENTE_EDUCACIONAL",
  features: {
    sharedAttendance: true
  }
};
function call(overrides = {}) {
  return {
    ...core.createCall({
      ...selected,
      className: "Eletiva de Teste",
      date: "2026-02-02",
      shift: "Todos",
      roster: students,
      draft: {
        "aluno-1": {
          status: "presente"
        }
      },
      now: "2026-02-02T12:00:00Z"
    }),
    source: "teacher",
    teacherId: profile.id,
    revision: 1,
    ...overrides
  };
}
function workbook(overrides = {}) {
  return {
    scope: selected,
    class: {
      id: selected.classId,
      name: "Eletiva de Teste"
    },
    students,
    attendance: [call()],
    selectedAttendance: call(),
    diary: [],
    grades: [],
    permissions: {
      attendance: true,
      diary: true,
      grades: true
    },
    ...overrides
  };
}
function diary(overrides = {}) {
  return {
    ...selected,
    id: "diario-1",
    teacherId: profile.id,
    revision: 1,
    date: "2026-02-02",
    content: "Conteúdo fictício",
    activities: "Atividade fictícia",
    observations: "",
    signature: {
      name: profile.name,
      teacherId: profile.id,
      signedAt: "2026-02-02T13:00:00Z"
    },
    ...overrides
  };
}
function grade(overrides = {}) {
  return {
    ...selected,
    id: "nota-1",
    teacherId: profile.id,
    revision: 1,
    studentId: students[0].id,
    assessmentGrade: 0,
    bimesterGrade: 8.5,
    observations: "",
    recordedDate: "2026-02-02",
    ...overrides
  };
}
function storage(data = {}) {
  const values = new Map([[core.storageKey, JSON.stringify(data)]]);
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    read: () => JSON.parse(values.get(core.storageKey))
  };
}
function service(overrides = {}) {
  return {
    enabled: true,
    session: async () => agentSession,
    canRecordAttendance: actor => actor.authenticated === true && actor.role === "AGENTE_EDUCACIONAL",
    attendance: async () => ({
      ready: true,
      calls: [call()]
    }),
    recordAttendance: async payload => ({
      committed: true,
      calls: payload.calls.map(item => ({
        ...item,
        source: "agent",
        protectedByAgent: true,
        revision: (payload.expectedRevisions[item.id] || 0) + 1
      }))
    }),
    ...overrides
  };
}
function sync(data = {}, overrides = {}) {
  const cache = storage(data);
  let count = 0;
  return {
    cache,
    bridge: create({
      storage: cache,
      service: service(overrides),
      operationId: () => `op-${++count}`
    })
  };
}
test("Chamada usa a mesma chave, estados, botões e totais da Frequência", () => {
  assert.equal(core.storageKey, "alunotec_frequencia_v1");
  assert.equal(core.key(call()), "2026|eletiva-1|2026-02-02|Todos");
  assert.equal(core.key({
    ...call(),
    shift: ""
  }), call().id);
  const summary = core.summary([{
    status: "presente"
  }, {
    status: "ausente"
  }, {
    status: "justificado"
  }]);
  assert.equal(summary.total, 3);
  assert.equal(summary.present, 1);
  assert.equal(summary.absent, 1);
  assert.equal(summary.justified, 1);
  assert.ok(Math.abs(summary.rate - 33.3333333333) < 0.00001);
  const button = core.statusButton('a"<', "presente", "Presente", "presente", true);
  assert.match(button, /data-student="a&quot;&lt;"/);
  assert.match(button, /disabled/);
  assert.match(button, /selected/);
  assert.equal(core.validDate("2026-02-29", "2026"), false);
  assert.equal(core.validDate("2024-02-29", "2024"), true);
  assert.equal(core.validDate("2025-02-01", "2026"), false);
});
test("Salvar preserva histórico de aluno removido, identificação de origem e justificativas", () => {
  const previous = call({
    students: {
      antigo: {
        status: "ausente",
        studentName: "Histórico"
      }
    }
  });
  const result = core.createCall({
    ...call(),
    previous,
    roster: students,
    draft: {
      "aluno-1": {
        status: "justificado",
        attachment: {
          id: "arquivo-1"
        },
        certificateDays: 2
      }
    }
  });
  assert.equal(result.students.antigo.studentName, "Histórico");
  assert.equal(result.students[students[0].id].originClassId, "base-1");
  assert.equal(result.students[students[0].id].attachment.id, "arquivo-1");
  assert.equal(core.draftFor(students, result)[students[0].id].status, "justificado");
  assert.throws(() => core.createCall({
    ...call(),
    roster: students,
    draft: {}
  }), /todos os alunos/);
  assert.throws(() => core.createCall({
    ...call(),
    roster: [students[0], students[0]],
    draft: {
      "aluno-1": {
        status: "presente"
      }
    }
  }), /repetidos/);
});
test("Professor não altera chamada do agente, de outro professor ou protegida", () => {
  assert.equal(core.teacherMayEdit(null, profile.id), true);
  assert.equal(core.teacherMayEdit(call(), profile.id), true);
  for (const old of [call({
    source: "agent"
  }), call({
    teacherId: "outro"
  }), call({
    protectedByAgent: true
  }), call({
    canEdit: false
  }), {
    students: {}
  }]) assert.equal(core.teacherMayEdit(old, profile.id), false);
});
test("Workbook recusa turma, professor, aluno repetido e bimestre incorretos", () => {
  assert.equal(records.validateWorkbook(workbook(), selected, profile.id).class.id, selected.classId);
  for (const data of [workbook({
    class: {
      id: "outra"
    }
  }), workbook({
    students: [students[0], students[0]]
  }), workbook({
    diary: [diary({
      teacherId: "outro"
    })]
  }), workbook({
    grades: [grade({
      bimester: 2
    })]
  }), workbook({
    attendance: [call({
      teacherId: "outro"
    })]
  }), workbook({
    attendance: [call({
      bimester: 2
    })]
  }), workbook({
    diary: [diary(), diary()]
  })]) assert.throws(() => records.validateWorkbook(data, selected, profile.id));
  // Um agente pode ter registrado a mesma data em outro bimestre: consulta protegida.
  assert.doesNotThrow(() => records.validateWorkbook(workbook({
    selectedAttendance: call({
      source: "agent",
      bimester: 2
    })
  }), selected, profile.id));
});
test("Bimestre não muda a identidade das atribuições semestrais nem apaga registros", () => {
  const other = {
    ...selected,
    semester: "2"
  };
  const row = [{
    studentId: students[0].id,
    assessmentGrade: "8",
    bimesterGrade: "",
    observations: ""
  }];
  const first = records.gradeChanges(selected, profile.id, students, row, [], "2026-02-02")[0];
  const second = records.gradeChanges(other, profile.id, students, row, [], "2026-02-02")[0];
  assert.equal(first.id, second.id);
  const nextBimester = records.gradeChanges({
    ...selected,
    bimester: 2
  }, profile.id, students, row, [], "2026-05-02")[0];
  assert.notEqual(first.id, nextBimester.id);
  assert.equal(first.semester, "1");
  assert.equal(second.semester, "2");
});
test("Diário exige conteúdo, atividades, assinatura, data e revisão para editar", () => {
  const values = {
    id: "diario-1",
    date: "2026-02-02",
    content: "Conteúdo",
    activities: "Atividades",
    observations: "",
    signature: profile.name
  };
  assert.equal(records.diaryPayload(selected, values, diary()).expectedRevision, 1);
  assert.equal(records.diaryPayload(selected, values).expectedRevision, null);
  for (const key of ["content", "activities", "signature"]) assert.throws(() => records.diaryPayload(selected, {
    ...values,
    [key]: ""
  }));
  assert.throws(() => records.diaryPayload(selected, {
    ...values,
    date: "2025-01-01"
  }));
  assert.throws(() => records.diaryPayload(selected, values, diary({
    canEdit: false
  })));
});
test("Notas aceitam zero, vírgula e duas casas; rejeitam valores fora de 0–10", () => {
  assert.equal(records.numericGrade("0"), 0);
  assert.equal(records.numericGrade("9,75"), 9.75);
  assert.equal(records.numericGrade(""), null);
  for (const value of ["-1", "11", "8.123", "NaN", "<script>", "1e1"]) assert.throws(() => records.numericGrade(value));
});
test("Notas enviam somente alterações, preservam zeros e recusam aluno externo", () => {
  const current = grade();
  const same = [{
    studentId: students[0].id,
    assessmentGrade: "0",
    bimesterGrade: "8,5",
    observations: ""
  }];
  assert.deepEqual(records.gradeChanges(selected, profile.id, students, same, [current], "2026-02-02"), []);
  const cleared = records.gradeChanges(selected, profile.id, students, [{
    ...same[0],
    bimesterGrade: ""
  }], [current], "2026-02-03");
  assert.equal(cleared[0].bimesterGrade, null);
  assert.equal(cleared[0].id, current.id);
  assert.equal(cleared[0].expectedRevision, 1);
  assert.throws(() => records.gradeChanges(selected, profile.id, students, [{
    ...same[0],
    studentId: "externo"
  }], [], "2026-02-02"));
  assert.throws(() => records.gradeChanges(selected, profile.id, students, [{
    ...same[0],
    assessmentGrade: "1"
  }], [grade({
    canEdit: false
  })], "2026-02-02"));
});
test("Relatórios unem frequência, diário, notas e alunos do histórico no mesmo período", () => {
  const historical = call({
    students: {
      antigo: {
        status: "ausente",
        studentName: "Antigo de Teste"
      },
      ...call().students
    }
  });
  const result = records.report(workbook({
    attendance: [historical],
    diary: [diary()],
    grades: [grade()]
  }), selected, profile);
  assert.equal(result.attendance.find(item => item.id === "antigo").absent, 1);
  assert.equal(result.attendance.find(item => item.id === students[0].id).present, 1);
  assert.equal(result.diary[0].signature.teacherId, profile.id);
  assert.equal(result.grades[0].assessmentGrade, 0);
  assert.equal(result.scope.bimester, 1);
  assert.equal(result.version, 1);
});
test("Modo local continua persistente, com a chave existente e sem chamadas HTTP", async () => {
  const {
    cache,
    bridge
  } = sync({}, {
    enabled: false,
    session: () => {
      throw new Error("HTTP indevido");
    }
  });
  const result = await bridge.pull("2026");
  assert.equal(result.shared, false);
  const item = call({
    source: undefined,
    revision: undefined
  });
  await bridge.commit({}, {
    [item.id]: item
  });
  assert.equal(cache.read()[item.id].students[students[0].id].status, "presente");
  assert.equal(cache.read()[item.id].source, "agent");
  assert.equal(cache.read()[item.id].protectedByAgent, true);
  const reloaded = create({
    storage: cache,
    service: {
      enabled: false
    },
    operationId: () => "op"
  });
  assert.equal((await reloaded.commit(cache.read(), cache.read()))[item.id].classId, selected.classId);
});
test("Chamada do professor chega ao cache do agente sem duplicar a mesma data", async () => {
  const {
    cache,
    bridge
  } = sync();
  assert.equal((await bridge.pull("2026")).changed, true);
  assert.equal((await bridge.pull("2026")).changed, false);
  assert.equal(Object.keys(cache.read()).length, 1);
  const previous = cache.read();
  const next = core.clone(previous);
  next[call().id].students[students[0].id].status = "ausente";
  const saved = await bridge.commit(previous, next);
  assert.equal(saved[call().id].source, "agent");
  assert.equal(saved[call().id].revision, 2);
  assert.equal(saved[call().id].protectedByAgent, true);
});
test("Conflitos preservam chamadas do agente e todo o histórico legado", async () => {
  const old = call({
    source: "agent",
    protectedByAgent: true,
    revision: 2
  });
  const legacy = call({
    revision: undefined,
    source: undefined
  });
  for (const original of [old, legacy]) {
    const {
      cache,
      bridge
    } = sync({
      [original.id]: original
    }, {
      attendance: async () => ({
        ready: true,
        calls: [call({
          revision: 3
        })]
      })
    });
    const result = await bridge.pull("2026");
    assert.equal(result.conflicts.length, 1);
    assert.deepEqual(cache.read()[original.id], JSON.parse(JSON.stringify(original)));
  }
});
test("HTTP 409 e confirmação incompleta não alteram a frequência local", async () => {
  const previous = {
    [call().id]: call()
  };
  const next = core.clone(previous);
  next[call().id].students[students[0].id].status = "ausente";
  for (const recordAttendance of [async () => {
    const error = new Error("Conflito");
    error.status = 409;
    throw error;
  }, async () => ({
    committed: true,
    calls: []
  }), async () => ({
    committed: true,
    calls: [call({
      revision: 2
    })]
  })]) {
    const {
      cache,
      bridge
    } = sync(previous, {
      recordAttendance
    });
    await assert.rejects(bridge.commit(previous, next));
    assert.deepEqual(cache.read(), previous);
  }
});
test("Revisão antiga e alteração em outra aba não sobrescrevem dados", async () => {
  const previous = {
    [call().id]: call()
  };
  const next = core.clone(previous);
  next[call().id].students[students[0].id].status = "ausente";
  const {
    cache,
    bridge
  } = sync(previous);
  const changed = call({
    revision: 2,
    students: {
      [students[0].id]: {
        status: "justificado"
      }
    }
  });
  cache.setItem(core.storageKey, JSON.stringify({
    [changed.id]: changed
  }));
  await assert.rejects(bridge.commit(previous, next), /outra aba/);
  assert.equal(cache.read()[changed.id].students[students[0].id].status, "justificado");
});
test("Gravação preserva chamadas não relacionadas criadas durante a espera", async () => {
  const previous = {
    [call().id]: call()
  };
  const next = core.clone(previous);
  next[call().id].students[students[0].id].status = "ausente";
  const other = {
    ...call(),
    classId: "outra"
  };
  other.id = core.key(other);
  const {
    cache,
    bridge
  } = sync(previous, {
    recordAttendance: async payload => {
      cache.setItem(core.storageKey, JSON.stringify({
        ...previous,
        [other.id]: other
      }));
      return {
        committed: true,
        calls: payload.calls.map(item => ({
          ...item,
          source: "agent",
          protectedByAgent: true,
          revision: 2
        }))
      };
    }
  });
  await bridge.commit(previous, next);
  assert.equal(Object.keys(cache.read()).length, 2);
  assert.deepEqual(cache.read()[other.id], other);
});
test("Fonte compartilhada rejeita perfil de professor no cache do agente e anos incorretos", async () => {
  const denied = sync({}, {
    session: async () => teacherSession
  });
  await assert.rejects(denied.bridge.pull("2026"), /perfil/);
  assert.deepEqual(denied.cache.read(), {});
  const wrongYear = sync({}, {
    attendance: async () => ({
      ready: true,
      calls: [call({
        year: "2027"
      })]
    })
  });
  await assert.rejects(wrongYear.bridge.pull("2026"));
  assert.deepEqual(wrongYear.cache.read(), {});
});
function transport(config = {
  enabled: true,
  basePath: "/api/alunotec"
}, handler = () => ({}), location = new URL("https://escola.test")) {
  const requests = [];
  const context = {
    window: {
      AlunoTecTeacherServiceConfig: config
    },
    location,
    URL,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url, options) => {
      requests.push({
        url,
        ...options
      });
      const response = await handler(url, options);
      return {
        ok: response.status ? response.status < 400 : true,
        status: response.status || 200,
        json: async () => response.body || response
      };
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../shared/teacher-service.js"), "utf8"), context);
  return {
    api: context.window.AlunoTecTeacherService,
    requests
  };
}
test("Transporte mantém sessão, CSRF, cookie e contratos dos quatro fluxos", async () => {
  const {
    api,
    requests
  } = transport(undefined, url => url.endsWith("/session") ? teacherSession : {
    ok: true
  });
  await api.session();
  await api.classes("2026", "1");
  await api.workbook("classe / 1", selected);
  await api.recordAttendance({
    calls: [call()]
  });
  await api.saveDiary("classe / 1", {
    id: "diario-1"
  });
  await api.saveGrades("classe / 1", {
    grades: []
  });
  assert.match(requests[2].url, /classe%20%2F%201\/workbook/);
  for (const request of requests.slice(1)) {
    assert.equal(request.credentials, "same-origin");
    assert.equal(request.cache, "no-store");
    assert.equal(request.headers["X-CSRF-Token"], "token-teste");
  }
  assert.equal(requests[3].method, "POST");
  assert.equal(api.canRecordAttendance(agentSession), true);
  assert.equal(api.canRecordAttendance(teacherSession), false);
  assert.equal(api.canManage({
    authenticated: true,
    role: "SECRETARIA"
  }), true);
});
test("Transporte desativado, origem externa, HTTP inseguro e 403 falham sem liberar acesso", async () => {
  const disabled = transport({
    enabled: false
  });
  await assert.rejects(disabled.api.session());
  assert.equal(disabled.requests.length, 0);
  const external = transport({
    enabled: true,
    basePath: "https://outra.test"
  });
  await assert.rejects(external.api.session(), /mesma origem/);
  assert.equal(external.requests.length, 0);
  const insecure = transport(undefined, undefined, new URL("http://escola.test"));
  await assert.rejects(insecure.api.session(), /HTTPS/);
  const forbidden = transport(undefined, () => ({
    status: 403,
    body: {
      message: "Negado"
    }
  }));
  await assert.rejects(forbidden.api.session(), error => error.status === 403);
  await assert.rejects(forbidden.api.login({
    code: "1234"
  }), /5 dígitos/);
});
