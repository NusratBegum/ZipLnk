-- Daily click totals per link, site and kind of device. Matches app/models.py. Nothing is stored per click.
create table if not exists public.link_clicks (
  url_id integer not null references public.urls (id),
  day date not null,
  source varchar(100) not null,
  device varchar(8) not null,
  clicks integer not null,
  primary key (url_id, day, source, device)
);

-- Not for the Supabase Data API. The API's login may delete here, so deleting a link takes its statistics with it.
alter table public.link_clicks enable row level security;
revoke all on public.link_clicks from anon, authenticated;
grant select, insert, update, delete on public.link_clicks to ziplnk_app;
create policy ziplnk_app_all on public.link_clicks for all to ziplnk_app using (true) with check (true);
