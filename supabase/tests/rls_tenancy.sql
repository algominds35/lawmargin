-- Manual / CI SQL checks for multi-tenant RLS (run against a seeded Supabase DB).
-- Expectation: user A cannot SELECT org B rows on tenant tables.

-- Seed sketch (service role):
--   org_a, org_b, user_a member of org_a only, user_b member of org_b only
--   insert clio_bills for both orgs
-- Then as user_a JWT:
--   select count(*) from clio_bills;  -- only org_a
--   select * from clio_bills where organization_id = org_b; -- 0 rows

select
  'current_org_ids helper exists' as check,
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'current_org_ids'
  ) as ok;

select
  'rls enabled on clio_bills' as check,
  relrowsecurity as ok
from pg_class
where relname = 'clio_bills';
