#!/usr/bin/env bash
# Runs tests/rls.sql against a throw-away local Postgres (needs the postgres binaries, no Supabase account). Exit code 1 if any line says FAIL.
set -u; cd "$(dirname "$0")/.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1); [ -z "$PGBIN" ] && PGBIN=$(dirname "$(command -v postgres)")
D=$(mktemp -d); trap 'su postgres -c "$PGBIN/pg_ctl -D $D/db stop -m immediate" >/dev/null 2>&1; rm -rf "$D"' EXIT
chmod 755 "$D"; chown postgres "$D" 2>/dev/null
RUN() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
RUN "$PGBIN/initdb -D $D/db -A trust >/dev/null && $PGBIN/pg_ctl -D $D/db -o '-p 54399 -k $D -c listen_addresses=' -l $D/log start -w >/dev/null"
P="psql -v ON_ERROR_STOP=1 -q -h $D -p 54399 -U postgres"
RUN "$P -c 'create database t' postgres"
RUN "$P -d t -f $PWD/tests/local-shim.sql && $P -d t -f $PWD/supabase/schema.sql && $P -d t -f $PWD/supabase/migration_push.sql && $P -d t -f $PWD/supabase/migration_security.sql" >/dev/null || { echo "SETUP FAILED"; exit 1; }
OUT=$(RUN "psql -q -h $D -p 54399 -U postgres -d t -f $PWD/tests/rls.sql 2>&1")
echo "$OUT" | grep -E "PASS|FAIL|ERROR|RESULT"
echo "$OUT" | grep -q "RESULT: ALL PASSED" || { echo "RESULT: FAILED"; exit 1; }
echo "$OUT" | grep -q "FAIL  " && { echo "RESULT: FAILED"; exit 1; }
[ "$(echo "$OUT" | grep -c "PASS  ")" -ge 40 ] || { echo "RESULT: too few checks ran"; exit 1; }
echo "RESULT: all $(echo "$OUT" | grep -c "PASS  ") checks passed"
