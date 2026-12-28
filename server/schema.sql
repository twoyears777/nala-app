-- Nala-App: eigene Tabellen im geteilten Supabase-Projekt. Nur die Edge-Funktion "nala" (Dienstschluessel) hat Zugriff.
-- Nichts hiervon beruehrt die Tabellen, Konten oder Schutzregeln der anderen App im Projekt.

create sequence public.nala_fassung;

create table public.nala_zugang (
  einzig boolean primary key default true check (einzig),
  kennwort text,                       -- bcrypt
  code_hash text, code_bis timestamptz -- Einmalcode zum Einrichten oder Zuruecksetzen
);
insert into public.nala_zugang default values;

create table public.nala_sitzungen (
  token_hash text primary key,
  erstellt timestamptz not null default now(),
  zuletzt timestamptz not null default now()
);

create table public.nala_versuche (zeit timestamptz not null default now(), art text not null default 'anmelden', quelle text); -- quelle = Hash der Absenderadresse

create table public.nala_eintraege (
  sammlung text not null check (sammlung in ('profil','termine','impfungen','medikamente','pflege','gewicht','befunde','tagebuch','ausgaben','kontakte','dokumente','tage','bewertungen')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  wert jsonb check (wert is null or (jsonb_typeof(wert) = 'object' and pg_column_size(wert) < 200000)), -- null = geloescht
  fassung bigint not null,
  geaendert timestamptz not null default now(),
  kennungen text[], -- die letzten hier angewandten Aenderungen, damit keine ein zweites Mal zaehlt
  primary key (sammlung, id)
);
create index nala_eintraege_fassung on public.nala_eintraege (fassung);

create table public.nala_dateien (
  id text primary key, typ text not null, groesse bigint not null, erstellt timestamptz not null default now()
);

comment on table public.nala_eintraege is 'Nala-App: alle Eintraege. Zugriff nur ueber die Edge-Funktion nala.';

alter table public.nala_zugang enable row level security;
alter table public.nala_sitzungen enable row level security;
alter table public.nala_versuche enable row level security;
alter table public.nala_eintraege enable row level security;
alter table public.nala_dateien enable row level security;
revoke all on public.nala_zugang, public.nala_sitzungen, public.nala_versuche, public.nala_eintraege, public.nala_dateien from public, anon, authenticated;
revoke all on sequence public.nala_fassung from public, anon, authenticated;

create function public.nala_hash(p text) returns text language sql immutable set search_path to '' as
$$ select encode(extensions.digest(p, 'sha256'), 'hex') $$;

-- Fehlversuche in 15 Minuten: hoechstens 10 je Absender und 60 insgesamt, je Art getrennt. So sperrt ein Fremder nicht nebenbei
-- alle anderen aus, und ein neuer Einrichtungscode hilft immer. Bestehende Sitzungen sind nie betroffen.
create function public.nala_gebremst(p_art text, p_quelle text) returns boolean language plpgsql set search_path to '' as $$
begin
  delete from public.nala_versuche where zeit < now() - interval '15 minutes';
  return (select count(*) >= 60 or count(*) filter (where quelle is not distinct from p_quelle) >= 10 from public.nala_versuche where art = p_art);
end $$;

create function public.nala_anmelden(p_kennwort text, p_token text, p_quelle text default null) returns text language plpgsql set search_path to '' as $$
declare k text;
begin
  perform pg_advisory_xact_lock(7234601);
  if public.nala_gebremst('anmelden', p_quelle) then return 'zu_oft'; end if;
  select kennwort into k from public.nala_zugang;
  if k is null then return 'nicht_eingerichtet'; end if;
  if extensions.crypt(p_kennwort, k) <> k then
    insert into public.nala_versuche (art, quelle) values ('anmelden', p_quelle); return 'falsch';
  end if;
  delete from public.nala_sitzungen where zuletzt < now() - interval '400 days';
  insert into public.nala_sitzungen (token_hash) values (public.nala_hash(p_token));
  return 'ok';
end $$;

create function public.nala_einrichten(p_code text, p_kennwort text, p_token text, p_quelle text default null) returns text language plpgsql set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(7234601);
  if public.nala_gebremst('einrichten', p_quelle) then return 'zu_oft'; end if;
  if octet_length(p_kennwort) not between 10 and 72 then return 'kennwort_laenge'; end if;
  if not exists (select 1 from public.nala_zugang where code_hash = public.nala_hash(p_code) and code_bis > now()) then
    insert into public.nala_versuche (art, quelle) values ('einrichten', p_quelle); return 'falsch';
  end if;
  update public.nala_zugang set kennwort = extensions.crypt(p_kennwort, extensions.gen_salt('bf', 10)), code_hash = null, code_bis = null where einzig;
  delete from public.nala_sitzungen where true;
  insert into public.nala_sitzungen (token_hash) values (public.nala_hash(p_token));
  return 'ok';
end $$;

create function public.nala_sitzung(p_token text) returns boolean language plpgsql set search_path to '' as $$
begin
  update public.nala_sitzungen set zuletzt = now() where token_hash = public.nala_hash(p_token) and zuletzt < now() - interval '1 day' and zuletzt > now() - interval '400 days';
  return exists (select 1 from public.nala_sitzungen where token_hash = public.nala_hash(p_token) and zuletzt > now() - interval '400 days');
end $$;

create function public.nala_abmelden(p_token text) returns void language sql set search_path to '' as
$$ delete from public.nala_sitzungen where token_hash = public.nala_hash(p_token) $$;

-- Neues Kennwort: alle anderen Geraete werden abgemeldet.
create function public.nala_kennwort(p_token text, p_alt text, p_neu text) returns text language plpgsql set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(7234601);
  if public.nala_gebremst('kennwort', null) then return 'zu_oft'; end if;
  if octet_length(p_neu) not between 10 and 72 then return 'kennwort_laenge'; end if;
  if not exists (select 1 from public.nala_zugang where kennwort = extensions.crypt(p_alt, kennwort)) then
    insert into public.nala_versuche (art) values ('kennwort'); return 'falsch';
  end if;
  update public.nala_zugang set kennwort = extensions.crypt(p_neu, extensions.gen_salt('bf', 10)), code_hash = null, code_bis = null where einzig;
  delete from public.nala_sitzungen where token_hash <> public.nala_hash(p_token);
  return 'ok';
end $$;

create function public.nala_lesen(p_seit bigint) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'stand', greatest(p_seit, coalesce(max(fassung), 0)),
    'eintraege', coalesce(jsonb_agg(jsonb_build_object('sammlung', sammlung, 'id', id, 'wert', wert, 'fassung', fassung, 'kennungen', kennungen) order by fassung), '[]'::jsonb))
  from public.nala_eintraege where fassung > p_seit
$$;

-- Alles oder nichts. Freiwillige Angaben je Aenderung (aeltere App-Fassungen schicken sie nicht):
--   war      Fassung, auf der die Aenderung beruht (0 = gab es nicht). Passt sie nicht mehr, hat ein anderes Geraet dazwischen gespeichert.
--   kennung  eigene Nummer der Aenderung. Schon angewandt heisst: nur die Antwort kam nicht an.
-- In beiden Faellen nala_konflikt: die App liest neu, fuehrt zusammen und schickt noch einmal.
-- Die Sperre sorgt dafuer, dass Fassungen in der Reihenfolge sichtbar werden, in der sie vergeben sind.
-- mischen = true ergaenzt nur einzelne Felder in "gaben" (Abhaken von Medikamenten auf zwei Geraeten).
create function public.nala_schreiben(p jsonb) returns jsonb language plpgsql set search_path to '' as $$
declare a jsonb; f bigint; erg jsonb := '[]'::jsonb; da public.nala_eintraege;
begin
  perform pg_advisory_xact_lock(7234602);
  for a in select * from jsonb_array_elements(p) loop
    select * into da from public.nala_eintraege where sammlung = a->>'sammlung' and id = a->>'id';
    if a->>'kennung' = any(da.kennungen) or (a ? 'war' and case when da.wert is null then 0 else da.fassung end <> (a->>'war')::bigint) then raise exception 'nala_konflikt'; end if;
    f := nextval('public.nala_fassung');
    insert into public.nala_eintraege as e (sammlung, id, wert, fassung, kennungen)
    values (a->>'sammlung', a->>'id', nullif(a->'wert', 'null'::jsonb), f, array_remove(array[a->>'kennung'], null))
    on conflict (sammlung, id) do update set
      wert = case when (a->>'mischen')::boolean and e.wert is not null
        then e.wert || jsonb_build_object('gaben', coalesce(e.wert->'gaben', '{}'::jsonb) || coalesce(a->'wert'->'gaben', '{}'::jsonb))
        else excluded.wert end,
      fassung = f, geaendert = now(),
      kennungen = (coalesce(e.kennungen, '{}') || excluded.kennungen)[greatest(1, coalesce(cardinality(e.kennungen), 0) - 58):];
    erg := erg || jsonb_build_object('sammlung', a->>'sammlung', 'id', a->>'id', 'fassung', f);
  end loop;
  if (select count(*) > 25000 or sum(pg_column_size(wert)) > 50000000 from public.nala_eintraege) then raise exception 'nala_voll'; end if;
  return erg;
end $$;

-- Platz fuer eine Datei belegen. Zaehlt die echte Groesse, sobald die Datei da ist. Falsch = voll.
create function public.nala_datei_buchen(p_id text, p_typ text, p_groesse bigint) returns boolean language plpgsql set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(7234603);
  -- Abgebrochen und nie angekommen: Der Link zum Hochladen gilt nur 2 Stunden, danach den Platz wieder freigeben
  delete from public.nala_dateien d where d.erstellt < now() - interval '1 day' and not exists (select 1 from storage.objects o where o.bucket_id = 'nala' and o.name = d.id);
  if (select count(*) >= 990 or coalesce(sum(coalesce((o.metadata->>'size')::bigint, d.groesse)), 0) + p_groesse > 500 * 1024 * 1024
      from public.nala_dateien d left join storage.objects o on o.bucket_id = 'nala' and o.name = d.id) then return false; end if;
  insert into public.nala_dateien (id, typ, groesse) values (p_id, p_typ, p_groesse);
  return true;
end $$;

-- Nala-Check (KI): je Anfrage eine Zeile. Kostenbremse: hoechstens 5 am Tag und 40 in 30 Tagen. Falsch = genug fuer jetzt.
create table public.nala_ki (id text primary key, zeit timestamptz not null default now(), modell text, eingabe int, ausgabe int);
alter table public.nala_ki enable row level security;
revoke all on public.nala_ki from public, anon, authenticated;
create function public.nala_ki_buchen(p_id text) returns boolean language plpgsql set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(7234604);
  if (select count(*) >= 40 or count(*) filter (where zeit > now() - interval '1 day') >= 5 from public.nala_ki where zeit > now() - interval '30 days') then return false; end if;
  insert into public.nala_ki (id) values (p_id);
  return true;
end $$;

do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'nala\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nala', 'nala', false, 20971520, array['image/jpeg','image/png','image/webp','image/gif','application/pdf']);
