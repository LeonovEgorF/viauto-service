-- P1.2: отпуска, больничные и отгулы сотрудников.
-- staff_id = bigint, потому что employees.id имеет тип bigint.
create table if not exists public.staff_absences (
  id uuid primary key default gen_random_uuid(),
  staff_id bigint not null references public.employees(id) on delete cascade,
  type text not null check (type in ('vacation', 'sick_leave', 'day_off')),
  start_date date not null,
  end_date date,
  note text,
  status text not null default 'approved' check (status in ('approved', 'pending', 'rejected')),
  source text not null default 'admin' check (source in ('admin', 'master_pwa')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_absences_end_required check (type = 'sick_leave' or end_date is not null),
  constraint staff_absences_end_after_start check (end_date is null or end_date >= start_date),
  constraint staff_absences_note_len check (note is null or char_length(note) <= 500)
);

create index if not exists staff_absences_staff_dates_idx
  on public.staff_absences (staff_id, start_date, end_date);
create index if not exists staff_absences_dates_idx
  on public.staff_absences (start_date, end_date);

alter table public.staff_absences enable row level security;
revoke all on table public.staff_absences from anon, authenticated;
grant select, insert, update, delete on table public.staff_absences to service_role;
