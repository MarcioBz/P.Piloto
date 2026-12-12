-- Estrutura central do AlunoTec. Não apaga o projeto nem as duas tabelas antigas.
-- As contas continuam autenticadas pela API Node; este esquema não fica público.
CREATE SCHEMA IF NOT EXISTS alunotec;
REVOKE ALL ON SCHEMA alunotec FROM PUBLIC;

CREATE TABLE IF NOT EXISTS alunotec.app_metadata (
  key text PRIMARY KEY,
  value text NOT NULL
);
INSERT INTO alunotec.app_metadata(key, value) VALUES('schema_version', '1') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS alunotec.institutions (
  id text PRIMARY KEY,
  inep text NOT NULL UNIQUE,
  name text NOT NULL,
  code_hash text NOT NULL,
  code_nonce text NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);

CREATE TABLE IF NOT EXISTS alunotec.teachers (
  id text PRIMARY KEY,
  institution_id text NOT NULL REFERENCES alunotec.institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  subject text NOT NULL,
  code_hash text NOT NULL UNIQUE,
  code_cipher text NOT NULL,
  code_nonce text NOT NULL,
  code_tag text NOT NULL,
  status text NOT NULL CHECK(status IN ('active', 'inactive')),
  assignments text NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);

CREATE TABLE IF NOT EXISTS alunotec.users (
  id text PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  password_salt text NOT NULL,
  role text NOT NULL DEFAULT 'ADMINISTRADOR',
  created_at text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  institution_id text REFERENCES alunotec.institutions(id),
  teacher_id text REFERENCES alunotec.teachers(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active',
  password_ready integer NOT NULL DEFAULT 1 CHECK(password_ready IN (0, 1)),
  admin_authorized integer NOT NULL DEFAULT 0 CHECK(admin_authorized IN (0, 1)),
  must_change_password integer NOT NULL DEFAULT 0 CHECK(must_change_password IN (0, 1)),
  temporary_expires_at bigint
);
-- Atualização aditiva para instalações que já concluíram a migração anterior.
ALTER TABLE alunotec.users ADD COLUMN IF NOT EXISTS admin_authorized integer NOT NULL DEFAULT 0 CHECK(admin_authorized IN (0, 1));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON alunotec.users(lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_teacher_identity ON alunotec.users(teacher_id) WHERE teacher_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS alunotec.revoked_teacher_codes (
  code_hash text PRIMARY KEY,
  code_cipher text NOT NULL,
  code_nonce text NOT NULL,
  code_tag text NOT NULL,
  created_at text NOT NULL
);

CREATE TABLE IF NOT EXISTS alunotec.teacher_workbooks (
  id text PRIMARY KEY,
  institution_id text NOT NULL REFERENCES alunotec.institutions(id) ON DELETE CASCADE,
  class_id text NOT NULL,
  year text NOT NULL,
  semester text NOT NULL,
  bimester integer NOT NULL,
  attendance text NOT NULL DEFAULT '[]',
  diary text NOT NULL DEFAULT '[]',
  grades text NOT NULL DEFAULT '[]',
  revision bigint NOT NULL DEFAULT 1,
  updated_at text NOT NULL,
  UNIQUE(institution_id, class_id, year, semester, bimester)
);

CREATE TABLE IF NOT EXISTS alunotec.sessions (
  token_hash text PRIMARY KEY,
  user_id text REFERENCES alunotec.users(id) ON DELETE CASCADE,
  institution_id text REFERENCES alunotec.institutions(id) ON DELETE CASCADE,
  teacher_id text REFERENCES alunotec.teachers(id) ON DELETE CASCADE,
  csrf_hash text NOT NULL,
  csrf_token text NOT NULL,
  expires_at bigint NOT NULL,
  created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON alunotec.sessions(expires_at);

CREATE TABLE IF NOT EXISTS alunotec.app_state (
  scope_key text PRIMARY KEY,
  revision bigint NOT NULL,
  payload text NOT NULL,
  updated_at text NOT NULL
);

CREATE TABLE IF NOT EXISTS alunotec.audit_events (
  id text PRIMARY KEY,
  row_order bigint GENERATED ALWAYS AS IDENTITY,
  scope_key text NOT NULL,
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL,
  actor_email text NOT NULL,
  action text NOT NULL,
  message text NOT NULL,
  class_ids text NOT NULL DEFAULT '[]',
  target_teacher text NOT NULL DEFAULT '',
  visibility text NOT NULL DEFAULT 'school',
  created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_scope_date ON alunotec.audit_events(scope_key, created_at);

CREATE TABLE IF NOT EXISTS alunotec.notification_receipts (
  event_id text NOT NULL REFERENCES alunotec.audit_events(id) ON DELETE CASCADE,
  account_key text NOT NULL,
  read_at text,
  dismissed_at text,
  PRIMARY KEY(event_id, account_key)
);

CREATE TABLE IF NOT EXISTS alunotec.password_recovery (
  id text PRIMARY KEY,
  user_id text REFERENCES alunotec.users(id) ON DELETE CASCADE,
  email_hash text NOT NULL,
  code_hash text NOT NULL,
  expires_at bigint NOT NULL,
  created_at bigint NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed_at bigint
);
CREATE INDEX IF NOT EXISTS recovery_email_time ON alunotec.password_recovery(email_hash, created_at);

CREATE TABLE IF NOT EXISTS alunotec.cloud_state_history (
  id text PRIMARY KEY,
  scope_key text NOT NULL,
  revision bigint NOT NULL,
  payload text NOT NULL,
  archived_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS alunotec.audit_cloud_outbox (
  id text PRIMARY KEY REFERENCES alunotec.audit_events(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS alunotec.migration_log (
  source_hash text PRIMARY KEY,
  completed_at text NOT NULL,
  counts text NOT NULL
);

-- O acesso é exclusivamente pela conexão PostgreSQL do backend, cujo papel
-- precisa ser proprietário deste esquema. Nenhum privilégio é dado ao site.
REVOKE ALL ON ALL TABLES IN SCHEMA alunotec FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA alunotec FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA alunotec REVOKE ALL ON TABLES FROM PUBLIC;

-- Perfis e métodos de sessão: atualização aditiva.
ALTER TABLE alunotec.sessions ADD COLUMN IF NOT EXISTS auth_method text NOT NULL DEFAULT 'password';
CREATE TABLE IF NOT EXISTS alunotec.initial_password_reservations (fingerprint text PRIMARY KEY, created_at text NOT NULL);
REVOKE ALL ON alunotec.initial_password_reservations FROM PUBLIC;

CREATE TABLE IF NOT EXISTS alunotec.login_limits (identity text PRIMARY KEY, failures integer NOT NULL, expires_at bigint NOT NULL);
REVOKE ALL ON alunotec.login_limits FROM PUBLIC;

-- Anos escolares oferecidos: atualização aditiva que preserva o cadastro legado.
ALTER TABLE alunotec.institutions ADD COLUMN IF NOT EXISTS school_years text NOT NULL DEFAULT '[]';

-- Última credencial recuperável apenas pela API administrativa.
CREATE TABLE IF NOT EXISTS alunotec.credential_secrets (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES alunotec.users(id) ON DELETE CASCADE,
  institution_id TEXT UNIQUE REFERENCES alunotec.institutions(id) ON DELETE CASCADE,
  ciphertext TEXT NOT NULL,
  nonce TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((user_id IS NOT NULL AND institution_id IS NULL) OR (user_id IS NULL AND institution_id IS NOT NULL))
);
REVOKE ALL ON alunotec.credential_secrets FROM PUBLIC;
