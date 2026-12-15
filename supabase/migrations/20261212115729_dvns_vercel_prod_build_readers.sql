-- Applied in production on 2026-12-12. Added to repo for schema alignment.
-- Separate readers for production runtime and build. They inherit the read
-- grants and RLS policies of dvns_vercel_preview, so the blob allowlist stays
-- in one place, but each has its own connection limit and timeouts.
-- Created without password: they cannot log in until one is set manually.
create role dvns_vercel_prod login inherit connection limit 12;
alter role dvns_vercel_prod set default_transaction_read_only = on;
alter role dvns_vercel_prod set statement_timeout = '30s';
alter role dvns_vercel_prod set idle_in_transaction_session_timeout = '15s';
grant dvns_vercel_preview to dvns_vercel_prod with inherit true, set false;

create role dvns_vercel_build login inherit connection limit 4;
alter role dvns_vercel_build set default_transaction_read_only = on;
alter role dvns_vercel_build set statement_timeout = '120s';
alter role dvns_vercel_build set idle_in_transaction_session_timeout = '15s';
grant dvns_vercel_preview to dvns_vercel_build with inherit true, set false;

-- The internal law summary view is not read by the site (DVNS Law uses its
-- own reader and the public view).
revoke select on dvns_leggi.studio_riepilogo from dvns_vercel_preview;
