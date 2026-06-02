#!/bin/sh
# Runtime configuration injection for Dockhand-managed env vars.
# Vite inlines env at BUILD time; we need RUNTIME configuration.
# This generates a JS config file that the app loads at runtime.

set -e

CONFIG_FILE="/usr/share/nginx/html/env-config.js"

# Generate runtime config from env vars (passed by Dockhand)
cat > "$CONFIG_FILE" <<EOF
// Auto-generated at container startup. Do not edit.
window.__ENV__ = {
  VITE_SUPABASE_URL: "${VITE_SUPABASE_URL:-}",
  VITE_SUPABASE_ANON_KEY: "${VITE_SUPABASE_ANON_KEY:-}"
};
EOF

echo "Runtime config generated: $CONFIG_FILE"

# Start nginx
exec nginx -g "daemon off;"
