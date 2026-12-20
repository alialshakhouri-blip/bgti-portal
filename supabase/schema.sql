-- ============================================================
-- BGTI (معهد الذهب الأسود العالي للتدريب) - Supabase Schema
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Trainees table
create table if not exists public.trainees (
  id uuid primary key default gen_random_uuid(),
  national_id text unique not null,
  company_name text not null default 'Sinopec',
  trainee_name_ar text not null,
  trainee_name_en text,
  phone text,
  national_id_file_path text not null,
  national_id_file_name text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'needs_review')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Certificates table (1 trainee -> many certificates)
create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  trainee_id uuid not null references public.trainees(id) on delete cascade,
  course_name text not null,
  certificate_number text,
  completion_date text,
  file_path text not null,
  file_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trainees_national_id on public.trainees(national_id);
create index if not exists idx_certificates_trainee_id on public.certificates(trainee_id);

-- 3. Auto-update updated_at trigger
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_trainees_updated_at on public.trainees;
create trigger trg_trainees_updated_at
  before update on public.trainees
  for each row execute function public.set_updated_at();

-- 4. Enable Row Level Security (server API uses service_role key)
alter table public.trainees enable row level security;
alter table public.certificates enable row level security;

-- 5. Create private Storage bucket for trainee documents
insert into storage.buckets (id, name, public)
values ('trainee-documents', 'trainee-documents', false)
on conflict (id) do nothing;
