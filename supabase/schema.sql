-- Rodar uma vez no Supabase: SQL Editor > New query > colar > Run
create table if not exists relatorios (
  id text primary key,
  data text,
  dados jsonb not null,
  atualizado timestamptz default now()
);
create table if not exists pedidos (
  id bigint generated always as identity primary key,
  url text not null,
  status text not null default 'na fila',
  criado timestamptz not null default now()
);
create table if not exists monitor (
  dia date primary key,
  rotulo text,
  rows jsonb not null
);
create table if not exists tendencias (
  dia date not null,
  categoria text not null,
  termos jsonb not null,
  primary key (dia, categoria)
);
create table if not exists coletas (
  id bigint generated always as identity primary key,
  origem text,
  resultado jsonb,
  quando timestamptz default now()
);
create table if not exists config (
  chave text primary key,
  valor jsonb
);
-- Bloqueia acesso público direto: só o servidor do site (chave service_role) lê e grava.
alter table relatorios enable row level security;
alter table pedidos enable row level security;
alter table monitor enable row level security;
alter table tendencias enable row level security;
alter table coletas enable row level security;
alter table config enable row level security;
