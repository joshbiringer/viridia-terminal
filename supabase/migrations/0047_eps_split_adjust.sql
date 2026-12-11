-- Split-adjusted annual EPS. SEC frames hold each year's EPS as last filed, so years before a stock
-- split (NVDA's 10-for-1 in 2024) sit on a different share basis from later years and understate growth.
-- Implied diluted shares (net income / EPS) for consecutive years reveal a split: a jump close to a
-- standard split ratio. Earlier years are divided by the cumulative factor. Where net income is missing
-- for a year, no split can be detected across it and the row says so (split_checked = false).

-- The nearest standard split ratio (or reverse split) to a share-count ratio, or 1 when none is close.
create or replace function public.split_factor(p_ratio float8)
returns float8 language sql immutable as $$
  select coalesce((
    select f from (
      select f, abs(p_ratio / f - 1) err, case when f in (1.5, 1 / 1.5::float8) then 0.03 else 0.06 end tol
      from unnest(array[1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50]::float8[]) g(x)
      cross join lateral (values (x), (1 / x)) v(f)
    ) c where err < tol order by err limit 1), 1)
$$;

create or replace view public.eps_annual_adj as
with y as (
  select e.cik, substr(e.period, 3, 4)::int yr, e.val eps, n.val ni,
         case when abs(e.val) >= 0.1 and n.val is not null and n.val / e.val > 0 then n.val / e.val end sh
  from sec_facts e
  left join sec_facts n on n.cik = e.cik and n.concept = 'NetIncomeLoss' and n.period = e.period
  where e.concept = 'EarningsPerShareDiluted' and e.period ~ '^CY\d{4}$'
),
s as (select *, lead(sh) over w sh_next, lead(yr) over w yr_next from y window w as (partition by cik order by yr)),
f as (
  select *,
    case when yr_next is null then 1 when sh is not null and sh_next is not null then public.split_factor(sh_next / sh) else 1 end step,
    yr_next is null or (sh is not null and sh_next is not null) checked
  from s
)
select cik, yr, eps, ni, sh,
       exp(sum(ln(step)) over (partition by cik order by yr rows between current row and unbounded following)) factor,
       eps / exp(sum(ln(step)) over (partition by cik order by yr rows between current row and unbounded following)) eps_adj,
       bool_and(checked) over (partition by cik) split_checked
from f;
revoke all on public.eps_annual_adj from anon, authenticated;

-- CAN SLIM fundamentals: annual EPS split-adjusted, and whether the split check could run
drop materialized view if exists public.mv_canslim cascade;
drop function if exists public.canslim_fund_live();
create or replace function public.canslim_fund_live()
returns table (symbol text, eps_q float8, eps_q_ya float8, eps_q_period text, eps_q2 float8, eps_q2_ya float8, eps_q2_period text,
               rev_q float8, rev_q_ya float8, rev_q2 float8, rev_q2_ya float8, eps_annual jsonb, eps_split_checked boolean, shares float8)
language sql stable security definer set search_path = public as $$
  with base as (
    select s.symbol, nullif(ltrim(s.cik, '0'), '')::bigint cik
    from securities s
    where s.is_active and s.asset_type = 'stock' and s.coverage is not null and s.cik ~ '^\d+$'
  ),
  single as (select cik from base group by cik having count(*) = 1),
  eq as (select f.cik, f.period, f.val from sec_facts f join single using (cik)
         where f.concept = 'EarningsPerShareDiluted' and f.period ~ '^CY\d{4}Q\d$'),
  eqy as (
    select a.cik, a.period, a.val, b.val ya, row_number() over (partition by a.cik order by a.period desc) rn
    from eq a join eq b on b.cik = a.cik and b.period = 'CY' || (substr(a.period, 3, 4)::int - 1) || substr(a.period, 7)
  ),
  rq as (
    select distinct on (f.cik, f.period) f.cik, f.period, f.val
    from sec_facts f join single using (cik)
    where f.concept in ('Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet') and f.period ~ '^CY\d{4}Q\d$'
    order by f.cik, f.period, array_position(array['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'], f.concept)
  ),
  ea as (
    select a.cik, jsonb_object_agg(a.yr::text, round(a.eps_adj::numeric, 4)) a, bool_and(a.split_checked) checked
    from eps_annual_adj a join single using (cik)
    group by a.cik
  ),
  sh as (
    select distinct on (f.cik) f.cik, f.val from sec_facts f join single using (cik)
    where f.concept = 'EntityCommonStockSharesOutstanding' order by f.cik, f.period desc
  )
  select b.symbol,
    q1.val, q1.ya, q1.period, q2.val, q2.ya, q2.period,
    r1.val, r1y.val, r2.val, r2y.val,
    ea.a, ea.checked, sh.val
  from base b join single using (cik)
  left join eqy q1 on q1.cik = b.cik and q1.rn = 1
  left join eqy q2 on q2.cik = b.cik and q2.rn = 2
  left join rq r1 on r1.cik = b.cik and r1.period = q1.period
  left join rq r1y on r1y.cik = b.cik and r1y.period = 'CY' || (substr(q1.period, 3, 4)::int - 1) || substr(q1.period, 7)
  left join rq r2 on r2.cik = b.cik and r2.period = q2.period
  left join rq r2y on r2y.cik = b.cik and r2y.period = 'CY' || (substr(q2.period, 3, 4)::int - 1) || substr(q2.period, 7)
  left join ea on ea.cik = b.cik
  left join sh on sh.cik = b.cik
$$;
revoke all on function public.canslim_fund_live() from public, anon, authenticated;

create materialized view public.mv_canslim as
  select t.symbol, t.bars, t.close, t.high_52w, t.from_high, t.sma50, t.sma200, t.sma200_rising, t.adv50,
         t.up_vol_ratio_5d, t.ud_ratio_50,
         case when t.rs_raw is not null then (1 + floor(98 * percent_rank() over (partition by t.rs_raw is not null order by t.rs_raw)))::int end rs_rating,
         t.rs_line_50, t.rs_line_high,
         t.pivot, t.pivot_days_ago, t.base_low, t.base_depth, t.base_weeks, t.base_upper_half, t.breakout_days_ago, t.breakout_vol_ratio,
         f.eps_q, f.eps_q_ya, f.eps_q_period, f.eps_q2, f.eps_q2_ya, f.eps_q2_period,
         f.rev_q, f.rev_q_ya, f.rev_q2, f.rev_q2_ya, f.eps_annual, f.eps_split_checked, f.shares,
         now() as computed_at
  from public.canslim_tech_live() t
  left join public.canslim_fund_live() f on f.symbol = t.symbol;
create unique index mv_canslim_pk on public.mv_canslim (symbol);
revoke all on public.mv_canslim from anon, authenticated;

create or replace function public.canslim_for(p_symbols text[])
returns setof public.mv_canslim
language sql stable security definer set search_path = public as $$
  select * from mv_canslim where symbol = any (select upper(v) from unnest(p_symbols) v)
$$;
grant execute on function public.canslim_for(text[]) to anon, authenticated;

-- The O'Neil Growth screen's five-year EPS rule reads the same split-adjusted figures
create or replace function public.fundamentals_universe_live()
 returns table(symbol text, name text, sector text, market_cap double precision, revenue double precision, net_income double precision, equity double precision, debt double precision, cash double precision, assets_current double precision, liabilities_current double precision, operating_cash_flow double precision, capex double precision, eps double precision, eps_prior double precision, eps_5y_ago double precision, eps_q double precision, eps_q_year_ago double precision, revenue_q double precision, revenue_q_year_ago double precision)
 language sql stable security definer set search_path to 'public'
as $function$
  with base as (
    select s.id, s.symbol, s.name, s.sector, nullif(ltrim(s.cik, '0'), '')::bigint cik
    from securities s
    where s.is_active and s.asset_type = 'stock' and s.coverage is not null and s.cik ~ '^\d+$'
  ),
  single as (select cik from base group by cik having count(*) = 1),
  latest as (
    select f.cik, f.concept, f.period, f.val,
           row_number() over (partition by f.cik, f.concept,
             case when f.period ~ 'Q\dI$' then 'i' when f.period ~ 'Q\d$' then 'q' else 'y' end order by f.period desc) rn,
           case when f.period ~ 'Q\dI$' then 'i' when f.period ~ 'Q\d$' then 'q' else 'y' end pk
    from sec_facts f join single using (cik)
  ),
  adj as (
    select cik, max(eps_adj) filter (where yr = 2025) eps, max(eps_adj) filter (where yr = 2024) eps_prior, max(eps_adj) filter (where yr = 2020) eps_5y
    from eps_annual_adj group by cik
  ),
  pick as (
    select cik,
      max(val) filter (where concept = 'EntityCommonStockSharesOutstanding' and pk = 'i' and rn = 1) shares,
      max(val) filter (where concept = 'NetIncomeLoss' and pk = 'y' and rn = 1) ni,
      max(val) filter (where concept = 'StockholdersEquity' and pk = 'i' and rn = 1) eq,
      coalesce(max(val) filter (where concept = 'LongTermDebt' and pk = 'i' and rn = 1),
               max(val) filter (where concept = 'LongTermDebtNoncurrent' and pk = 'i' and rn = 1)
                 + coalesce(max(val) filter (where concept = 'LongTermDebtCurrent' and pk = 'i' and rn = 1), 0)) debt,
      max(val) filter (where concept = 'CashAndCashEquivalentsAtCarryingValue' and pk = 'i' and rn = 1) cash,
      max(val) filter (where concept = 'AssetsCurrent' and pk = 'i' and rn = 1) ac,
      max(val) filter (where concept = 'LiabilitiesCurrent' and pk = 'i' and rn = 1) lc,
      max(val) filter (where concept = 'NetCashProvidedByUsedInOperatingActivities' and pk = 'y' and rn = 1) ocf,
      max(val) filter (where concept = 'PaymentsToAcquirePropertyPlantAndEquipment' and pk = 'y' and rn = 1) capex,
      coalesce(max(val) filter (where concept = 'EarningsPerShareDiluted' and period = 'CY2026Q3'),
               max(val) filter (where concept = 'EarningsPerShareDiluted' and period = 'CY2026Q2')) eps_q,
      case when max(val) filter (where concept = 'EarningsPerShareDiluted' and period = 'CY2026Q3') is not null
           then max(val) filter (where concept = 'EarningsPerShareDiluted' and period = 'CY2025Q3')
           else max(val) filter (where concept = 'EarningsPerShareDiluted' and period = 'CY2025Q2') end eps_q_ya
    from latest group by cik
  ),
  rev as (
    select cik,
      (array_agg(val order by period desc, cpos) filter (where pk = 'y'))[1] revenue,
      (array_agg(val order by period desc, cpos) filter (where period in ('CY2026Q3', 'CY2026Q2')))[1] rq,
      (array_agg(period order by period desc, cpos) filter (where period in ('CY2026Q3', 'CY2026Q2')))[1] rq_period,
      jsonb_object_agg(period || ':' || concept, val) filter (where pk = 'q') qmap
    from (select cik, concept, period, val, pk,
                 array_position(array['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'], concept) cpos
          from latest where concept in ('Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet')) r
    group by cik
  )
  select b.symbol, b.name, b.sector,
    case when p.shares > 0 and sn.close > 0 then p.shares * sn.close end,
    rev.revenue, p.ni, p.eq, p.debt, p.cash, p.ac, p.lc, p.ocf, p.capex,
    a.eps, a.eps_prior, a.eps_5y, p.eps_q, p.eps_q_ya,
    rev.rq,
    coalesce((rev.qmap ->> ('CY2025' || substr(rev.rq_period, 7) || ':Revenues'))::float8,
             (rev.qmap ->> ('CY2025' || substr(rev.rq_period, 7) || ':RevenueFromContractWithCustomerExcludingAssessedTax'))::float8,
             (rev.qmap ->> ('CY2025' || substr(rev.rq_period, 7) || ':SalesRevenueNet'))::float8)
  from base b join single using (cik)
  join security_snapshot sn on sn.security_id = b.id
  left join pick p on p.cik = b.cik
  left join adj a on a.cik = b.cik
  left join rev on rev.cik = b.cik
$function$;
revoke all on function public.fundamentals_universe_live() from public, anon, authenticated;

-- The years the split check needs (net income 2020–2023, EPS 2022–2023) join the monthly reseed and
-- load through the app's /api/sec/frames route like every other frame; run sec_seed() to load them now.
create or replace function public.sec_seed()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_frames int := 0; v_sic int := 0; t text; p text; batch text;
begin
  foreach t in array array['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet', 'NetIncomeLoss', 'OperatingIncomeLoss', 'GrossProfit',
                           'NetCashProvidedByUsedInOperatingActivities', 'PaymentsToAcquirePropertyPlantAndEquipment'] loop
    foreach p in array array['CY2024', 'CY2025'] loop
      insert into sec_jobs (kind, path) values ('frame', '/api/sec/frames?tag=' || t || '&period=' || p)
      on conflict (path) do update set status = 'pending', tries = 0, request_id = null, note = null;
      v_frames := v_frames + 1;
    end loop;
  end loop;
  foreach t in array array['EntityCommonStockSharesOutstanding', 'StockholdersEquity', 'LongTermDebtNoncurrent', 'LongTermDebt',
                           'CashAndCashEquivalentsAtCarryingValue', 'AssetsCurrent', 'LiabilitiesCurrent', 'LongTermDebtCurrent'] loop
    foreach p in array array['CY2025Q4I', 'CY2026Q1I', 'CY2026Q2I', 'CY2026Q3I'] loop
      insert into sec_jobs (kind, path) values ('frame', '/api/sec/frames?tag=' || t || '&period=' || p)
      on conflict (path) do update set status = 'pending', tries = 0, request_id = null, note = null;
      v_frames := v_frames + 1;
    end loop;
  end loop;
  -- per-share earnings: six fiscal years for 5-year growth, and the latest quarters against a year earlier
  foreach p in array array['CY2020', 'CY2021', 'CY2022', 'CY2023', 'CY2024', 'CY2025', 'CY2025Q2', 'CY2025Q3', 'CY2026Q2', 'CY2026Q3'] loop
    insert into sec_jobs (kind, path) values ('frame', '/api/sec/frames?tag=EarningsPerShareDiluted&period=' || p)
    on conflict (path) do update set status = 'pending', tries = 0, request_id = null, note = null;
    v_frames := v_frames + 1;
  end loop;
  -- net income for the earlier years, so implied share counts can detect stock splits (eps_annual_adj)
  foreach p in array array['CY2020', 'CY2021', 'CY2022', 'CY2023'] loop
    insert into sec_jobs (kind, path) values ('frame', '/api/sec/frames?tag=NetIncomeLoss&period=' || p)
    on conflict (path) do update set status = 'pending', tries = 0, request_id = null, note = null;
    v_frames := v_frames + 1;
  end loop;
  foreach t in array array['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'] loop
    foreach p in array array['CY2025Q2', 'CY2025Q3', 'CY2026Q2', 'CY2026Q3'] loop
      insert into sec_jobs (kind, path) values ('frame', '/api/sec/frames?tag=' || t || '&period=' || p)
      on conflict (path) do update set status = 'pending', tries = 0, request_id = null, note = null;
      v_frames := v_frames + 1;
    end loop;
  end loop;
  for batch in
    select string_agg(cik::text, ',' order by cik)
    from (select cik, (row_number() over (order by cik) - 1) / 20 as grp
          from (select distinct nullif(ltrim(s.cik, '0'), '')::bigint cik
                from securities s join bar_coverage c on c.security_id = s.id and c.timeframe = '1d'
                where s.is_active and s.asset_type = 'stock' and s.cik ~ '^\d+$') d) x
    group by grp
  loop
    insert into sec_jobs (kind, path) values ('sic', '/api/sec/sic?ciks=' || batch)
    on conflict (path) do update set status = 'pending', tries = 0, request_id = null, note = null;
    v_sic := v_sic + 1;
  end loop;
  return jsonb_build_object('frames', v_frames, 'sic_batches', v_sic);
end $$;
