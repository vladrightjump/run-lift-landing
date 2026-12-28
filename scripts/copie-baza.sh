#!/usr/bin/env bash
# Copie criptată a bazei. O rulează GitHub în fiecare săptămână
# (.github/workflows/copie-baza.yml) sau organizatorul, pe calculatorul lui.
# Pașii: GHID-COPIE-BAZA.md.
#
#   PGHOST=… PGUSER=… COPIE_CHEIE=age1… scripts/copie-baza.sh [dosar]
#
# COPIE_CHEIE e cheia publică: poate doar să închidă copia. Cheia care o deschide stă
# numai la organizator. Parola bazei vine din mediu (PGPASSWORD) sau se cere pe ecran,
# nu trece prin argumente, unde ar vedea-o orice program de pe calculator.
set -euo pipefail
umask 077

dosar="${1:-$HOME/Copii-RunLift}"
: "${PGHOST:?lipsește adresa bazei}" "${PGUSER:?lipsește utilizatorul bazei}"
: "${COPIE_CHEIE:?lipsește cheia publică a copiei}"
# verify-full: conexiunea pornește numai dacă certificatul e al Supabase.
export PGDATABASE="${PGDATABASE:-postgres}" PGSSLMODE="${PGSSLMODE:-verify-full}"
export PGSSLROOTCERT="${PGSSLROOTCERT:-$(dirname "$0")/../supabase/prod-ca-2021.crt}"

if [ -z "${PGPASSWORD:-}" ]; then
  [ -t 0 ] || { echo "Lipsește parola bazei (PGPASSWORD)." >&2; exit 1; }
  read -rsp "Parola bazei: " PGPASSWORD; echo >&2
fi
export PGPASSWORD

mkdir -p "$dosar"
if git -C "$dosar" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "$dosar e într-un repo git. Alege un dosar din afara lui: copia conține date personale." >&2
  exit 1
fi

fisier="$dosar/runlift-$(date -u +%Y%m%d-%H%M%S).sql.gz.age"
trap 'rm -f "$fisier.partial"' EXIT

# Conturile Auth stau înaintea schemelor: `payments`, `gym_staff` și conturile de
# sportiv trimit la ele.
{
  pg_dump --data-only --no-owner --table=auth.users --table=auth.identities &&
  pg_dump --no-owner --schema=public --schema=runlift &&
  echo '-- COPIE COMPLETĂ'
} | gzip | age --recipient "$COPIE_CHEIE" --output "$fisier.partial"

mv "$fisier.partial" "$fisier"
echo "$fisier"
