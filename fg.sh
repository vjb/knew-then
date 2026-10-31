#!/bin/bash
# Runs the Forge CLI with the credentials from .env. Masks email addresses in output.
cd "$(dirname "$0")"
set -a; . ./.env; set +a
export FORGE_API_TOKEN=$(printf %s "$FORGE_API_TOKEN" | tr -d '\r') FORGE_EMAIL=$(printf %s "$FORGE_EMAIL" | tr -d '\r')
cd "${FG_DIR:-.}"
exec "$OLDPWD/node_modules/.bin/forge" "$@"
