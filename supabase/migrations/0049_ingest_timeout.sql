-- The nightly whole-market load kept hitting the API role's 8 s statement timeout (2026-12-28 failed on
-- every try). Give this one function 60 s. A role-wide limit was tried in 0037 and reverted, because it
-- let the analysis worker hold connections for minutes.
alter function public.ingest_grouped_daily(bigint, date, jsonb, text) set statement_timeout to '60s';
notify pgrst, 'reload schema';
