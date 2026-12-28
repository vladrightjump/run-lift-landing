#!/usr/bin/env bash
# Înlocuiește copia criptată din Cloudflare R2: o urcă pe cea nouă, o descarcă înapoi ca s-o
# verifice și abia apoi o șterge pe cea veche. O cheamă .github/workflows/copie-baza.yml,
# după `copie-baza.sh`.
#
#   R2_CONT=… R2_BUCKET=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… scripts/copie-r2.sh <fișier>
set -euo pipefail

fisier="${1:?lipsește fișierul copiei}"
: "${R2_CONT:?lipsește contul Cloudflare}" "${R2_BUCKET:?lipsește bucketul}"
: "${AWS_ACCESS_KEY_ID:?lipsește cheia R2}" "${AWS_SECRET_ACCESS_KEY:?lipsește secretul R2}"
export AWS_DEFAULT_REGION=auto

# Bucketul e în jurisdicția UE, care are adresa ei.
r2() { aws --endpoint-url "https://$R2_CONT.eu.r2.cloudflarestorage.com" s3api "$@"; }

# Limita noastră: R2 nu are una de cheltuieli, iar gratuit sunt 10 GB. Cu un singur fișier
# de cel mult 100 MB, copia nu poate ajunge acolo.
LIMITA=100000000
nou="$(wc -c <"$fisier" | tr -d ' ')"
if [ "$nou" -gt "$LIMITA" ]; then
  echo "Copia are $nou octeți, peste limita de $LIMITA. N-o urc." >&2
  exit 1
fi

# Fiind o singură copie, una goală n-are voie s-o înlocuiască pe cea bună. O scădere la mai
# puțin de jumătate înseamnă, aproape sigur, date pierdute: rularea pică și copia veche rămâne.
# shellcheck disable=SC2016 # ghilimelele inverse sunt ale JMESPath
vechi="$(r2 list-objects-v2 --bucket "$R2_BUCKET" --prefix runlift- --query 'max(Contents[].Size || `[0]`)' --output text)"
if [ $((nou * 2)) -lt "$vechi" ]; then
  echo "Copia nouă are $nou octeți, cea din R2 $vechi. N-o înlocuiesc: verifică întâi baza." >&2
  exit 1
fi

nume="$(basename "$fisier")"
r2 put-object --bucket "$R2_BUCKET" --key "$nume" --body "$fisier" >/dev/null

inapoi="$(mktemp)"
trap 'rm -f "$inapoi"' EXIT
r2 get-object --bucket "$R2_BUCKET" --key "$nume" "$inapoi" >/dev/null
cmp "$fisier" "$inapoi" || { echo "Copia din R2 diferă de cea trimisă." >&2; exit 1; }
echo "Urcată și verificată: $nume ($nou octeți)"

# Rămâne o singură copie. Dacă ceva a picat mai sus, cea veche e încă la locul ei.
lista="$(r2 list-objects-v2 --bucket "$R2_BUCKET" --prefix runlift- --query 'Contents[].[Key]' --output text)"
while read -r veche; do
  [ "$veche" != "$nume" ] || continue
  r2 delete-object --bucket "$R2_BUCKET" --key "$veche" >/dev/null
  echo "Ștearsă: $veche"
done <<<"$lista"
