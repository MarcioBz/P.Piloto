-- SQL da primeira fase. Para a versão central, use MIGRAR-PARA-SUPABASE.bat.
-- Execute uma vez no SQL Editor do projeto escolhido. O acesso passa pela
-- API Node autenticada; nenhuma tabela é liberada à chave pública do site.
begin;

create table if not exists public.alunotec_school_state (
  scope_key text primary key,
  revision bigint not null check (revision > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);

create table if not exists public.alunotec_audit_events (
  id uuid primary key,
  scope_key text not null,
  actor_id text not null,
  actor_name text not null,
  actor_role text not null,
  actor_email text not null,
  action text not null,
  message text not null,
  class_ids text not null default '[]',
  target_teacher text not null default '',
  visibility text not null default 'school',
  created_at timestamptz not null
);
create index if not exists alunotec_audit_scope_time on public.alunotec_audit_events(scope_key, created_at desc);

alter table public.alunotec_school_state enable row level security;
alter table public.alunotec_audit_events enable row level security;
revoke all on public.alunotec_school_state, public.alunotec_audit_events from public, anon, authenticated;
grant select, insert, update on public.alunotec_school_state to service_role;
grant select, insert on public.alunotec_audit_events to service_role;

create or replace function public.alunotec_write_state(
  p_scope text,
  p_expected_revision bigint,
  p_payload jsonb,
  p_events jsonb default '[]'::jsonb,
  p_seed_revision bigint default null
) returns table(revision bigint, updated_at timestamptz)
language plpgsql security invoker set search_path = '' as $$
declare
  current_revision bigint;
  next_revision bigint;
begin
  if p_scope is null or length(p_scope) > 200 or p_expected_revision < 0 or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Dados inválidos' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_scope, 0));
  select s.revision into current_revision from public.alunotec_school_state s where s.scope_key=p_scope for update;
  if coalesce(current_revision, 0) <> p_expected_revision then
    raise exception 'Revisão alterada' using errcode = '40001';
  end if;
  next_revision := case when current_revision is null then greatest(coalesce(p_seed_revision, 1), 1) else current_revision+1 end;
  insert into public.alunotec_school_state(scope_key,revision,payload,updated_at) values(p_scope,next_revision,p_payload,now())
    on conflict(scope_key) do update set revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at;
  insert into public.alunotec_audit_events
    select e.* from jsonb_populate_recordset(null::public.alunotec_audit_events, p_events) e
    where e.scope_key=p_scope on conflict(id) do nothing;
  return query select s.revision,s.updated_at from public.alunotec_school_state s where s.scope_key=p_scope;
end;
$$;
revoke all on function public.alunotec_write_state(text,bigint,jsonb,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.alunotec_write_state(text,bigint,jsonb,jsonb,bigint) to service_role;
commit;
