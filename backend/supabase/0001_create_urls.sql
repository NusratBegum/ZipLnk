-- Production schema, applied to the Supabase project as migration "create_urls". Matches app/models.py.
-- The API connects as ziplnk_app: it can read, insert and update links, and nothing else.
create table if not exists public.urls (
  id serial primary key,
  long_url varchar(2048) not null,
  short_code varchar(32) not null,
  click_count integer not null,
  created_at timestamptz not null,
  expires_at timestamptz
);
create unique index if not exists ix_urls_short_code on public.urls (short_code);

-- The table is not for the Supabase Data API: RLS on, no policies for anon/authenticated.
alter table public.urls enable row level security;
revoke all on public.urls from anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'ziplnk_app') then
    create role ziplnk_app login noinherit;
  end if;
end $$;
grant usage on schema public to ziplnk_app;
grant select, insert, update on public.urls to ziplnk_app;
grant usage on sequence public.urls_id_seq to ziplnk_app;
create policy ziplnk_app_all on public.urls for all to ziplnk_app using (true) with check (true);
-- Its password is set separately (never in this file) and stored only as the DATABASE_PASSWORD secret.
