-- Demo seed script for ASHA Vaani.
-- Prerequisites:
-- 1. Apply 0001_init.sql and 0002_production_hardening.sql.
-- 2. Create auth users for the ASHA (+919800000001) and ANM (+919800000002).
--    The handle_new_user() trigger auto-creates rows in public.users.
--
-- All dates are relative to current_date so "due today" always works.

-- Set roles and link ASHA → ANM
UPDATE public.users SET role = 'asha', name = 'Sunanda Kale' WHERE phone = '+919800000001';
UPDATE public.users SET role = 'anm',  name = 'Priya Deshmukh' WHERE phone = '+919800000002';
UPDATE public.users
SET anm_id = (SELECT id FROM public.users WHERE phone = '+919800000002')
WHERE phone = '+919800000001';

-- Seed beneficiaries with date-relative DOBs:
--   • Ramesh Patil: adult born ~40 years ago → CBAC due today (age ≥ 30, no prior CBAC)
--   • Baby of Lata Shinde: born 6 days ago → day-7 newborn visit due today
INSERT INTO public.beneficiaries (asha_id, name, name_latin, household_no, sex, dob)
SELECT u.id, v.name, v.name_latin, v.household_no, v.sex, v.dob
FROM public.users u
CROSS JOIN (VALUES
  ('Ramesh Patil',         'ramesh patil',          'H-12', 'male',   current_date - interval '40 years'),
  ('Baby of Lata Shinde',  'baby of lata shinde',   'H-22', 'female', current_date - interval '6 days')
) AS v(name, name_latin, household_no, sex, dob)
WHERE u.phone = '+919800000001'
ON CONFLICT DO NOTHING;
