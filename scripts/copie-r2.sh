#!/usr/bin/env bash
# Urcă o copie criptată în Cloudflare R2, o descarcă înapoi ca s-o verifice, apoi șterge
# copiile vechi. O cheamă .github/workflows/copie-baza.yml, după `copie-baza.sh`.
#
#   R2_CONT=… R2_BUCKET=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… scripts/copie-r2.sh <fișier>
set -euo pipefail

fisier="${1:?lipsește fișierul copiei}"
: "${R2_CONT:?lipsește contul Cloudflare}" "${R2_BUCKET:?lipsește bucketul}"
: "${AWS_ACCESS_KEY_ID:?lipsește cheia R2}" "${AWS_SECRET_ACCESS_KEY:?lipsește secretul R2}"
export AWS_DEFAULT_REGION=auto

# Mereu rămân cel puțin PASTRATE copii, chiar dacă rulările s-au oprit de mult. Peste ele
# se șterge ce are ZILE sau mai mult. ZILE trece de blocarea bucketului (21 de zile), altfel
# R2 ar refuza ștergerea.
PASTRATE=4
ZILE=28

# Bucketul e în jurisdicția UE, care are adresa ei.
r2() { aws --endpoint-url "https://$R2_CONT.eu.r2.cloudflarestorage.com" s3api "$@"; }

nume="$(basename "$fisier")"
r2 put-object --bucket "$R2_BUCKET" --key "$nume" --body "$fisier" >/dev/null

inapoi="$(mktemp)"
trap 'rm -f "$inapoi"' EXIT
r2 get-object --bucket "$R2_BUCKET" --key "$nume" "$inapoi" >/dev/null
cmp "$fisier" "$inapoi" || { echo "Copia din R2 diferă de cea trimisă." >&2; exit 1; }
echo "Urcată și verificată: $nume ($(wc -c <"$fisier" | tr -d ' ') octeți)"

# Numele conține data, deci ordinea alfabetică e ordinea în timp.
zile=$((ZILE - 1))
limita="runlift-$(date -u -d "$zile days ago" +%Y%m%d 2>/dev/null || date -u -v-"${zile}"d +%Y%m%d)"
lista="$(r2 list-objects-v2 --bucket "$R2_BUCKET" --prefix runlift- --query 'Contents[].[Key]' --output text)"
printf '%s\n' "$lista" | sort -r | tail -n "+$((PASTRATE + 1))" | while read -r veche; do
  [[ "$veche" < "$limita" ]] || continue
  r2 delete-object --bucket "$R2_BUCKET" --key "$veche" >/dev/null
  echo "Ștearsă: $veche"
done
