-- Applied in production on 2026-12-12. Added to repo for schema alignment.
-- The production build prerenders with 7 workers, each with a pool of up to
-- 2 connections: 4 was too low ("too many connections for role"). Both
-- dedicated readers get the same cap the shared reader has always had.
alter role dvns_vercel_build connection limit 16;
alter role dvns_vercel_prod connection limit 16;
