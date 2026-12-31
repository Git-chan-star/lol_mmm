begin;
create schema if not exists mad_social;
revoke all on schema mad_social from public,anon,authenticated;
create table mad_social.posts(
 id uuid primary key default gen_random_uuid(),
 video uuid not null unique references public.mad_videos(id) on delete cascade,
 title text not null check(char_length(title) between 1 and 80 and title ~ '[^[:space:]]'),
 body text not null check(char_length(body)<=100),
 created timestamptz not null default now()
);
create table mad_social.reactions(
 post uuid references mad_social.posts on delete cascade,
 member uuid references auth.users on delete cascade,
 liked boolean not null default false,
 seen boolean not null default false,
 primary key(post,member)
);
create table mad_social.comments(
 id uuid primary key default gen_random_uuid(),
 post uuid not null references mad_social.posts on delete cascade,
 member uuid not null references auth.users on delete cascade,
 content text not null check(content ~ '[^[:space:]]'),
 created timestamptz not null default now()
);
create index post_comments on mad_social.comments(post,created);
alter table mad_social.posts enable row level security;
alter table mad_social.comments enable row level security;
alter table mad_social.reactions enable row level security;
revoke all on all tables in schema mad_social from public,anon,authenticated;

create function public.shared_movie(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from mad_social.posts p join public.mad_videos v on v.id=p.video
 join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null
 where v.kind='edit' and path in (v.user_id||'/'||v.id||'.'||v.format,v.user_id||'/'||v.id||'.jpg'))
$$;
revoke all on function public.shared_movie(text) from public,anon;
grant execute on function public.shared_movie(text) to authenticated;
create policy shared_movie_read on storage.objects for select to authenticated
 using(bucket_id='mad-library' and public.shared_movie(name));

create function public.movie_board(action text, item uuid default null, heading text default '', message text default '', ordering text default 'new', skip_rows int default 0)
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
  return coalesce((select jsonb_agg(jsonb_build_object('author',left(coalesce(u.raw_user_meta_data->>'name','Player'),24),'content',c.content,'created',c.created) order by c.created)
  from mad_social.comments c join auth.users u on u.id=c.member where c.post=item),'[]'::jsonb);
 else raise exception 'invalid action'; end if;
 return 'true';
end $$;
revoke all on function public.movie_board(text,uuid,text,text,text,int) from public,anon;
grant execute on function public.movie_board(text,uuid,text,text,text,int) to authenticated;
commit;
