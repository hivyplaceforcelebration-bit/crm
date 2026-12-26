-- Some installations have no staff directory. Omit example staff and payroll.
create table if not exists public.staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  role TEXT DEFAULT 'host',
  outlet TEXT NOT NULL DEFAULT 'Vadodara',
  salary_type TEXT DEFAULT 'monthly',
  base_salary NUMERIC(10,2) DEFAULT 0,
  joining_date DATE DEFAULT CURRENT_DATE,
  is_active BOOLEAN DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
alter table public.staff enable row level security;
revoke all on public.staff from anon, authenticated;
grant select, insert, update on public.staff to authenticated, service_role;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='staff' and policyname='admin_staff_directory') then
    create policy admin_staff_directory on public.staff for all to authenticated
      using (exists (select 1 from public.user_roles r where r.id = auth.uid() and r.role = 'admin' and r.is_active))
      with check (exists (select 1 from public.user_roles r where r.id = auth.uid() and r.role = 'admin' and r.is_active));
  end if;
end $$;

-- Only admin server actions may opt in a specific phone and outlet.
create table if not exists public.booking_alert_staff (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  phone text not null,
  outlet text not null check (outlet in ('Surat', 'Vadodara', 'Both'))
);
alter table public.booking_alert_staff enable row level security;
revoke all on public.booking_alert_staff from anon, authenticated;
grant select, insert, update, delete on public.booking_alert_staff to service_role;
