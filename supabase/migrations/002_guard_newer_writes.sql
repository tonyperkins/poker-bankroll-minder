create or replace function public.pbm_keep_newer_record()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at <= old.updated_at then
    return old;
  end if;
  return new;
end;
$$;

do $$
declare
  entity text;
begin
  foreach entity in array array['venue_group', 'venue', 'game_config', 'financial_transaction', 'session']
  loop
    execute format(
      'create or replace trigger pbm_keep_newer_record
       before update on public.%I
       for each row when (pg_trigger_depth() = 0)
       execute function public.pbm_keep_newer_record()', entity
    );
  end loop;
end;
$$;
