#!/bin/bash
# Saves a copy of the shop's Supabase database on this Mac, then checks it. It only reads.
# Run:  bash scripts/backup-db.sh
# The file holds customers' personal details: keep it private and never put it in GitHub.
# Product photos and other images are not included; they live in Supabase Storage.
set -euo pipefail
umask 077

PROJECT="egtfndqarwbdnsztcupl"
FOLDER="$HOME/Documents/admmis-shop-backups"
USER_NAME="${BACKUP_USER:-postgres.$PROJECT}"

for dir in /opt/homebrew/opt/libpq/bin /usr/local/opt/libpq/bin; do
  if [ -x "$dir/pg_dump" ]; then PATH="$dir:$PATH"; break; fi
done
command -v pg_dump >/dev/null || { echo "Please run this first:  brew install libpq"; exit 1; }

# Supabase > Connect > Session pooler. Change it here if the project ever moves.
BACKUP_HOST="${BACKUP_HOST:-aws-0-ap-south-1.pooler.supabase.com}"
if [ -z "${PGPASSWORD:-}" ]; then
  echo "1. Go to Supabase and COPY your database password."
  echo "2. Come back here and press Enter. Do not paste it."
  while true; do
    read -r _ || { echo "Stopped."; exit 1; }
    PGPASSWORD="$(pbpaste | tr -d '[:space:]')"
    WRONG=""
    case "$PGPASSWORD" in
      "") WRONG="Nothing is copied." ;;
      sb_*|eyJ*) WRONG="That is an API key, not the database password." ;;
      postgres*://*) WRONG="That is the connection string, not only the password." ;;
      bash*|*pooler.supabase.com*) WRONG="That is a command or the host, not the password." ;;
      *YOUR-*PASSWORD*) WRONG="That is Supabase's example text, not your real password." ;;
    esac
    [ "${#PGPASSWORD}" -le 72 ] || WRONG="You copied ${#PGPASSWORD} characters. That is too long to be the password."
    [ -n "$WRONG" ] || break
    echo "$WRONG Copy only the password, then press Enter here again. (Ctrl + C stops.)"
  done
  echo "Got a password with ${#PGPASSWORD} characters."
fi
export PGPASSWORD PGSSLMODE="${PGSSLMODE:-require}"

mkdir -p "$FOLDER"
FILE="$FOLDER/shop-$(date +%Y-%m-%d-%H%M%S).sql"

echo "Saving..."
# Leaves out login sessions: they are sensitive and not needed to restore the shop.
save() {
  pg_dump -h "$BACKUP_HOST" -p "${BACKUP_PORT:-5432}" -U "$USER_NAME" -d postgres --no-password \
    --schema=public --schema=auth --no-owner \
    --exclude-table-data='auth.sessions' --exclude-table-data='auth.refresh_tokens' \
    --exclude-table-data='auth.one_time_tokens' --exclude-table-data='auth.flow_state' \
    --file="$FILE.part" 2>"$FILE.log"
}
trap 'rm -f "$FILE.part" "$FILE.log"' EXIT
if ! save; then
  if grep -q "password authentication failed" "$FILE.log"; then
    echo "Password refused. A new password can take a minute to work, so trying once more..."
    sleep "${BACKUP_WAIT:-60}"
    save || { cat "$FILE.log"; echo; echo "NO BACKUP WAS MADE: Supabase refused the password."; exit 1; }
  else
    cat "$FILE.log"; echo; echo "NO BACKUP WAS MADE. The reason is in the lines above."; exit 1
  fi
fi

rows() { awk -v t="COPY $1 (" 'index($0, t) == 1 { on = 1; next } on && $0 == "\\." { exit } on { n++ } END { print n + 0 }' "$FILE.part"; }

if ! tail -5 "$FILE.part" | grep -q "PostgreSQL database dump complete" || [ "$(rows public.products)" -eq 0 ]; then
  echo "NO BACKUP WAS MADE: the file was incomplete or had no products."; exit 1
fi

echo
echo "What is in the backup:"
for t in public.products public.product_variants public.orders public.order_items public.profiles auth.users; do
  printf '  %-18s %s\n' "${t#*.}" "$(rows "$t")"
done
mv "$FILE.part" "$FILE"
echo
echo "BACKUP OK: $FILE ($(du -h "$FILE" | cut -f1 | tr -d ' '))"
