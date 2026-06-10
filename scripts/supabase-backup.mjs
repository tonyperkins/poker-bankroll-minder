#!/usr/bin/env node
// scripts/supabase-backup.mjs
// Fetches all PBM tables from Supabase and writes a timestamped JSON backup.
// Backup files are written to BACKUP_DIR (default: /tmp/pbm-backups) and
// pushed to the private homelab repo by the GitHub Actions workflow.
//
// Required env vars:
//   SUPABASE_URL             — e.g. https://xxxx.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY — service_role key (NOT anon key)

import { writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'

const SUPABASE_URL = process.env.SUPABASE_URL
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY
const BACKUP_DIR   = process.env.BACKUP_DIR || '/tmp/pbm-backups'

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.')
  process.exit(1)
}

// Tables to back up (Supabase REST endpoint names = SQL table names)
const TABLES = [
  'session',
  'venue',
  'game_config',
  'venue_group',
  'financial_transaction',
]

async function fetchTable(table) {
  // Supabase REST API returns up to 1000 rows by default; use range to page.
  // For a single-user hobby app this is more than enough.
  const url = `${SUPABASE_URL}/rest/v1/${table}?select=*&limit=10000`
  const res = await fetch(url, {
    headers: {
      apikey:        SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      Accept:        'application/json',
      // Return full representation so no data is silently omitted
      Prefer:        'return=representation',
    },
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Failed to fetch "${table}" (HTTP ${res.status}): ${body}`)
  }
  return res.json()
}

async function main() {
  const exportedAt = new Date().toISOString()
  const dateSlug   = exportedAt.slice(0, 10) // YYYY-MM-DD

  console.log(`\n📦  PBM Supabase backup — ${exportedAt}`)
  console.log(`    Source: ${SUPABASE_URL}\n`)

  const data = { exportedAt, version: 1, tables: {} }

  for (const table of TABLES) {
    const rows = await fetchTable(table)
    data.tables[table] = rows
    console.log(`  ✓  ${table.padEnd(24)} ${rows.length} rows`)
  }

  mkdirSync(BACKUP_DIR, { recursive: true })

  const filename = join(BACKUP_DIR, `pbm-backup-${dateSlug}.json`)
  writeFileSync(filename, JSON.stringify(data, null, 2), 'utf8')
  console.log(`\n✅  Saved → ${filename}`)

  // ── Emit filename for GitHub Actions downstream steps ──────────────────
  if (process.env.GITHUB_OUTPUT) {
    const { appendFileSync } = await import('fs')
    appendFileSync(process.env.GITHUB_OUTPUT, `backup_file=${filename}\n`)
    appendFileSync(process.env.GITHUB_OUTPUT, `backup_filename=pbm-backup-${dateSlug}.json\n`)
  }
}

main().catch(err => {
  console.error('\n❌  Backup failed:', err.message)
  process.exit(1)
})
