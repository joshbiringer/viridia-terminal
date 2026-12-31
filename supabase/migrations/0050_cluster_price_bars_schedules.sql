-- Applied Dec 31 2026. On Dec 30 the free-plan database ran out of disk headroom and the site lost its data.
-- price_bars is loaded a session at a time, so one security's 520 daily bars sat on ~490 different pages and the
-- nightly analysis did ~2M random reads. Rewriting the table in primary-key order puts them on ~8 pages
-- (cold read 480 ms -> 10 ms; table and index 350 MB -> 271 MB). The rewrite locks price_bars (76 s when run).
-- New sessions append at the end, so repeat this every few months, off hours, with 400+ MB of disk free for the copy
-- and its WAL. It was run once through a one-off pg_cron job; it is not scheduled.
cluster public.price_bars using price_bars_pkey;
analyze public.price_bars;

-- Slower, staggered background jobs.
select cron.alter_job((select jobid from cron.job where jobname = 'kestrel-market-data-worker'), schedule => '*/15 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'viridia-snapshot-refresh'), schedule => '7,22,37,52 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'viridia-analysis-worker'), schedule => '*/2 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'viridia-fundamentals-refresh'), schedule => '27 */6 * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'viridia-sec-tick'), schedule => '*/10 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'viridia-backtest'), schedule => '47 * * * *');
