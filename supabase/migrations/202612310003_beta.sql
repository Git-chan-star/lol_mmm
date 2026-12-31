begin;
create table mad_social.staff(uid uuid primary key references auth.users on delete cascade);
create table mad_social.events(
 at timestamptz default now() not null, visitor uuid not null,
 kind text not null, src text, seconds int
);
create index on mad_social.events(at);
create index on mad_social.events(visitor,at);
create table mad_social.inbox(
 id uuid primary key default gen_random_uuid(), at timestamptz not null default now(),
 guest uuid, member uuid references auth.users on delete set null, kind text not null,
 target uuid, note text not null, stars int, topic text, closed boolean default false
);
create index on mad_social.inbox(member,at);
alter table mad_social.inbox enable row level security;
alter table mad_social.staff enable row level security;
alter table mad_social.events enable row level security;
revoke all on mad_social.staff,mad_social.events,mad_social.inbox from public,anon,authenticated;

create or replace function public.demo_pack(job_id uuid default null,renew boolean default false)
returns integer language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); n int;
begin
 if not exists(select from auth.users where id=who and email_confirmed_at is not null) then raise exception 'Login required'; end if;
 insert into public.generation_packs(uid) values(who) on conflict do nothing;
 select basic_left into n from public.generation_packs where uid=who for update;
 if job_id is null or exists(select from public.generation_receipts where uid=who and job=job_id) then return n; end if;
 if n=0 then return -1; end if;
 insert into public.generation_receipts(uid,job) values(who,job_id);
 update public.generation_packs set basic_left=n-1 where uid=who;
 return n-1;
end $$;
create or replace function public.mad_check_quota() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.kind<>old.kind or new.user_id<>old.user_id) then raise exception 'immutable'; end if;
 if tg_op='INSERT' then
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,750));
 if (select count(*) from public.mad_videos where user_id=new.user_id and kind=new.kind)>=10 then raise exception 'mad_limit'; end if;
 end if;
 return new;
end $$;
create trigger beta_no_swap before update on public.mad_videos for each row execute function public.mad_check_quota();
create function mad_social.guard_comment() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.member::text,751));
 if length(new.content)>500 or exists(select from mad_social.comments where member=new.member and created>now()-interval '60 seconds' and (created>now()-interval '5 seconds' or lower(trim(content))=lower(trim(new.content))))
 or (select count(*) from mad_social.comments where member=new.member and created>now()-interval '10 minutes')>=25 then raise exception 'comment rate'; end if;
 return new;
end $$;
create trigger beta_comment before insert on mad_social.comments for each row execute function mad_social.guard_comment();
create or replace function public.movie_board(action text, item uuid default null, heading text default '', message text default '', ordering text default 'new', skip_rows int default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); owner_id uuid;
begin
 if not exists(select from auth.users where id=me and email_confirmed_at is not null) then raise exception 'login required'; end if;
 if action='publish' then
  insert into mad_social.posts(video,title,body)
  select id,trim(heading),trim(message) from public.mad_videos where user_id=me and id=item and kind='edit';
  if not found then raise exception 'invalid video'; end if;
  return 'true';
 elsif action='feed' then
  return coalesce((select jsonb_agg(q) from (
   select p.id,p.title,p.body,p.created,v.seconds,v.user_id=me as mine,v.user_id||'/'||v.id as base,v.format,
    left(coalesce(u.raw_user_meta_data->>'name','Player'),24) as author,
    (select count(*) from mad_social.comments where post=p.id) as replies,
    count(*) filter(where r.seen) as views,count(*) filter(where r.liked) as likes,
    coalesce(bool_or(r.member=me and r.liked),false) as liked
   from mad_social.posts p join public.mad_videos v on v.id=p.video join auth.users u on u.id=v.user_id
   left join mad_social.reactions r on r.post=p.id
   group by p.id,v.id,u.id
   order by case ordering when 'likes' then count(*) filter(where r.liked) when 'views' then count(*) filter(where r.seen) end desc,p.created desc,p.id
   limit 24 offset greatest(skip_rows,0)
  ) q),'[]'::jsonb);
 end if;
 select v.user_id into strict owner_id from mad_social.posts p join public.mad_videos v on v.id=p.video where p.id=item;
 if action='withdraw' and owner_id=me then
  delete from mad_social.posts where id=item;
 elsif action in ('like','unlike','view') then
  if action<>'view' and owner_id=me then raise exception 'own post'; end if;
  insert into mad_social.reactions as r(post,member,liked,seen) values(item,me,action='like',action='view')
   on conflict(post,member) do update set liked=case when action='view' then r.liked else excluded.liked end,seen=r.seen or excluded.seen;
 elsif action='comment' then
  insert into mad_social.comments(post,member,content) values(item,me,trim(message));
 elsif action='comments' then
  return coalesce((select jsonb_agg(jsonb_build_object('author',left(coalesce(u.raw_user_meta_data->>'name','Player'),24),'id',c.id,'content',c.content,'created',c.created) order by c.created)
  from mad_social.comments c join auth.users u on u.id=c.member where c.post=item),'[]'::jsonb);
 else raise exception 'invalid action'; end if;
 return 'true';
end $$;
create function public.beta(action text, payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); t uuid:=(payload->>'id')::uuid; k text:=payload->>'kind'; msg text:=trim(coalesce(payload->>'note',''));
 score int:=(payload->>'stars')::int; since_at timestamptz:=date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul' - (least(30,greatest(1,coalesce((payload->>'days')::int,7)))-1)*interval '1 day';
 ticket mad_social.inbox; staff boolean:=exists(select from mad_social.staff where uid=me);
begin
 if action='metric' then
  if t is null or k is null or k not in ('visit','file','start','finish','download','error','cancel') then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(t::text,752));
  if (select count(*) from mad_social.events where visitor=t and at>now()-interval '1 minute')>=30 then return 'false'; end if;
  insert into mad_social.events(visitor,kind,src,seconds) values(t,k,case when payload->>'src' in ('youtube','discord','naver','google','instagram','opgg','other') then payload->>'src' else 'direct' end,least(86400,greatest(0,(payload->>'seconds')::int)));
  return 'true';
 end if;
 if action='guest_rating' then
  if t is null or (payload->>'visitor') is null or coalesce(score,0) not between 1 and 5 or length(msg)>1500 then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(payload->>'visitor',754));
  if (select count(*) from mad_social.inbox where guest=(payload->>'visitor')::uuid and at>now()-interval '1 hour')>=5 then raise exception 'slow down'; end if;
  insert into mad_social.inbox(guest,kind,target,note,stars,topic) values((payload->>'visitor')::uuid,action,t,msg,score,left(payload->>'topic',60));
  return 'true';
 end if;
 if not exists(select from auth.users where id=me and email_confirmed_at is not null) then raise exception 'Login required'; end if;
 if action='role' then return to_jsonb(staff); end if;
 if action in ('feedback','support','post','comment') then
  perform pg_advisory_xact_lock(hashtextextended(me::text,753));
  if (select count(*) from mad_social.inbox where member=me and at>now()-interval '1 hour')>=12 or exists(select from mad_social.inbox where member=me and at>now()-interval '10 seconds') then raise exception 'slow down'; end if;
  if length(msg)>1500 or (action='feedback' and coalesce(score,0) not between 1 and 5) or (action<>'feedback' and msg!~'[^[:space:]]') then raise exception 'invalid'; end if;
  if action='post' and not exists(select from mad_social.posts where id=t) or action='comment' and not exists(select from mad_social.comments where id=t) then raise exception 'missing'; end if;
  if action='feedback' and not exists(select from public.generation_receipts where uid=me and job=t) then raise exception 'missing'; end if;
  insert into mad_social.inbox(member,kind,target,note,stars,topic) values(me,action,t,msg,case when action='feedback' then score end,left(payload->>'topic',60));
  return 'true';
 end if;
 if not staff then raise exception 'forbidden'; end if;
 if action in ('resolve','remove') then
  select * into strict ticket from mad_social.inbox where id=t and not closed for update;
  if action='remove' then
   if ticket.kind='comment' then delete from mad_social.comments where id=ticket.target;
   elsif ticket.kind='post' then delete from mad_social.posts where id=ticket.target;
   else raise exception 'invalid'; end if;
  end if;
  update mad_social.inbox set closed=true where id=t;
  return 'true';
 end if;
 if action='stats' then
  return (with e as (select *, (events.at at time zone 'Asia/Seoul')::date as d from mad_social.events where at>=since_at)
   select jsonb_build_object(
    'users',(select count(*) from auth.users where email_confirmed_at>=since_at),
    'posts',(select count(*) from mad_social.posts where created>=since_at),
    'bytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects where bucket_id in ('mad-library','mad-delivery')),
    'rating',(select round(avg(stars),2) from mad_social.inbox where at>=since_at and kind in ('guest_rating','feedback')),
    'ratings',(select count(stars) from mad_social.inbox where at>=since_at),
    'visits',(select count(distinct visitor) from e where kind='visit'),
    'repeat',(select count(*) from (select visitor from e where kind='visit' group by visitor having count(distinct d)>1) x),
    'sources',(select jsonb_object_agg(src,n) from (select src,count(distinct visitor) n from e where kind='visit' group by src) x),
    'seconds',(select round(avg(seconds)) from e where kind='finish'),
    'counts',(select jsonb_object_agg(kind,n) from (select kind,count(*) n from e group by kind) x),
    'daily',(select jsonb_agg(x order by d desc) from (select d,count(distinct visitor) filter(where kind='visit') visitors,count(*) filter(where kind='file') files,count(*) filter(where kind='start') starts,count(*) filter(where kind='finish') done,count(*) filter(where kind='download') downloads,count(*) filter(where kind='error') errors from e group by d) x),
    'inbox',(select jsonb_agg(x order by at desc) from (select i.id,i.at,i.kind,i.note,i.stars,i.topic,i.closed,case when i.kind='support' then u.email end as contact,coalesce(c.content,p.title||' · '||p.body) as subject from mad_social.inbox i left join auth.users u on u.id=i.member left join mad_social.comments c on i.kind='comment' and c.id=i.target left join mad_social.posts p on i.kind='post' and p.id=i.target where i.closed=coalesce((payload->>'closed')::boolean,false) order by i.at desc limit 30 offset least(100000,greatest(0,(payload->>'offset')::int))) x)
   ));
 end if;
 raise exception 'invalid';
end $$;
revoke all on function public.beta(text,jsonb) from public;
grant execute on function public.beta(text,jsonb) to anon,authenticated;
create unique index guest_rating on mad_social.inbox(target) where kind='guest_rating';
create unique index beta_rating on mad_social.inbox(member,target) where kind='feedback';
create function mad_social.cleanup_beta() returns trigger language plpgsql set search_path='' as $$
begin
 if random()<0.01 then
 delete from mad_social.events where at<now()-interval '90 days';
 delete from mad_social.inbox where at<now()-interval '90 days';
 end if;
 return null;
end $$;
create trigger beta_cleanup after insert on mad_social.events for each statement execute function mad_social.cleanup_beta();
commit;
