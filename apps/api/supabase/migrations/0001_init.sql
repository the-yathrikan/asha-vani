-- ASHA Vaani schema. Supabase project in ap-south-1 (Mumbai).
-- The API uses the service-role key server-side; RLS protects every table for any other client.

create extension if not exists pg_trgm;
create extension if not exists fuzzystrmatch; -- dmetaphone(), dmetaphone_alt()

-- ---------- users ----------
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  phone text not null unique,
  name text not null default '',
  role text not null default 'asha' check (role in ('asha', 'anm')),
  lang text not null default 'mr' check (lang in ('mr', 'hi', 'ml')),
  anm_id uuid references public.users (id),
  created_at timestamptz not null default now()
);

-- Creates the profile row when an ASHA signs up with phone OTP; language comes from signUp metadata.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, phone, name, lang)
  values (
    new.id,
    coalesce(new.phone, ''),
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'lang', ''), 'mr')
  )
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- beneficiaries ----------
create table public.beneficiaries (
  id uuid primary key default gen_random_uuid(),
  asha_id uuid not null references public.users (id),
  name text not null,
  name_latin text not null,           -- transliterated + folded by the API (packages/shared nameKey)
  household_no text not null,
  sex text not null check (sex in ('male', 'female')),
  dob date not null,
  created_at timestamptz not null default now()
);
create index beneficiaries_asha_idx on public.beneficiaries (asha_id);
create index beneficiaries_name_trgm on public.beneficiaries using gin (name_latin gin_trgm_ops);

-- 3 closest household matches by sound: pg_trgm similarity + Double Metaphone on any word.
create function public.match_beneficiaries(p_asha uuid, p_q_latin text, p_limit int default 3)
returns table (id uuid, name text, household_no text, sex text, dob date, score real)
language sql stable as $$
  with q as (select unnest(string_to_array(p_q_latin, ' ')) as w),
  scored as (
    select b.*,
      (0.6 * similarity(b.name_latin, p_q_latin)
       + 0.4 * (exists (
           select 1 from q, unnest(string_to_array(b.name_latin, ' ')) as bw
           where dmetaphone(q.w) = dmetaphone(bw) or dmetaphone_alt(q.w) = dmetaphone_alt(bw)
         ))::int)::real as score
    from public.beneficiaries b
    where b.asha_id = p_asha
  )
  select id, name, household_no, sex, dob, score from scored
  where score > 0 order by score desc, name limit p_limit;
$$;

-- ---------- forms ----------
-- fields jsonb holds, per field: { value, sourceText, confidence, edits[] }.
create table public.cbac_forms (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,     -- = Idempotency-Key; offline retries can never duplicate
  asha_id uuid not null references public.users (id),
  beneficiary_id uuid not null references public.beneficiaries (id),
  lang text not null,
  fields jsonb not null,
  transcript text not null default '',
  audio_path text,
  score int not null,
  score_breakdown jsonb not null,
  refer boolean not null,
  client_score int not null,
  captured_at timestamptz not null,
  form_date date not null,
  offline boolean not null default false,
  created_at timestamptz not null default now()
);
create index cbac_forms_asha_idx on public.cbac_forms (asha_id, beneficiary_id, form_date desc);

create table public.newborn_visits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  asha_id uuid not null references public.users (id),
  beneficiary_id uuid not null references public.beneficiaries (id),
  visit_day int not null check (visit_day in (1, 3, 7, 14, 21, 28, 42)),
  lang text not null,
  transcript text not null default '',
  note text not null default '',
  audio_path text,
  danger_signs jsonb not null default '[]',   -- [{ sign, sourceText, certainty, confirmed }]
  mentioned_checks text[] not null default '{}',
  unmentioned_checks text[] not null default '{}',
  captured_at timestamptz not null,
  offline boolean not null default false,
  created_at timestamptz not null default now()
);
create index newborn_visits_asha_idx on public.newborn_visits (asha_id, beneficiary_id);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  asha_id uuid not null references public.users (id),
  beneficiary_id uuid not null references public.beneficiaries (id),
  to_phone text not null,
  danger_signs text[] not null,
  audio_path text,
  sms_text text not null,
  status text not null check (status in ('queued', 'sent', 'delivered', 'failed')),
  attempts int not null default 0,
  provider_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index alerts_provider_idx on public.alerts (provider_id);

create table public.audio_files (
  path text primary key,               -- <user_id>/<kind>/<uuid>.<ext> in the private "audio" bucket
  user_id uuid not null references public.users (id),
  kind text not null check (kind in ('cbac', 'newborn')),
  content_type text not null,
  bytes int not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index audio_files_created_idx on public.audio_files (created_at) where deleted_at is null;

create table public.idempotency_keys (
  user_id uuid not null references public.users (id),
  key uuid not null,
  route text not null,
  request_hash text not null,
  status_code int,                      -- null while the first request is in flight
  response_body jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- ---------- RLS: on for every table. ----------
-- The API (service role) bypasses RLS. These policies only matter for direct client access,
-- which is limited to reading one's own rows.
alter table public.users enable row level security;
alter table public.beneficiaries enable row level security;
alter table public.cbac_forms enable row level security;
alter table public.newborn_visits enable row level security;
alter table public.alerts enable row level security;
alter table public.audio_files enable row level security;
alter table public.idempotency_keys enable row level security;

create policy users_self on public.users for select using (id = auth.uid());
create policy beneficiaries_own on public.beneficiaries for select using (asha_id = auth.uid());
create policy cbac_own on public.cbac_forms for select using (asha_id = auth.uid());
create policy visits_own on public.newborn_visits for select using (asha_id = auth.uid());
create policy alerts_own on public.alerts for select using (asha_id = auth.uid());
create policy audio_own on public.audio_files for select using (user_id = auth.uid());
-- idempotency_keys: no policy = no access except service role.

-- ---------- Storage ----------
insert into storage.buckets (id, name, public) values ('audio', 'audio', false) on conflict (id) do nothing;
create policy audio_read_own on storage.objects for select
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
