#!/bin/sh
# Cria um Postgres descartável com o que o Supabase oferece (papéis, auth, storage) e roda os testes do ponto.
# Uso: sh teste-ponto.sh   (precisa do Postgres 16 instalado e do usuário postgres)
set -e
cd "$(dirname "$0")"; B=/usr/lib/postgresql/16/bin; D=${PONTO_PG:-/tmp/pontopg}
if [ ! -d "$D/d" ]; then mkdir -p "$D"; chown postgres "$D"; su postgres -c "$B/initdb -D $D/d -A trust >/dev/null && $B/pg_ctl -D $D/d -o '-p 5544 -k $D' -l $D/log -w start >/dev/null"; fi
P="psql -q -h $D -p 5544 -U postgres"
$P -c 'drop database if exists ponto' -c 'create database ponto'
$P -d ponto -v ON_ERROR_STOP=1 >/dev/null <<'S'
do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$;
create schema extensions; create schema auth; create schema storage; grant usage on schema auth, storage, extensions to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
create table storage.buckets (id text primary key, name text, public boolean); create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant all on functions to anon, authenticated;
S
$P -d ponto -v ON_ERROR_STOP=1 -f supabase-pops.sql >/dev/null 2>&1
$P -d ponto -v ON_ERROR_STOP=1 -f supabase-ponto.sql -f supabase-ponto.sql 2>&1 | grep -v NOTICE
[ "$1" = "--so-criar" ] || $P -d ponto -f teste-ponto.sql 2>&1 | grep -v NOTICE
