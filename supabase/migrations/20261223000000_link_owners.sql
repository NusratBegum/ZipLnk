-- Links belong to a Clerk account. Existing links keep working and have no owner.
alter table public.urls add column if not exists owner_id varchar(64);
create index if not exists ix_urls_owner_created on public.urls (owner_id, created_at);
