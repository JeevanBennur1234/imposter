-- Run as project owner. Only booleans are returned.
select
  (select count(*) >= 3000 and count(distinct category) >= 12
    from imposter.word_pairs) as bank_ok,
  (select count(*)=9 and bool_and(relrowsecurity) from pg_class
    where relnamespace='imposter'::regnamespace and relkind='r') as private_rls,
  not has_schema_privilege('authenticated','imposter','USAGE')
    and not has_schema_privilege('anon','imposter','USAGE') as private_schema,
  has_function_privilege('authenticated','public.imposter_game(jsonb)','EXECUTE')
    and not has_function_privilege('anon','public.imposter_game(jsonb)','EXECUTE') as rpc_access,
  not has_table_privilege('authenticated','imposter.recent_words','SELECT')
    and not has_table_privilege('authenticated','imposter.word_history_owners','SELECT')
    and not has_function_privilege('authenticated','imposter.pick_fresh_pair(uuid,text,text)','EXECUTE') as private_word_history,
  exists(select from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='public' and tablename='imposter_events')
    and not exists(select from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='imposter') as publication_ok,
  (select relrowsecurity from pg_class where oid='public.imposter_events'::regclass)
    and exists(select from pg_policies where schemaname='public' and tablename='imposter_events'
      and policyname='room_members_only') as events_rls,
  exists(select from cron.job where jobname='imposter-cleanup' and active) as cleanup_scheduled;
