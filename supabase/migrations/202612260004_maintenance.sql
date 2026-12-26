-- Supabase includes pg_cron. PGlite has no background workers.
do $$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('imposter-cleanup', '*/5 * * * *', 'select imposter.cleanup()');
  elsif exists(select from pg_publication where pubname='supabase_realtime') then
    raise exception 'Enable pg_cron before applying Imposter maintenance.';
  end if;
end;
$$;
