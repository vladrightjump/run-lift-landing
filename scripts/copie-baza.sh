#!/usr/bin/env bash
# Copie criptată a bazei, pe calculatorul organizatorului. Pașii: GHID-COPIE-BAZA.md.
#
#   PGHOST=… PGUSER=… scripts/copie-baza.sh [dosar]
#
# Parola bazei și parola copiei vin din mediu (PGPASSWORD, COPIE_PAROLA) sau se cer
# pe ecran. Nu trec prin argumente, unde le-ar vedea orice program de pe calculator.
set -euo pipefail
umask 077

dosar="${1:-$HOME/Copii-RunLift}"
: "${PGHOST:?lipsește adresa bazei}" "${PGUSER:?lipsește utilizatorul bazei}"
# verify-full: conexiunea pornește numai dacă certificatul e al Supabase.
export PGDATABASE="${PGDATABASE:-postgres}" PGSSLMODE="${PGSSLMODE:-verify-full}"

cere() {
  if [ -z "${!1:-}" ]; then
    [ -t 0 ] || { echo "Lipsește $2 ($1)." >&2; exit 1; }
    read -rsp "$2: " "${1?}"; echo >&2
  fi
  [ -n "${!1}" ] || { echo "Lipsește $2 ($1)." >&2; exit 1; }
  export "${1?}"
}
cere PGPASSWORD "Parola bazei"
if [ -z "${COPIE_PAROLA:-}" ]; then
  cere COPIE_PAROLA "Parola copiei"
  parola="$COPIE_PAROLA"; unset COPIE_PAROLA
  cere COPIE_PAROLA "Parola copiei, încă o dată"
  [ "$parola" = "$COPIE_PAROLA" ] || { echo "Parolele nu se potrivesc." >&2; exit 1; }
fi

mkdir -p "$dosar"
if git -C "$dosar" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "$dosar e într-un repo git. Alege un dosar din afara lui: copia conține date personale." >&2
  exit 1
fi

fisier="$dosar/runlift-$(date +%Y%m%d-%H%M%S).sql.gz.enc"
trap 'rm -f "$fisier.partial"' EXIT

# Conturile Auth stau înaintea schemelor: `payments`, `gym_staff` și conturile de
# sportiv trimit la ele.
{
  pg_dump --data-only --no-owner --table=auth.users --table=auth.identities &&
  pg_dump --no-owner --schema=public --schema=runlift &&
  echo '-- COPIE COMPLETĂ'
} | gzip | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:COPIE_PAROLA -out "$fisier.partial"

mv "$fisier.partial" "$fisier"
echo "$fisier"
