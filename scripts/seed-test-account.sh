#!/usr/bin/env bash
# Gives a preview or staging Convex deployment the account people test it with (convex/seeds/testAccount.ts).
#
#   seed-test-account.sh [--preview-name <name>]
#
# The values go to the CLI on stdin and nothing here prints them.
#
# Environment:
#   CONVEX_DEPLOY_KEY      key of the deployment to seed
#   SEED_ACCOUNT_EMAIL     the account's address; with the password, unset skips seeding
#   SEED_ACCOUNT_PASSWORD  its password, 8 characters or more
set -euo pipefail

if [[ -z "${SEED_ACCOUNT_EMAIL:-}" && -z "${SEED_ACCOUNT_PASSWORD:-}" ]]; then
  echo "::notice::SEED_ACCOUNT_EMAIL and SEED_ACCOUNT_PASSWORD are unset, so no test account is seeded"
  exit 0
fi

for name in SEED_ACCOUNT_EMAIL SEED_ACCOUNT_PASSWORD; do
  printf '%s' "${!name:-}" | bunx convex env set "$@" "$name"
done
bunx convex run "$@" seeds/testAccount:default
