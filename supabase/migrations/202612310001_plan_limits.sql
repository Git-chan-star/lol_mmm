begin;
alter table public.generation_packs add column if not exists basic_left int not null default 10 check(basic_left between 0 and 10);
create or replace function public.demo_pack(job_id uuid default null,renew boolean default false) returns integer language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); pro boolean; n int;
begin
 if who is null then raise exception 'Login required'; end if;
 select coalesce(raw_user_meta_data->>'plan'='pro',false) into strict pro from auth.users where id=who for share;
 insert into public.generation_packs(uid) values(who) on conflict do nothing;
 select case when pro then remaining else basic_left end into n from public.generation_packs where uid=who for update;
 if job_id is not null then
  if exists(select 1 from public.generation_receipts where uid=who and job=job_id) then return n; end if;
  if n=0 then return -1; end if;
  insert into public.generation_receipts(uid,job) values(who,job_id);
  n:=n-1;
 elsif renew and pro and n=0 then n:=100;
 else return n; end if;
 if pro then update public.generation_packs set remaining=n where uid=who;
 else update public.generation_packs set basic_left=n where uid=who; end if;
 return n;
end $$;
create or replace function public.mad_check_quota() returns trigger language plpgsql security definer set search_path='' as $$
declare cap int;
begin
 if new.kind <> 'edit' then return new; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,750));
 select case when raw_user_meta_data->>'plan'='pro' then 30 else 10 end into cap from auth.users where id=new.user_id;
 if (select count(*) from public.mad_videos where user_id=new.user_id and kind='edit') >= coalesce(cap,10) then raise exception 'mad_limit' using errcode='23514'; end if;
 return new;
end $$;
commit;
