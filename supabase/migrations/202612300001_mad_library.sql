begin;
create table public.mad_videos (
 id uuid primary key,
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 80),
 champ text not null default '' check(char_length(champ)<=50),
 style text not null default '' check(char_length(style)<=30),
 kind text not null check(kind in ('original','edit')),
 format text not null check(format in ('mp4','webm')),
 seconds double precision not null check(seconds>0 and seconds<=86400),
 size bigint not null check(size between 1 and 50000000),
 created timestamptz not null default now()
);
create index mad_owner_created on public.mad_videos(user_id, created desc);
alter table public.mad_videos enable row level security;
revoke all on public.mad_videos from public, anon, authenticated;
grant select, delete, update(title), insert(id,title,champ,style,kind,format,seconds,size) on public.mad_videos to authenticated;
create policy mad_owner on public.mad_videos for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('mad-library','mad-library',false,50000000,array['video/mp4','video/webm','image/jpeg']);
create policy mad_read on storage.objects for select to authenticated using(bucket_id='mad-library' and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy mad_save on storage.objects for insert to authenticated with check(bucket_id='mad-library' and (storage.foldername(name))[1]=(select auth.uid()::text) and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](mp4|webm|jpg)$');
create policy mad_remove on storage.objects for delete to authenticated using(bucket_id='mad-library' and (storage.foldername(name))[1]=(select auth.uid()::text));
commit;
