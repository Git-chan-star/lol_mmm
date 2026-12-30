-- Free demo only. Replace editable metadata with billing entitlements before charging.
create or replace function public.mad_check_quota() returns trigger
language plpgsql security definer set search_path='' as $$
declare max_count integer;
begin
 if new.kind <> 'edit' then return new; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 750));
 select case when raw_user_meta_data->>'plan'='pro' then 100 else 10 end
 into max_count from auth.users where id=new.user_id;
 if (select count(*) from public.mad_videos where user_id=new.user_id and kind='edit') >= coalesce(max_count,10)
 then raise exception 'mad_limit' using errcode='23514'; end if;
 return new;
end $$;
revoke all on function public.mad_check_quota() from public,anon,authenticated;
drop trigger if exists mad_quota on public.mad_videos;
create trigger mad_quota before insert on public.mad_videos for each row execute function public.mad_check_quota();
