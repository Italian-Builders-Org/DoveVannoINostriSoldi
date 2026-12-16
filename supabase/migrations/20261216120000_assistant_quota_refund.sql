-- Refund a free question that never produced a complete answer: decrement both the
-- network and the browser counters and free the lease, once and only for its owner.
-- Locks stay in the network-then-browser order used by admission and release.
create function public.assistant_quota_refund(
  p_scope text, p_day date, p_browser text, p_network text, p_lease text
) returns boolean
language plpgsql security invoker set search_path = '' set lock_timeout = '1500ms'
as $$
declare
  network_row assistant_private.quota%rowtype;
  browser_row assistant_private.quota%rowtype;
begin
  if p_scope is null or p_scope not in ('local', 'preview', 'production')
     or p_day is null
     or p_browser is null or p_browser !~ '^[a-f0-9]{64}$'
     or p_network is null or p_network !~ '^[a-f0-9]{64}$'
     or p_lease is null or p_lease !~ '^[a-f0-9]{32}$' then
    raise exception 'Invalid quota request' using errcode = '22023';
  end if;
  select * into network_row from assistant_private.quota
    where scope = p_scope and quota_day = p_day and kind = 'network' and subject = p_network
    for update;
  if not found then return false; end if;
  select * into browser_row from assistant_private.quota
    where scope = p_scope and quota_day = p_day and kind = 'browser' and subject = p_browser
    for update;
  if not found then return false; end if;
  -- A caller that never reserved, or whose lease was already cleared or taken over by a
  -- newer stream, gets no refund: exactly the rows still holding this lease are returned.
  if network_row.lease is distinct from p_lease and browser_row.lease is distinct from p_lease then
    return false;
  end if;
  update assistant_private.quota set used = greatest(used - 1, 0), lease = null, lease_until = null
    where scope = p_scope and quota_day = p_day and kind = 'network'
      and subject = p_network and lease = p_lease;
  update assistant_private.quota set used = greatest(used - 1, 0), lease = null, lease_until = null
    where scope = p_scope and quota_day = p_day and kind = 'browser'
      and subject = p_browser and lease = p_lease;
  -- Idempotent: a second call sees both leases already null, fails the match check above
  -- and returns false, and greatest() keeps the counters from ever going below zero.
  return true;
end;
$$;
revoke all on function public.assistant_quota_refund(text, date, text, text, text) from public, anon, authenticated;
grant execute on function public.assistant_quota_refund(text, date, text, text, text) to service_role;
