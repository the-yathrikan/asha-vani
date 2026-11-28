-- ASHA Vaani production hardening migration.
-- Apply after 0001_init.sql in the Supabase SQL Editor or via `supabase db push`.

-- Ensure match_beneficiaries resolves pg_trgm (similarity) and fuzzystrmatch (dmetaphone)
-- whether extensions are installed in `public` or `extensions` schema on Supabase.
create or replace function public.match_beneficiaries(p_asha uuid, p_q_latin text, p_limit int default 3)
returns table (id uuid, name text, household_no text, sex text, dob date, score real)
language sql stable set search_path = public, extensions as $$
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

-- Restrict the private audio bucket to expected audio MIME types and 5 MB max file size.
update storage.buckets
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav']
where id = 'audio';
