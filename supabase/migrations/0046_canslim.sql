-- CAN SLIM inputs (O'Neil, How to Make Money in Stocks). One row per active stock, refreshed twice a
-- day: price, volume, relative strength and base measurements from daily bars, plus quarterly and annual
-- EPS and sales from SEC filings. The letter checks themselves run in src/lib/brain/canslim.ts.
-- Nothing here is estimated: a figure that can't be measured stays null and the letter is left unchecked.

-- Per-stock price and volume measurements from the last 260 daily bars
create or replace function public.canslim_tech_live()
returns table (security_id bigint, symbol text, bars int, close float8, high_52w float8, from_high float8,
               sma50 float8, sma200 float8, sma200_rising boolean, adv50 float8,
               up_vol_ratio_5d float8, ud_ratio_50 float8, rs_raw float8, rs_line_50 float8, rs_line_high boolean,
               pivot float8, pivot_days_ago int, base_low float8, base_depth float8, base_weeks float8,
               base_upper_half boolean, breakout_days_ago int, breakout_vol_ratio float8)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  r record;
  n int; i int; j int; k int; p int; e int; lo int;
  s float8; s2 float8; up float8; dn float8; m float8; best float8; avgv float8;
  rl float8[];
begin
  for r in
    with spy as (
      select b.ts, b.close from price_bars b join securities s on s.id = b.security_id
      where s.symbol = 'SPY' and b.timeframe = '1d' and b.ts > current_date - 400
    ),
    win as (
      select b.security_id, b.ts, b.high, b.low, b.close, b.volume, spy.close spy_close,
             row_number() over (partition by b.security_id order by b.ts desc) rn
      from price_bars b
      join securities s on s.id = b.security_id and s.is_active and s.asset_type = 'stock'
      left join spy on spy.ts = b.ts
      where b.timeframe = '1d' and b.ts > current_date - 400
    )
    select w.security_id sid, max(s.symbol) sym,
           array_agg(w.high::float8 order by w.ts) h, array_agg(w.low::float8 order by w.ts) l,
           array_agg(w.close::float8 order by w.ts) c, array_agg(coalesce(w.volume, 0)::float8 order by w.ts) v,
           array_agg(w.spy_close::float8 order by w.ts) x
    from win w join securities s on s.id = w.security_id
    where w.rn <= 260
    group by w.security_id
    having count(*) >= 60
  loop
    n := array_length(r.c, 1);
    security_id := r.sid; symbol := r.sym; bars := n; close := r.c[n];

    -- 52-week high and distance from it
    m := 0; for i in greatest(1, n - 251)..n loop m := greatest(m, r.h[i]); end loop;
    high_52w := m; from_high := case when m > 0 then r.c[n] / m - 1 end;

    -- Moving averages; the 200-day is rising if it is above its level 20 sessions ago
    sma50 := null; sma200 := null; sma200_rising := null;
    if n >= 50 then s := 0; for i in n - 49..n loop s := s + r.c[i]; end loop; sma50 := s / 50; end if;
    if n >= 220 then
      s := 0; s2 := 0;
      for i in n - 199..n loop s := s + r.c[i]; end loop;
      for i in n - 219..n - 20 loop s2 := s2 + r.c[i]; end loop;
      sma200 := s / 200; sma200_rising := s > s2;
    elsif n >= 200 then
      s := 0; for i in n - 199..n loop s := s + r.c[i]; end loop; sma200 := s / 200;
    end if;

    -- Average volume, the strongest up-day volume of the last five sessions against the 50 sessions
    -- before them, and up-volume over down-volume for the last 50 sessions (accumulation)
    s := 0; for i in greatest(1, n - 49)..n loop s := s + r.v[i]; end loop; adv50 := s / least(50, n);
    up_vol_ratio_5d := null;
    if n >= 56 then
      s := 0; for i in n - 54..n - 5 loop s := s + r.v[i]; end loop; avgv := s / 50;
      if avgv > 0 then
        best := null;
        for i in n - 4..n loop
          if r.c[i] > r.c[i - 1] then best := greatest(coalesce(best, 0), r.v[i] / avgv); end if;
        end loop;
        up_vol_ratio_5d := coalesce(best, 0);
      end if;
    end if;
    up := 0; dn := 0;
    for i in greatest(2, n - 49)..n loop
      if r.c[i] > r.c[i - 1] then up := up + r.v[i]; elsif r.c[i] < r.c[i - 1] then dn := dn + r.v[i]; end if;
    end loop;
    ud_ratio_50 := case when dn > 0 then up / dn end;

    -- Relative strength: IBD-style weighting, the latest quarter counted twice (needs a year of bars)
    rs_raw := case when n >= 253 and r.c[n - 63] > 0 and r.c[n - 126] > 0 and r.c[n - 189] > 0 and r.c[n - 252] > 0
      then 2 * r.c[n] / r.c[n - 63] + r.c[n - 63] / r.c[n - 126] + r.c[n - 126] / r.c[n - 189] + r.c[n - 189] / r.c[n - 252] end;

    -- Relative-strength line against SPY: its change over 50 sessions, and whether it is at a 52-week high
    rs_line_50 := null; rs_line_high := null;
    rl := array_fill(null::float8, array[n]);
    for i in 1..n loop if r.x[i] > 0 then rl[i] := r.c[i] / r.x[i]; end if; end loop;
    if n > 50 and rl[n] is not null and rl[n - 50] is not null then rs_line_50 := rl[n] / rl[n - 50] - 1; end if;
    if rl[n] is not null then
      m := 0; for i in greatest(1, n - 251)..n loop m := greatest(m, coalesce(rl[i], 0)); end loop;
      rs_line_high := rl[n] >= m * 0.995;
    end if;

    -- Base and pivot: the highest high up to 200 sessions back, ignoring the last five sessions, is the
    -- pivot (buy point); the base is everything since it. A close above the pivot inside the last five
    -- sessions is a breakout.
    pivot := null; pivot_days_ago := null; base_low := null; base_depth := null; base_weeks := null;
    base_upper_half := null; breakout_days_ago := null; breakout_vol_ratio := null;
    e := n - 5;
    if e >= 20 then
      p := greatest(1, n - 200);
      for i in greatest(1, n - 200)..e loop if r.h[i] >= r.h[p] then p := i; end if; end loop;
      pivot := r.h[p]; pivot_days_ago := n - p;
      lo := p; for i in p..n loop if r.l[i] < r.l[lo] then lo := i; end if; end loop;
      base_low := r.l[lo];
      base_depth := case when pivot > 0 then 1 - base_low / pivot end;
      base_weeks := (n - p) / 5.0;
      base_upper_half := pivot > base_low and (r.c[n] - base_low) / (pivot - base_low) >= 0.5;
      for k in reverse 4..0 loop
        i := n - k;
        if breakout_days_ago is null and r.c[i] > pivot and r.c[i - 1] <= pivot then
          breakout_days_ago := k;
          if i > 51 then
            s := 0; for j in i - 50..i - 1 loop s := s + r.v[j]; end loop;
            if s > 0 then breakout_vol_ratio := r.v[i] / (s / 50); end if;
          end if;
        end if;
      end loop;
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.canslim_tech_live() from public, anon, authenticated;

-- Quarterly and annual EPS and sales from SEC filings, for single-class companies
create or replace function public.canslim_fund_live()
returns table (symbol text, eps_q float8, eps_q_ya float8, eps_q_period text, eps_q2 float8, eps_q2_ya float8, eps_q2_period text,
               rev_q float8, rev_q_ya float8, rev_q2 float8, rev_q2_ya float8, eps_annual jsonb, shares float8)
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
    select f.cik, jsonb_object_agg(substr(f.period, 3, 4), f.val) a
    from sec_facts f join single using (cik)
    where f.concept = 'EarningsPerShareDiluted' and f.period ~ '^CY\d{4}$'
    group by f.cik
  ),
  sh as (
    select distinct on (f.cik) f.cik, f.val from sec_facts f join single using (cik)
    where f.concept = 'EntityCommonStockSharesOutstanding' order by f.cik, f.period desc
  )
  select b.symbol,
    q1.val, q1.ya, q1.period, q2.val, q2.ya, q2.period,
    r1.val, r1y.val, r2.val, r2y.val,
    ea.a, sh.val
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

-- Materialized: relative-strength rating is a percentile across every stock, so compute it once
create materialized view if not exists public.mv_canslim as
  select t.symbol, t.bars, t.close, t.high_52w, t.from_high, t.sma50, t.sma200, t.sma200_rising, t.adv50,
         t.up_vol_ratio_5d, t.ud_ratio_50,
         case when t.rs_raw is not null then (1 + floor(98 * percent_rank() over (partition by t.rs_raw is not null order by t.rs_raw)))::int end rs_rating,
         t.rs_line_50, t.rs_line_high,
         t.pivot, t.pivot_days_ago, t.base_low, t.base_depth, t.base_weeks, t.base_upper_half, t.breakout_days_ago, t.breakout_vol_ratio,
         f.eps_q, f.eps_q_ya, f.eps_q_period, f.eps_q2, f.eps_q2_ya, f.eps_q2_period,
         f.rev_q, f.rev_q_ya, f.rev_q2, f.rev_q2_ya, f.eps_annual, f.shares,
         now() as computed_at
  from public.canslim_tech_live() t
  left join public.canslim_fund_live() f on f.symbol = t.symbol;
create unique index if not exists mv_canslim_pk on public.mv_canslim (symbol);
revoke all on public.mv_canslim from anon, authenticated;

create or replace function public.canslim_refresh()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('statement_timeout', '600s', true);
  refresh materialized view concurrently mv_canslim;
end $$;
revoke all on function public.canslim_refresh() from public, anon, authenticated;

-- CAN SLIM inputs for a list of symbols
create or replace function public.canslim_for(p_symbols text[])
returns setof public.mv_canslim
language sql stable security definer set search_path = public as $$
  select * from mv_canslim where symbol = any (select upper(v) from unnest(p_symbols) v)
$$;
grant execute on function public.canslim_for(text[]) to anon, authenticated;

-- Daily bars for the market indexes' ETF proxies (M): the S&P 500, Nasdaq 100 and Dow
create or replace function public.canslim_market()
returns table (symbol text, ts timestamptz, high float8, low float8, close float8, volume float8)
language sql stable security definer set search_path = public as $$
  select s.symbol, b.ts, b.high, b.low, b.close, b.volume
  from price_bars b join securities s on s.id = b.security_id
  where s.symbol in ('SPY', 'QQQ', 'DIA') and b.timeframe = '1d' and b.ts > current_date - 400
  order by s.symbol, b.ts
$$;
grant execute on function public.canslim_market() to anon, authenticated;

-- Before the brain's daily list (11:30 UTC) and after the close
select cron.schedule('viridia-canslim-am', '50 10 * * 1-5', $$select public.canslim_refresh()$$);
select cron.schedule('viridia-canslim-pm', '40 23 * * 1-5', $$select public.canslim_refresh()$$);
