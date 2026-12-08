#!/usr/bin/env bash
# Applies the Supabase shim + migrations to a throwaway Postgres database and runs the SQL tests.
# Needs psql and a reachable Postgres (PGHOST/PGPORT/PGUSER or DATABASE_URL). Used by CI.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${GARAGE_TEST_DB:-garage_test}"
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists ${DB}" -c "create database ${DB}"
psql -v ON_ERROR_STOP=1 -q -d "${DB}" \
  -f supabase/tests/shim.sql \
  -f supabase/migrations/0001_init.sql \
  -f supabase/seed/catalog.sql \
  -f supabase/tests/sync.test.sql
