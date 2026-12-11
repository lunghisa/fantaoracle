-- ============================================================
-- Audit sicurezza 11/12/2026 (thread "Fai un audit completo del sito")
-- Applicata in produzione l'11/12/2026 dalla sessione Claude, su richiesta
-- di Sacha ("sistema tutto"). Idempotente: si puo rilanciare.
-- ============================================================

-- 1) Colonne protette del profilo: oltre a is_admin e piano, ora anche
--    "disabled" (prima un utente disattivato poteva riattivarsi da solo) e
--    la data d'inizio prova, che dal browser non puo andare nel futuro
--    (decisione di Sacha 11/12: "blocca solo gli account").
--    I regali (plan='year', plan_period='gift:AAAA-MM-GG') li scrive il
--    server con la service role: auth.uid() e null e il trigger non li tocca.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.is_admin    := false;
      new.plan        := 'free';
      new.plan_tier   := 'free';
      new.plan_period := null;
      new.disabled    := false;
      if new.trial_started_at is not null and new.trial_started_at > now() then
        new.trial_started_at := now();
      end if;
    else
      new.is_admin    := old.is_admin;
      new.plan        := old.plan;
      new.plan_tier   := old.plan_tier;
      new.plan_period := old.plan_period;
      new.disabled    := old.disabled;
      if old.trial_started_at is not null then
        new.trial_started_at := old.trial_started_at;
      elsif new.trial_started_at is not null and new.trial_started_at > now() then
        new.trial_started_at := now();
      end if;
    end if;
  end if;
  return new;
end;
$function$;

-- 2) "Disattiva utente" in Admin blocca davvero l'accesso: oltre al flag sul
--    profilo, l'utente viene sospeso in Supabase Auth (niente nuovi login ne
--    rinnovi di sessione). Riattivandolo la sospensione si toglie.
create or replace function public.admin_set_disabled(target_user_id uuid, make_disabled boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_current_user_admin() then raise exception 'Permesso negato'; end if;
  if target_user_id = auth.uid() then raise exception 'Non puoi disabilitare te stesso'; end if;
  update public.profiles set disabled = make_disabled where id = target_user_id;
  update auth.users
     set banned_until = case when make_disabled then now() + interval '100 years' else null end
   where id = target_user_id;
end;
$function$;

-- 3) search_path fisso (avviso Supabase "function_search_path_mutable").
alter function public.admin_list_users()                       set search_path = public;
alter function public.admin_site_stats()                       set search_path = public;
alter function public.admin_set_admin_flag(uuid, boolean)      set search_path = public;
alter function public.admin_user_leagues(uuid)                 set search_path = public;
alter function public.handle_new_user()                        set search_path = public;
alter function public.is_current_user_admin()                  set search_path = public;
alter function public.touch_last_seen()                        set search_path = public;
alter function public.update_updated_at()                      set search_path = public;
alter function public.ensure_single_active_listino()           set search_path = public;
alter function public.ensure_single_active_calendar()          set search_path = public;

-- 4) Le funzioni admin e quelle dei trigger non servono a chi non ha fatto
--    login: si tolgono ad anon (controllavano gia l'admin al loro interno,
--    questa e una difesa in piu). is_admin() e is_current_user_admin()
--    restano: le usano le regole RLS. La service role non cambia.
revoke execute on function public.admin_delete_user(uuid)              from public, anon;
revoke execute on function public.admin_list_plans()                   from public, anon;
revoke execute on function public.admin_list_users()                   from public, anon;
revoke execute on function public.admin_set_admin_flag(uuid, boolean)  from public, anon;
revoke execute on function public.admin_set_disabled(uuid, boolean)    from public, anon;
revoke execute on function public.admin_site_stats()                   from public, anon;
revoke execute on function public.admin_user_leagues(uuid)             from public, anon;
revoke execute on function public.touch_last_seen()                    from public, anon;
-- funzioni di trigger: nessuno deve chiamarle via API (i trigger funzionano lo stesso)
revoke execute on function public.handle_new_user()                    from public, anon, authenticated;
revoke execute on function public.protect_profile_columns()            from public, anon, authenticated;
revoke execute on function public.rls_auto_enable()                    from public, anon, authenticated;
-- il trigger di registrazione resta eseguibile dal servizio Auth di Supabase
grant execute on function public.handle_new_user() to supabase_auth_admin;
