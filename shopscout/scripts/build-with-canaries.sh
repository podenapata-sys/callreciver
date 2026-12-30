#!/usr/bin/env bash
# Builds with fake secret values, then checks none of them reached the browser bundle.
set -euo pipefail
export GOOGLE_PLACES_KEY="CANARY_google_places_9f3a7c1e"
export SUPABASE_SERVICE_ROLE_KEY="CANARY_service_role_4b8d2e6f"
export ANTHROPIC_API_KEY="CANARY_anthropic_7e1c5a9b"
export NEXT_PUBLIC_SUPABASE_URL="https://canary.supabase.co"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="canary_publishable_key"
npx next build
node scripts/check-bundle.mjs
