export const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo"}).format(new Date());

export function stale({account:a,report:r}) {
  return r.revision !== (a.revision ?? null) || a.equity !== r.assets.equity || a.peak !== r.assets.peak ||
    JSON.stringify(a.positions) !== JSON.stringify(r.source_positions);
}

export function snapshot({account:a,report:r,history}) {
  const cumulative_cashflow = a.cumulative_cashflow ?? 0;
  const initial_equity = a.initial_equity ?? history[0]?.initial_equity ?? r.assets.initial_equity;
  const net_profit = a.equity - cumulative_cashflow - initial_equity;
  return {date:today(),equity:a.equity,peak:a.peak,dd_pct:a.peak ? 100*(a.equity-a.peak)/a.peak : 0,
    cumulative_cashflow, initial_equity, net_profit, return_pct:initial_equity ? 100*net_profit/initial_equity : null,
    holding_count:a.positions.length,mode:r.market.mode,vix:r.market.vix};
}

export function update(state, op, i, price, qty) {
  const {account:a, report:r, trades} = state;
  const changed = ["account","history"];
  const day = today();
  if (!Number.isFinite(price) || price <= 0 || price > Number.MAX_SAFE_INTEGER)
    throw Error("正の金額を入力してください。");
  a.initial_equity ??= snapshot(state).initial_equity;
  if (op === "balance") {
    a.equity = price;
    a.peak = Math.max(price,a.peak);
  } else if (op === "in" || op === "out") {
    const amount = op === "in" ? price : -price;
    if (a.equity + amount < 0) throw Error("出金額が残高を超えています。");
    a.equity += amount;
    a.peak += amount;
    a.cumulative_cashflow = (a.cumulative_cashflow || 0) + amount;
  } else if (op === "buy") {
    const c = r.step3[i];
    if (!c.recommended || r.historical || r.target_date !== day || a.positions.some(p=>p.ticker === c.ticker))
      throw Error("対象日または登録済みの保有を確認してください。");
    const dist = (price - c.sl_price_tick) * (c.side === "SHORT" ? -1 : 1);
    if (dist <= 0 || !Number.isSafeInteger(qty) || qty <= 0 || qty % 100)
      throw Error("約定価格とSLの向き、100株単位の数量を確認してください。");
    a.positions.push({ticker:c.ticker,name:c.name,engine:c.engine,side:c.side,entry_date:day,
      macro6_at_entry:r.market.macro6,entry_price:price,shares:qty,sl_dist:dist,sl_price_tick:c.sl_price_tick,
      atr_pct_at_signal:c.atr_pct,tp1_filled:false,high_lock_armed:false,
      partial_allowed:c.partial_allowed && qty>=c.partial_min_shares});
  } else if (op === "partial" || op === "sell") {
    const p = a.positions[i];
    if (op === "sell") qty = p.shares;
    else if (!Number.isSafeInteger(qty) || qty <= 0 || qty >= p.shares || p.tp1_filled)
      throw Error("実際に一部決済した株数を入力してください。");
    const short = p.side === "SHORT";
    const buy_price = short ? price : p.entry_price, sell_price = short ? p.entry_price : price;
    trades.push({date:day,entry_date:p.entry_date,ticker:p.ticker,name:p.name,side:p.side,mode:p.engine,
      shares:qty,buy_price,sell_price,realized_pnl:Math.round((sell_price-buy_price)*qty*100)/100,partial:op==="partial"});
    changed.push("trades");
    if (op === "partial") {
      p.tp1_filled = true;
      p.shares -= qty;
    } else a.positions.splice(i,1);
  } else throw Error("操作を確認してください。");
  a.updated_at = day;
  a.revision = crypto.randomUUID();
  state.history = [...state.history.filter(p=>p.date!==day),snapshot(state)].sort((x,y)=>x.date.localeCompare(y.date));
  return changed;
}
