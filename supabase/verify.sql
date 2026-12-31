-- Run as project owner. Only booleans are returned.
select
  (select count(*) >= 3000 and count(distinct category) >= 12
    from imposter.word_pairs) as bank_ok,
  (select count(*)=11 and bool_and(relrowsecurity) from pg_class
    where relnamespace='imposter'::regnamespace and relkind='r') as private_rls,
  not has_schema_privilege('authenticated','imposter','USAGE')
    and not has_schema_privilege('anon','imposter','USAGE') as private_schema,
  has_function_privilege('authenticated','public.imposter_game(jsonb)','EXECUTE')
    and not has_function_privilege('anon','public.imposter_game(jsonb)','EXECUTE') as rpc_access,
  not has_table_privilege('authenticated','imposter.recent_words','SELECT')
    and not has_table_privilege('authenticated','imposter.word_history_owners','SELECT')
    and not has_function_privilege('authenticated','imposter.pick_fresh_pair(uuid,text,text)','EXECUTE') as private_word_history,
  not has_table_privilege('authenticated','imposter.join_requests','SELECT,INSERT,UPDATE,DELETE') as private_join_requests,
  exists(select from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='public' and tablename='imposter_events')
    and not exists(select from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='imposter') as publication_ok,
  (select relrowsecurity from pg_class where oid='public.imposter_events'::regclass)
    and exists(select from pg_policies where schemaname='public' and tablename='imposter_events'
      and policyname='room_members_only') as events_rls,
  has_function_privilege('authenticated','public.imposter_chat(jsonb)','EXECUTE')
    and not has_function_privilege('anon','public.imposter_chat(jsonb)','EXECUTE')
    and not has_table_privilege('authenticated','imposter.chat_messages','SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('anon','imposter.chat_messages','SELECT,INSERT,UPDATE,DELETE') as chat_access,
  (select relrowsecurity from pg_class where oid='public.imposter_chat_events'::regclass)
    and has_table_privilege('authenticated','public.imposter_chat_events','SELECT')
    and not has_table_privilege('authenticated','public.imposter_chat_events','INSERT,UPDATE,DELETE')
    and not has_table_privilege('anon','public.imposter_chat_events','SELECT')
    and exists(select from pg_policies where schemaname='public' and tablename='imposter_chat_events'
      and policyname='chat_members_only')
    and exists(select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='imposter_chat_events') as chat_events_ok,
  exists(select from storage.buckets where id='imposter-voice' and not public
    and file_size_limit=2097152 and allowed_mime_types=array['audio/webm','audio/mp4','audio/ogg'])
    and (select count(*)=2 from pg_policies where schemaname='storage' and tablename='objects'
      and policyname in ('imposter_voice_upload','imposter_voice_play')) as voice_storage,
  has_function_privilege('service_role','public.imposter_orphan_audio()','EXECUTE')
    and not has_function_privilege('anon','public.imposter_orphan_audio()','EXECUTE')
    and not has_function_privilege('authenticated','public.imposter_orphan_audio()','EXECUTE')
    and exists(select from cron.job where jobname='imposter-voice-cleanup' and active)
    and exists(select from vault.decrypted_secrets where name='imposter_project_url'
      and decrypted_secret ~ '^https://[a-z0-9]+[.]supabase[.]co$')
    and exists(select from vault.decrypted_secrets where name='imposter_cleanup_token'
      and length(decrypted_secret)>=32) as voice_cleanup_configured,
  exists(select from cron.job where jobname='imposter-cleanup' and active) as cleanup_scheduled;
