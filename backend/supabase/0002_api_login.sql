-- The API's login since the move to a new FastAPI Cloud account: a member of ziplnk_app, so it gets exactly that
-- role's grants and RLS policy. A separate login let the old deployment keep running during the move.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'ziplnk_api') then
    create role ziplnk_api login in role ziplnk_app;
  end if;
end $$;
-- Its password is set separately (never in this file) and stored only as the DATABASE_PASSWORD secret.
