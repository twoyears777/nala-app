-- Mitteilungen aufs Handy (Web Push). Ergaenzt server/schema.sql, danach ausfuehren. Beruehrt nichts von der anderen App im Projekt.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Je eingeschaltetem Geraet eine Zeile. Endet die Sitzung (Abmelden, neues Kennwort), verschwindet sie mit.
create table public.nala_push (
  id text primary key default encode(extensions.gen_random_bytes(16), 'hex'),
  endpoint text not null unique check (length(endpoint) <= 1000),
  p256dh text not null, auth text not null,
  uhrzeit text not null default '09:00' check (uhrzeit ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  sitzung text not null references public.nala_sitzungen (token_hash) on delete cascade,
  erstellt timestamptz not null default now()
);
create index nala_push_sitzung on public.nala_push (sitzung);
-- Was ein Geraet schon bekommen hat
create table public.nala_push_gesendet (
  abo text not null references public.nala_push (id) on delete cascade, schluessel text not null, zeit timestamptz not null default now(), primary key (abo, schluessel)
);
-- paar = Schluesselpaar des Absenders, takt = Ausweis des Zeitgebers. Beides entsteht hier und verlaesst den Server nicht.
create table public.nala_push_geheim (einzig boolean primary key default true check (einzig), paar jsonb, takt text not null default encode(extensions.gen_random_bytes(32), 'hex'));
insert into public.nala_push_geheim default values;

alter table public.nala_push enable row level security;
alter table public.nala_push_gesendet enable row level security;
alter table public.nala_push_geheim enable row level security;
revoke all on public.nala_push, public.nala_push_gesendet, public.nala_push_geheim from public, anon, authenticated;

create function public.nala_push_paar(p_neu jsonb) returns jsonb language sql set search_path to '' as
$$ update public.nala_push_geheim set paar = coalesce(paar, nullif(p_neu, 'null'::jsonb)) where einzig returning paar $$;

create function public.nala_push_an(p_token text, p_endpoint text, p_p256dh text, p_auth text, p_uhrzeit text) returns text language plpgsql set search_path to '' as $$
declare da boolean;
begin
  perform pg_advisory_xact_lock(7234605);
  da := exists (select 1 from public.nala_push where endpoint = p_endpoint);
  if not da and (select count(*) >= 20 from public.nala_push) then return 'voll'; end if;
  insert into public.nala_push (endpoint, p256dh, auth, uhrzeit, sitzung) values (p_endpoint, p_p256dh, p_auth, p_uhrzeit, public.nala_hash(p_token))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, uhrzeit = excluded.uhrzeit, sitzung = excluded.sitzung;
  return case when da then 'da' else 'neu' end;
end $$;

create function public.nala_push_aus(p_endpoint text) returns void language sql set search_path to '' as
$$ delete from public.nala_push where endpoint = p_endpoint $$;

create function public.nala_push_lage() returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'abos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'uhrzeit', uhrzeit)), '[]'::jsonb) from public.nala_push),
    'eintraege', (select coalesce(jsonb_agg(jsonb_build_object('sammlung', e.sammlung, 'id', e.id, 'wert', e.wert)), '[]'::jsonb) from (
      select sammlung, id, wert from public.nala_eintraege where wert is not null and sammlung in ('profil', 'termine', 'impfungen', 'pflege')
      union all
      -- Aus dem Tagebuch nur der Tag des letzten Trainings, sonst nichts
      (select sammlung, id, jsonb_build_object('art', wert->'art', 'datum', wert->'datum') from public.nala_eintraege
        where sammlung = 'tagebuch' and wert->>'art' = 'training' and wert->>'datum' ~ '^\d{4}-\d\d-\d\d$' and wert->>'datum' <= to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD')
        order by wert->>'datum' desc limit 1)) e))
$$;

-- Vor dem Senden belegen: wahr nur beim ersten Mal, auch wenn zwei Laeufe sich ueberschneiden
create function public.nala_push_buchen(p_abo text, p_schluessel text) returns boolean language plpgsql set search_path to '' as $$
begin
  delete from public.nala_push_gesendet where zeit < now() - interval '3 days';
  insert into public.nala_push_gesendet (abo, schluessel) select id, p_schluessel from public.nala_push where id = p_abo on conflict do nothing;
  return found;
end $$;
create function public.nala_push_frei(p_abo text, p_schluessel text) returns void language sql set search_path to '' as
$$ delete from public.nala_push_gesendet where abo = p_abo and schluessel = p_schluessel $$;

create function public.nala_takt_ok(p text) returns boolean language sql stable set search_path to '' as
$$ select public.nala_hash(p) = public.nala_hash(takt) from public.nala_push_geheim $$;

-- Alle 5 Minuten: nur wenn ein Geraet eingeschaltet ist, die Edge-Funktion wecken
create function public.nala_takt() returns void language plpgsql set search_path to '' as $$
begin
  if exists (select 1 from public.nala_push) then
    perform net.http_post(url := 'https://ooyidrnrxhbxlfohvxrm.supabase.co/functions/v1/nala-mitteilungen',
      body := jsonb_build_object('tu', 'takt', 'schluessel', (select takt from public.nala_push_geheim)), timeout_milliseconds := 60000);
  end if;
  delete from cron.job_run_details where jobid in (select jobid from cron.job where jobname = 'nala-takt') and end_time < now() - interval '2 days';
end $$;

do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'nala\_push%' or proname like 'nala\_takt%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

select cron.schedule('nala-takt', '*/5 * * * *', 'select public.nala_takt()');
