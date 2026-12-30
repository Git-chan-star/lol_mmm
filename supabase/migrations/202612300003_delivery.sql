insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mad-delivery','mad-delivery',false,50000000,array['video/mp4','video/webm'])
on conflict(id) do nothing;

-- No client roles. Only the server can issue, consume and expire delivery tickets.
create table if not exists public.mad_delivery(
 id uuid primary key, recipient text not null, challenge text, attempts integer not null default 0,
 phase text not null check(phase in ('verify','upload','sent')),
 object_key text unique, created timestamptz not null default now()
);
create table if not exists public.mad_mail_rates(
 slot text primary key, created timestamptz not null default now()
);
alter table public.mad_delivery enable row level security;
alter table public.mad_mail_rates enable row level security;
revoke all on public.mad_delivery,public.mad_mail_rates from anon,authenticated,public;
grant select,insert,update,delete on public.mad_delivery,public.mad_mail_rates to service_role;
create index if not exists mad_delivery_expiry on public.mad_delivery(created);
