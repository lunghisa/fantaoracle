-- ============================================================
-- Orologio del ❄ automatico — dentro Supabase (12/12/2026)
-- ============================================================
--
-- La foto ❄ deve partire 15 minuti prima del primo calcio d'inizio (regola
-- di Sacha). I giri programmati di GitHub possono partire in ritardo o
-- saltare: l'11/12 la G15 e partita senza foto. Qui l'orologio e pg_cron del
-- database, preciso al minuto: ogni 5 minuti chiama /api/congela-previsioni
-- con pg_net. Il sito decide se e il momento (tra -17 e -12 minuti) e, quando
-- non lo e, risponde subito grazie alla cache dell'orario (congela_prossimo),
-- senza leggere Fantacalcio.it.
--
-- La chiave NON sta in questo file (il repo e pubblico): sta nel Vault di
-- Supabase col nome 'congela_key', inserita a parte con
--   select vault.create_secret('<chiave>', 'congela_key', 'chiave di /api/congela-previsioni');
-- (e la stessa CONSIGLI_IMPORT_KEY di Vercel).

-- 1) cache dell'orario del primo calcio, scritta dal sito (service role)
create table if not exists public.congela_prossimo (
  id            smallint primary key default 1 check (id = 1),
  giornata      integer,
  primo_calcio  timestamptz,
  aggiornato_il timestamptz
);
alter table public.congela_prossimo enable row level security;
-- nessuna policy: la leggono e scrivono solo il service role e il database

-- 2) estensioni
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 3) il giro ogni 5 minuti
select cron.schedule(
  'congela-previsioni',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://fantaoracle.ch/api/congela-previsioni',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'congela_key')
    ),
    body := '{"veloce":true,"entroMinuti":17,"sostituisciSePrimaDiMinuti":20}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);

-- ---- CONTROLLO ----
-- giro programmato:        select jobid, schedule, active from cron.job where jobname = 'congela-previsioni';
-- ultimi giri del cron:    select status, start_time from cron.job_run_details order by start_time desc limit 5;
-- risposte del sito:       select status_code, left(content, 200), created from net._http_response order by created desc limit 5;
-- spegnerlo:               select cron.unschedule('congela-previsioni');
