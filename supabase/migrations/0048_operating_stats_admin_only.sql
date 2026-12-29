-- Operating statistics are for app admins only (2026-12-29).
-- The site hides them, but the publishable key could still call these functions directly. The
-- originals become private helpers; the public names return null unless the caller is an admin.
alter function public.market_data_status() rename to market_data_status_internal;
alter function public.analysis_status() rename to analysis_status_internal;
alter function public.integrity_summary() rename to integrity_summary_internal;
revoke execute on function public.market_data_status_internal(), public.analysis_status_internal(), public.integrity_summary_internal()
  from public, anon, authenticated;

create function public.market_data_status() returns jsonb language sql stable security definer set search_path to 'public' as
$$ select case when is_app_admin() then market_data_status_internal() end $$;
create function public.analysis_status() returns jsonb language sql stable security definer set search_path to 'public' as
$$ select case when is_app_admin() then analysis_status_internal() end $$;
create function public.integrity_summary() returns jsonb language sql stable security definer set search_path to 'public' as
$$ select case when is_app_admin() then integrity_summary_internal() end $$;
revoke execute on function public.market_data_status(), public.analysis_status(), public.integrity_summary() from public, anon;
grant execute on function public.market_data_status(), public.analysis_status(), public.integrity_summary() to authenticated;
