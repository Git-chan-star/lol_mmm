begin;
create table public.generation_packs (
 uid uuid primary key references auth.users(id) on delete cascade,
 remaining integer not null default 100 check(remaining between 0 and 100)
);
create table public.generation_receipts (
 uid uuid references public.generation_packs(uid) on delete cascade,
 job uuid not null,
 primary key(uid, job)
);
alter table public.generation_packs enable row level security;
alter table public.generation_receipts enable row level security;
revoke all on public.generation_packs, public.generation_receipts from public, anon, authenticated;

-- Demo only. Replace renewal with a verified payment webhook before charging.
create function public.demo_pack(job_id uuid default null, renew boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
 who uuid := auth.uid();
 balance integer;
begin
 if who is null or not exists(select 1 from auth.users where id=who and raw_user_meta_data->>'plan'='pro') then
  raise exception 'Pro required';
 end if;
 insert into public.generation_packs(uid) values(who) on conflict do nothing;
 select remaining into balance from public.generation_packs where uid=who for update;
 if job_id is not null then
  if exists(select 1 from public.generation_receipts where uid=who and job=job_id) then return balance; end if;
  if balance=0 then return -1; end if;
  insert into public.generation_receipts(uid,job) values(who,job_id);
  balance := balance-1;
 elsif renew and balance=0 then
  balance := 100;
 else
  return balance;
 end if;
 update public.generation_packs set remaining=balance where uid=who;
 return balance;
end;
$$;
revoke all on function public.demo_pack(uuid,boolean) from public,anon;
grant execute on function public.demo_pack(uuid,boolean) to authenticated;
commit;
