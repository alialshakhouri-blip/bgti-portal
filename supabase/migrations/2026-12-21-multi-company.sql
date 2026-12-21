-- ============================================================
-- دعم أكثر من شركة (ساينوبك، هونداي، اليكو، دايا، ...)
-- شغّل هذا مرة واحدة في Supabase Dashboard -> SQL Editor.
-- آمن لإعادة التشغيل.
-- ============================================================

-- ملفات بعض الشركات تصل بدون صورة هوية، فملف الهوية صار اختيارياً.
alter table public.trainees alter column national_id_file_path drop not null;
alter table public.trainees alter column national_id_file_name drop not null;

-- بيانات إضافية للمتدرب والشهادة
alter table public.trainees add column if not exists email text;
alter table public.trainees add column if not exists source text not null default 'portal';
alter table public.certificates add column if not exists start_date text;

create index if not exists idx_trainees_company_name on public.trainees(company_name);

-- الشركات التي تظهر في نموذج التسجيل (تُضاف وتُخفى من لوحة الإدارة)
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  active boolean not null default true,
  sort_order int not null default 100,
  created_at timestamptz not null default now()
);
alter table public.companies enable row level security;

insert into public.companies (name, sort_order) values
  ('شركة ساينوبك العاشرة', 1),
  ('هونداي', 2),
  ('اليكو', 3),
  ('دايا', 4),
  ('العربية (AIC)', 5),
  ('أمانة', 6),
  ('سامسونج', 7),
  ('شركة ساينوبك الرابعة', 8),
  ('شينبو', 9),
  ('ألفا الخليج', 10),
  ('يونايتد كارافان', 11),
  ('دونغ يونغ', 12),
  ('ويسون', 13),
  ('سيبكو', 14),
  ('سايبم', 15)
on conflict (name) do nothing;

-- أرقام جوال محدَّثة من لوحة الإدارة (تتقدم على أرقام قوائم الشركات)
create table if not exists public.contact_overrides (
  national_id text primary key,
  phone text not null,
  updated_at timestamptz not null default now()
);
alter table public.contact_overrides enable row level security;
