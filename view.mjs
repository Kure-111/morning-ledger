import {today, snapshot, stale} from "./journal.mjs";
import {clockPanel,marketPanel,stockPanel} from "./market.mjs?v=5";

export const esc = v => String(v ?? "—").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export const n = x => Number.isFinite(x) ? x.toLocaleString("ja-JP",{maximumFractionDigits:2}) : "—";
const metric = (name,value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
const action = (op,i,title,cls="") => `<button class="${cls}" data-op="${op}" data-i="${i}">${title}</button>`;

function plan(c,i,r,a) {
  const eligible = c.recommended && !r.historical && today() === r.target_date && !a.positions.some(p=>p.ticker===c.ticker);
  return `<article class="${c.recommended?"recommend":""}">
    <div class="row"><h3>${esc(c.name)} <small>${esc(c.ticker)}</small></h3><span class="tag">${c.recommended?"★ おすすめ":esc(c.rec_tag)}</span></div>
    <p>${esc(c.sector)} ・ スコア ${n(c.score)} ・ ${esc(c.gu_cond)}</p>
    <dl>${metric("前日終値",n(c.prev_close))}${metric("確定SL",`<span class="loss">${n(c.sl_price_tick)}</span>`)}
    ${c.side==="LONG"?metric("+5% 超は見送り",n(c.skip_over_5pct)):""}
    ${c.side==="LONG"?"":metric("想定株数",n(c.shares))}</dl>
    ${c.limit_tiers.length?`<table><thead><tr><th>気配（円）</th><th>株数</th><th>寄指上限</th></tr></thead>
      <tbody>${c.limit_tiers.map(t=>`<tr><td>${n(t.lo)}〜${n(t.hi)}</td><td>${n(t.shares)}</td><td>${n(t.p_max)}</td></tr>`).join("")}</tbody></table>`:esc(c.limit_guide_short)}
    <p>想定寄値 ${n(c.est_open)} × ${n(c.shares)}株 ・ 大失敗ライン目安 ${n(c.d0_line)}<br>${esc(c.tp1_note)}
    ${c.tp_price!=null?`<br>TP目安 ${n(c.tp_price)}円 × ${n(c.tp_shares)}株`:""}</p>
    ${eligible?action("buy",i,c.side==="SHORT"?"空売り登録":"買った登録","primary"):""}
    ${stockPanel(c.ticker,c.sl_price_tick,r)}
    <details><summary>想定建玉とリスク</summary><p>順位 ${n(c.rank)} ｜ ${esc(c.engine)} ｜ ${esc(c.rec_tag)}<br>
    建玉 ¥${n(c.pos_yen)} ｜ 最大損失 ¥${n(c.max_loss_yen)}（${n(c.max_loss_pct_eq)}%）<br>
    SL幅 ${n(c.sl_dist)}（${n(c.sl_pct)}%） ｜ 残玉SL ${n(c.rem_sl_price)}<br>
    RVOL ${n(c.rvol)} ｜ ATR ${n(c.atr_pct)}%</p></details>
  </article>`;
}

export function etfBar(state) {
  const {step2:e,market:m}=state.report;
  const label=e.on?"ON ・ 保有":"OFF ・ 現金退避";
  return `<section class="etfBar" aria-label="S&P500 ETF（代用キャッシュパーク）">
    <div class="etfHead"><b>S&amp;P500 ETF</b> <span>代用キャッシュパーク</span>
    <strong class="${e.on?"invested":"cash"}">${label}</strong></div>
    <div class="etfTarget">${stale(state)?"前回の":""}目標保有額 <b>¥${n(e.target)}</b>（総資産の${n(m.park_weight*100)}%）</div>
    <div class="etfBasis">${esc(e.date?.slice(5).replace("-","/"))} 終値 <b>${n(e.close)}</b>
    ${e.above_200?"＞":"≤"} 200日線 <b>${n(e.ma200)}</b></div>
  </section>`;
}

export function home(state) {
  const {report:r, account:a} = state;
  const m=r.market, e=r.step2;
  const items=a.positions.map((p,i)=>{
    const row=r.step1.find(x=>x.ticker===p.ticker && x.entry_date===p.entry_date && x.entry_price===p.entry_price);
    return {p,i,row};
  }).sort((a,b)=>Number(b.row?.alert_level==="EXIT")-Number(a.row?.alert_level==="EXIT"));
  const orders=r.step3.map((c,i)=>plan(c,i,r,a));
  const group=flag=>orders.filter((_,i)=>r.step3[i].recommended===flag);
  const other=group(false);
  return `${r.target_date<today() || r.historical?'<p class="alert">過去の結果です。発注には使用できません。</p>':""}
    ${items.some(x=>x.row?.alert_level==="EXIT")?'<p class="alert">明朝の決済あり　約定済みか確認してから操作</p>':""}
    <div class="dashboard"><aside><section class="morning"><div class="dawn hero">
    <small>${esc(r.target_date.replaceAll("-"," / "))}　寄付想定</small>
    <h1>${m.mode==="PAUSE"?"新規はお休み":m.side==="SHORT"?"空売り候補":"買い候補"}${m.mode==="PAUSE"?"":" "+group(true).length+"件"}</h1>
    <b>${esc(m.mode)}　·　VIX ${n(m.vix)}</b></div>
    <div class="jump">
    <a href="#holds" class="${items.some(x=>x.row?.alert_level==="EXIT")?"loss":""}">決済予定<strong>${items.filter(x=>x.row?.alert_level==="EXIT").length} 件</strong></a>
    <a href="#etf">米国ETF<strong>${e.on?"ON":"OFF"}</strong></a>
    <a href="#plans">おすすめ<strong>${group(true).length} 件</strong></a></div></section>
    ${clockPanel(r)}
    <section class="reason"><small>${m.mode==="PAUSE"?"新規売買を休止する理由":"今回の判定"}</small>
    <h3>${esc(r.decision?.title||m.macro6_ja)}</h3><p>${esc(r.explanation||m.mode_label)}</p>
    ${r.decision?.facts?.length?`<div class="facts">${r.decision.facts.map(f=>`<div>${esc(f.label)}<b>${n(f.value)}</b></div>`).join("")}</div>`:""}
    ${r.decision?.next_check?`<div class="nextCheck"><b>${m.mode==="PAUSE"?"いつ再開できる？":"次の確認"}</b><p>${esc(r.decision.next_check)}</p></div>`:""}
    <div class="basis">国内終値 ${esc(r.signal_date)}<br>S&amp;P500 ${esc(e.date)} ・ VIX ${esc(m.vix_date)}</div>
    </section></aside>
    <div class="work">${marketPanel(r)}
    <h2 id="holds"><small>01</small> 保有・決済　${items.length}件</h2>
    ${items.map(({p,i,row:x})=>`<article class="${x?.alert_level==="EXIT"?"urgent":""}">
      <h3>${esc(p.ticker)}　${esc(p.name)}　${n(p.shares)}株</h3>
      <strong>${x?.alert_level==="EXIT"?"🚨 明朝決済　":""}${esc(x?.action??"再計算待ち")}</strong>
      <p>${esc(p.engine)} ｜ ${esc(p.side)} ｜ ${esc(p.entry_date)} ｜ ${n(x?.hold_bdays)}営業日<br>
      建値 ${n(p.entry_price)} ｜ 終値 ${n(x?.close)} ｜ 含み ¥${n(x?.unrealized_pnl)}<br>
      初期SL ${n(p.sl_price_tick??(p.entry_price+(p.side==="SHORT"?1:-1)*p.sl_dist))} ${p.tp1_filled?"・一部利確済み":""}</p>
      ${stockPanel(p.ticker,p.sl_price_tick,r)}
      <div class="row">${(x?.partial_allowed??p.partial_allowed)&&!p.tp1_filled?action("partial",i,"半分利確済みにする"):""}
      ${action("sell",i,p.side==="SHORT"?"買戻し完了":"売却完了","loss")}</div></article>`).join("")||"<p>アクションなし・保有なし</p>"}
    <section id="etf"><b><small>02</small> S&amp;P500 ETF（代用キャッシュパーク）</b>
    <p>${esc(r.todos[1].summary)}</p>
    <div class="basis">${esc(e.date)} 時点 ・ 代用掛目 ${n(m.park_collat_haircut*100)}%</div></section>
    <h2 id="plans"><small>03</small> 新規候補　${orders.length}件</h2>
    ${m.side==="LONG"?'<p>8:53〜8:57 に気配を確認。前日終値以下では寄指を出さないでください。</p>':""}
    ${group(true).join("")||`<p>${m.mode==="PAUSE"?"今回は新しい売買を見送ります。保有株の確認は続けてください。":esc(r.todos[2].summary)}</p>`}
    ${other.length?`<details><summary>その他の上位候補　${other.length}件</summary>${other.join("")}</details>`:""}
    <section><b><small>04</small> 大引け確認</b>
    ${r.step4.map(p=>`<p>${esc(p.ticker)} ${esc(p.name)} ｜ 大失敗ライン ${n(p.d0_line)} ｜ 終値 ${n(p.close)}</p>`).join("")||"<p>確定した当日分なし</p>"}
    <p>${esc(r.todos[3].summary)}</p></section>
    <details><summary>判定の詳細・更新時刻</summary>
      <p>${esc(r.generated_at)}<br>${esc(m.macro6_ja)}<br>${esc(m.macro6)} ｜ VIX ${esc(m.vix_date)}</p>
      ${r.todos.map(t=>`<h3>${esc(t.title)}</h3><p>${esc(t.summary)}</p>${t.details.map(line=>`<p>${esc(line)}</p>`).join("")}`).join("")}
    </details></div></div>`;
}

function chart(rows,keys,label) {
  if (!rows.length) return "";
  const values=rows.flatMap(p=>keys.map(k=>p[k]));
  const lo=Math.min(...values), hi=Math.max(...values);
  const x=i=>rows.length===1?155:8+i*294/(rows.length-1);
  const y=v=>hi===lo?60:108-(v-lo)*96/(hi-lo);
  const series=keys.map((key,j)=>{
    const color=key==="dd_pct"?"#b93649":j?"#c67b12":"#00776b";
    const pts=rows.map((p,i)=>x(i)+","+y(p[key])).join(" ");
    return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${j?2:3}" stroke-dasharray="${j?"5 4":"none"}"/>
      <circle cx="${x(rows.length-1)}" cy="${y(rows.at(-1)[key])}" r="${j?2:4}" fill="${color}"/>`;
  });
  return `<h3>${label}</h3><p>最小 ${n(lo)}　最大 ${n(hi)}</p>
    <svg role="img" aria-label="${label}" viewBox="0 0 310 120"><path d="M8 12H302 M8 60H302 M8 108H302" stroke="#d2dfe4"/>${series.join("")}</svg>
    <p class="row">${esc(rows[0].date)}<span>${rows.length===1?"初回記録":esc(rows.at(-1).date)}</span></p>`;
}

export function assets(state) {
  const {history:h,trades:t,report:r}=state, a=snapshot(state), b=r.assets;
  const total=t.reduce((s,p)=>s+p.realized_pnl,0);
  return `<div class="dashboard"><aside><section class="hero"><small>現在総資産</small><br><strong>¥${n(a.equity)}</strong>
    <p>Peak ¥${n(a.peak)}　DD ${n(a.dd_pct)}%</p>
    <b>純損益 ¥${n(a.net_profit)}　${n(a.return_pct)}%</b></section>
    <section><div class="row">${action("balance",0,"残高更新","primary")}${action("in",0,"入金")}${action("out",0,"出金")}</div>
    <p>入出金累計 ¥${n(a.cumulative_cashflow)} ｜ 保有 ${a.holding_count}件</p>
    <small>${stale(state)?"前回の計算結果":"直近の判定"}</small>
    <dl>${metric("DDブレーキ","×"+n(b.brake_multiplier))}${metric("実効リスク",n(b.effective_risk_pct)+"%")}
    ${metric("信用余力","¥"+n(b.remaining_power))}${metric("保有評価額","¥"+n(b.holdings_value))}</dl></section>
    </aside><div class="work"><section>${chart(h,["equity","peak"],"総資産（緑）・Peak（破線）円")}${chart(h,["dd_pct"],"ドローダウン %")}</section>
    <details><summary>日別の記録　${h.length}日</summary>${[...h].reverse().map(p=>`<p>${esc(p.date)}　${esc(p.mode)} ｜ VIX ${n(p.vix)}<br>¥${n(p.equity)} ｜ Peak ${n(p.peak)} ｜ DD ${n(p.dd_pct)}%<br>純損益 ${n(p.net_profit)}円 (${n(p.return_pct)}%) ｜ 入出金累計 ${n(p.cumulative_cashflow)}円 ｜ 保有 ${n(p.holding_count)}件</p>`).join("")}</details>
    <section><h3>決済履歴　${t.length}件</h3>
    <b>勝率 ${t.length?n(t.filter(p=>p.realized_pnl>0).length/t.length*100)+"%":"—"} ｜ 合計 ¥${n(total)}</b>
    <p>一部決済も1件。諸費用を除く売買差額です。</p>
    ${[...t].reverse().map(p=>`<hr><b>${esc(p.ticker)} ${esc(p.name)}　¥${n(p.realized_pnl)}</b>
      <p>${esc(p.date)} ｜ ${esc(p.mode)} ${p.partial?"一部決済":""}<br>買 ${n(p.buy_price)} ｜ 売 ${n(p.sell_price)} ｜ ${n(p.shares)}株</p>`).join("")}</section></div></div>`;
}
