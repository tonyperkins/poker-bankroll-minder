-- Run this ONLY in development to reset the schema before re-running 001_initial_schema.sql
-- DO NOT run in production

-- New single-table JSONB schema (spec §6)
drop table if exists session cascade;
drop table if exists financial_transaction cascade;
drop table if exists game_config cascade;
drop table if exists venue cascade;
drop table if exists venue_group cascade;

-- Legacy relational schema (pre-JSONB refactor) — drop if a stale deploy exists
drop table if exists financial_transactions cascade;
drop table if exists tournament_entries cascade;
drop table if exists tournament_session_details cascade;
drop table if exists buy_ins cascade;
drop table if exists cash_session_details cascade;
drop table if exists session_expenses cascade;
drop table if exists sessions cascade;
drop table if exists game_configs cascade;
drop table if exists venues cascade;
drop table if exists venue_groups cascade;

drop type if exists tournament_entry_type cascade;
drop type if exists financial_transaction_type cascade;
drop type if exists expense_type cascade;
drop type if exists betting_structure cascade;
drop type if exists game_family cascade;
drop type if exists currency_code cascade;

drop function if exists set_updated_at cascade;
