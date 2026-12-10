#!/usr/bin/env bash
# Points the staging maintenance API at one preview, so that preview's billing works end to end.
#
#   preview-staging-billing.sh <ui-url> <convex-site-url>
#
# The staging API holds a single return origin (BILLING_PORTAL_URL), a single ops API URL (OPS_API_URL) and a single
# dashboard origin for the engines it creates (ENGINE_UI_URL), the places checkout sends the buyer back to, where Stripe
# webhook events become billing state, and the only origin a new engine's browser clients are admitted from. A preview's
# Convex site URL changes on every push, so the last preview pushed owns them: this runs after every push. Railway redeploys the
# service when its variables change, so it then waits for the service to answer.
#
# Environment:
#   STAGING_RAILWAY_TOKEN           project token of the woofx3 project's staging environment
#   STAGING_RAILWAY_PROJECT_ID      the woofx3 Railway project
#   STAGING_RAILWAY_ENVIRONMENT_ID  its staging environment
#   STAGING_RAILWAY_SERVICE_ID      the woofx3-maintenance-api-staging service
#   STAGING_MAINTENANCE_API_URL     the staging API's public URL, polled until it is healthy again
set -euo pipefail

ui_url="${1:?usage: preview-staging-billing.sh <ui-url> <convex-site-url>}"
convex_site_url="${2:?usage: preview-staging-billing.sh <ui-url> <convex-site-url>}"
token="${STAGING_RAILWAY_TOKEN:?STAGING_RAILWAY_TOKEN is required}"
staging_url="${STAGING_MAINTENANCE_API_URL:?STAGING_MAINTENANCE_API_URL is required}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-300}"
RAILWAY_GRAPHQL_URL="https://backboard.railway.com/graphql/v2"

echo "::add-mask::$token"

# The portal URL keeps its trailing slash: staging has always held it that way, and the API accepts either.
request="$(jq -n \
  --arg project "${STAGING_RAILWAY_PROJECT_ID:?STAGING_RAILWAY_PROJECT_ID is required}" \
  --arg environment "${STAGING_RAILWAY_ENVIRONMENT_ID:?STAGING_RAILWAY_ENVIRONMENT_ID is required}" \
  --arg service "${STAGING_RAILWAY_SERVICE_ID:?STAGING_RAILWAY_SERVICE_ID is required}" \
  --arg portal "${ui_url%/}/account/" \
  --arg ops "${convex_site_url%/}" \
  --arg engineUi "${ui_url%/}" \
  '{
    query: "mutation($input: VariableCollectionUpsertInput!) { variableCollectionUpsert(input: $input) }",
    variables: { input: {
      projectId: $project, environmentId: $environment, serviceId: $service,
      variables: { BILLING_PORTAL_URL: $portal, OPS_API_URL: $ops, ENGINE_UI_URL: $engineUi, STRIPE_TAX_ENABLED: "false" }
    } }
  }')"

response="$(curl --silent --show-error --max-time 60 --request POST "$RAILWAY_GRAPHQL_URL" \
  --header "Project-Access-Token: ${token}" --header "Content-Type: application/json" --data "$request")"
if [[ "$(jq -r '.data.variableCollectionUpsert // false' <<<"$response")" != "true" ]]; then
  echo "::error::Railway refused the staging variables: $(jq -c '.errors // .' <<<"$response")"
  exit 1
fi
echo "Staging billing points at ${ui_url} (ops ${convex_site_url})"

# Railway starts the new deployment after the variables are accepted; give it a moment so the old one is not mistaken
# for the new one.
sleep 20
deadline=$((SECONDS + HEALTH_TIMEOUT_SECONDS))
until curl --silent --fail --max-time 10 --output /dev/null "${staging_url%/}/healthz"; do
  if ((SECONDS >= deadline)); then
    echo "::error::the staging maintenance API did not become healthy within ${HEALTH_TIMEOUT_SECONDS}s"
    exit 1
  fi
  sleep 5
done
echo "Staging maintenance API is healthy"
