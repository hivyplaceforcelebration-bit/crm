-- Only admin server actions may opt in a specific phone and outlet.
create table if not exists public.booking_alert_staff (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  phone text not null,
  outlet text not null check (outlet in ('Surat', 'Vadodara', 'Both'))
);
alter table public.booking_alert_staff enable row level security;
revoke all on public.booking_alert_staff from anon, authenticated;
grant select, insert, update, delete on public.booking_alert_staff to service_role;
