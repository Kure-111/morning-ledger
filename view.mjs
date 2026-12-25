import {today,snapshot,stale} from "./journal.mjs";
import {clockPanel,marketPanel,stockPanel} from "./market.mjs?v=9";
import {quotePanel} from "./quotes.mjs?v=1";

export const esc = v => String(v ?? "—").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const numbers = new Intl.NumberFormat("ja-JP",{maximumFractionDigits:2});
export const n = x => Number.isFinite(x) ? numbers.format(x) : "—";
const metric = (name,value,cls="") => `<div class="${cls}"><dt>${name}</dt><dd>${value}</dd></div>`;
const action = (op,i,title,cls="") => `<button class="${cls}" data-op="${op}" data-i="${i}">${title}</button>`;
const signed = value => (value>0?"+":"")+n(value);
const tone = value => value<0?"loss":value>0?"profit":"";
const money = value => `<b class="${tone(value)}">${signed(value)}円</b>`;
const date = value => esc(value?.replaceAll("-","/"));
const heading = (id,num,title,info="")=>`<h2 id="${id}"><small>${num}</small>${title}<span>${info}</span></h2>`;

export function etfBar(state) {
  const {step2:e,market:m}=state.report;
  return `<section class="etfBar" aria-label="S&P500 ETF（代用キャッシュパーク）">
    <div class="etfHead"><b>S&amp;P500 ETF</b><strong class="${e.on?"invested":"cash"}">${e.on?"ON ・ 保有":"OFF ・ 現金退避"}</strong></div>
    <div class="etfTarget">${stale(state)?"前回の目標保有額":"目標保有額"} <b>¥${n(e.target)}</b> <span>${n(m.park_weight*100)}%</span></div>
    <div class="etfBasis">${date(e.date?.slice(5))} 終値 ${n(e.close)} ${e.above_200?"＞":"≤"} 200日線 ${n(e.ma200)}<span>目標 ${n(m.park_weight*100)}%</span></div>
  </section>`;
}

function plan(c,i,r,a) {
  const long=c.side==="LONG";
  const eligible=c.recommended && !r.historical && today()===r.target_date && !a.positions.some(p=>p.ticker===c.ticker);
  return `<article class="plan ${c.recommended?"recommend":""}">
    <div class="row"><h3>${esc(c.name)} <small>${esc(c.ticker)}</small></h3><span class="tag">${c.recommended?"★ おすすめ":esc(c.rec_tag)}</span></div>
    <p class="meta">${esc(c.sector)} ・ スコア ${n(c.score)} ・ ${esc(c.gu_cond)}</p>
    <dl class="levels">${metric("前日終値",n(c.prev_close))}${metric("確定SL",n(c.sl_price_tick),"stop")}
    ${long?metric("+5%超 見送り",n(c.skip_over_5pct),"skip"):metric("想定株数",n(c.shares))}</dl>
    ${c.limit_tiers.length?`<div class="ladder" role="group" aria-label="気配別の寄指上限">
      <div><span>気配（円）</span><span>株数</span><span>寄指上限</span></div>
      ${c.limit_tiers.map(t=>`<button type="button" class="tier" aria-pressed="false"><span>${n(t.lo)}〜${n(t.hi)}</span><b>${n(t.shares)}株</b><strong>${n(t.p_max)}円</strong></button>`).join("")}</div>`:`<p>${esc(c.limit_guide_short)}</p>`}
    ${eligible?action("buy",i,long?"買った登録":"空売り登録","primary fill"):""}
    ${eligible?`<div class="ops capture">${action("quote",i,"気配を記録")}${action("miss",i,"未約定を記録")}</div>`:""}
    <div class="targets"><span>想定寄値 <b>${n(c.est_open)}円</b> × ${n(c.shares)}株</span>${c.d0_line!=null?`<span>大失敗ライン <b>${n(c.d0_line)}円</b></span>`:""}</div>
    <p class="meta">${esc(c.tp1_note)}${c.tp_price!=null?`<br>TP目安 ${n(c.tp_price)}円 × ${n(c.tp_shares)}株`:""}</p>
    ${stockPanel(c.ticker,c.sl_price_tick,r)}
    <details><summary>想定建玉とリスク</summary><p>順位 ${n(c.rank)} ｜ ${esc(c.engine)} ｜ ${esc(c.rec_tag)}<br>
    建玉 ¥${n(c.pos_yen)} ｜ 最大損失 ¥${n(c.max_loss_yen)}（${n(c.max_loss_pct_eq)}%）<br>
    SL幅 ${n(c.sl_dist)}（${n(c.sl_pct)}%） ｜ 残玉SL ${n(c.rem_sl_price)}<br>
    RVOL ${n(c.rvol)} ｜ ATR ${n(c.atr_pct)}%</p></details>
  </article>`;
}

const levels={EXIT:["urgent","寄付で決済"],ACTION:["change","SL・注文変更"],WARN:["change","要確認"],OK:["","保有継続"]};
function holding({p,i,row:x},r) {
  const [cls,label]=levels[x?.alert_level]||["","再計算待ち"];
  return `<article class="held ${cls}">
    <div class="row"><span class="flag">${label}</span><b>${n(p.shares)}株</b></div>
    <h3>${esc(p.name)} <small>${esc(p.ticker)} ・ ${esc(p.engine)} ・ ${esc(p.side)}</small></h3>
    <div class="instruction">${esc(x?.action??"登録後に再計算すると判定が更新されます。")}</div>
    <dl class="levels">${metric("建値",n(p.entry_price))}${metric("終値",n(x?.close))}${metric("含み損益",money(x?.unrealized_pnl))}</dl>
    <p class="meta">${date(p.entry_date)} ・ ${n(x?.hold_bdays)}営業日 ・ 初期SL ${n(p.sl_price_tick??(p.entry_price+(p.side==="SHORT"?1:-1)*p.sl_dist))}円 ${p.tp1_filled?"・一部利確済み":""}</p>
    <div class="ops">${(x?.partial_allowed??p.partial_allowed)&&!p.tp1_filled?action("partial",i,"半分利確","partial"):""}
      ${action("sell",i,p.side==="SHORT"?"買戻し完了":"売却完了","sell")}</div>
    ${stockPanel(p.ticker,p.sl_price_tick,r)}
  </article>`;
}

function reason(r) {
  const m=r.market, paused=m.mode==="PAUSE";
  return `<section class="reason"><small>${paused?"新規売買を見送る理由":"今日の判定"}</small>
    <h3>${esc(r.decision?.title||m.macro6_ja)}</h3><p>${esc(r.explanation||m.mode_label)}</p>
    ${r.decision?.facts?.length?`<dl class="facts">${r.decision.facts.map(f=>metric(esc(f.label),n(f.value))).join("")}</dl>`:""}
    ${r.decision?.next_check?`<div class="nextCheck"><b>${paused?"再開の目安":"次の確認"}</b><p>${esc(r.decision.next_check)}</p></div>`:""}
    <div class="basis">国内終値 ${date(r.signal_date)}<br>S&amp;P500 ${date(r.step2.date)} ・ VIX ${date(m.vix_date)}</div></section>`;
}

export function otherPlans({report:r,account:a}) {
  return r.step3.map((c,i)=>c.recommended?"":plan(c,i,r,a)).join("");
}
export function home(state,quotesOpen) {
  const {report:r,account:a}=state, m=r.market;
  const items=a.positions.map((p,i)=>({p,i,row:r.step1.find(x=>x.ticker===p.ticker&&x.entry_date===p.entry_date&&x.entry_price===p.entry_price)}));
  const exits=items.filter(q=>q.row?.alert_level==="EXIT");
  const changes=items.filter(q=>q.row?.alert_level==="ACTION");
  const rest=items.filter(q=>!exits.includes(q)&&!changes.includes(q));
  const order=r.step3.map((c,i)=>({c,i}));
  const picks=order.filter(q=>q.c.recommended),others=order.filter(q=>!q.c.recommended);
  const paused=m.mode==="PAUSE", urgent=exits.length+changes.length;
  const heroTitle=urgent?`要対応の保有株 ${urgent}件`:paused?"新規はお休み":picks.length?`${m.side==="SHORT"?"空売り":"買い"}候補 ${picks.length}件`:"新規は見送り";
  const showPlan=({c,i})=>plan(c,i,r,a);
  const holdRows=rest.map(q=>holding(q,r)).join("");
  const step1=items.length?`${heading("holds","01","保有・決済",items.length+"銘柄")}
    ${[...exits,...changes].map(q=>holding(q,r)).join("")}
    ${rest.length&&rest.every(q=>q.row?.alert_level==="OK")?`<details><summary>継続保有　${rest.length}銘柄</summary>${holdRows}</details>`:holdRows}`:'<div id="holds" class="noneHeld"><small>01</small> 保有株なし</div>';
  const step2=`<details id="etf"><summary><small>02</small> S&amp;P500 ETF　${r.step2.on?"ON":"OFF"} ・ ${n(m.park_weight*100)}%</summary>
    <p>代用キャッシュパーク　${esc(r.todos[1].summary)}</p>
    <div class="basis">${date(r.step2.date)} 時点 ・ 代用掛目 ${n(m.park_collat_haircut*100)}%</div></details>`;
  const step3=`${heading("plans","03","新規候補",order.length+"銘柄")}
    ${m.side==="LONG"?'<div class="guide">8:53〜8:57　前日終値より高い気配を確認</div>':""}
    ${quotePanel(state,today(),quotesOpen)}
    ${picks.map(showPlan).join("")||`<p class="empty">${paused?"新規の売買はありません。":esc(r.todos[2].summary)}</p>`}
    ${others.length?`<details class="other"><summary>その他の上位候補　${others.length}銘柄</summary></details>`:""}`;
  return `${r.target_date<today()||r.historical?'<p class="alert">過去の結果です。発注には使用できません。</p>':""}
    <div class="dashboard briefing">
    <section class="morning"><div class="dawn hero">
      <small>${date(r.target_date)}　寄付予定</small>
      <h1>${heroTitle}</h1>
      <a href="#decision"><b>${esc(m.mode)}　·　VIX ${n(m.vix)}</b><span>判定理由 ↓</span></a></div>
      <div class="jump">
      <a href="#holds" class="${exits.length?"danger":""}">決済予定<strong>${exits.length}</strong></a>
      <a href="#${changes.length?"changes":"holds"}" class="${changes.length?"amend":""}">SL変更<strong>${changes.length}</strong></a>
      <a href="#plans">おすすめ<strong>${picks.length}</strong></a></div></section>
    <div class="tasks">
      ${step1}
      ${urgent?'<p class="alert">証券口座で約定済みか確認してから記録してください。</p>':""}
      ${step2}
      ${step3}
      <section><h3><small>04</small> 大引け確認</h3>
        ${r.step4.map(p=>`<p>${esc(p.ticker)} ${esc(p.name)} ｜ 大失敗ライン ${n(p.d0_line)} ｜ 終値 ${n(p.close)}</p>`).join("")}
        <p>${esc(r.todos[3].summary)}</p></section>
    </div>
    <aside id="decision" class="overview ${paused&&!items.length?"quiet":""}">${clockPanel(r)}${reason(r)}</aside>
    <div id="market">${marketPanel(r)}
      <details><summary>判定の詳細・更新時刻</summary>
      <p>${esc(r.generated_at)}<br>${esc(m.macro6_ja)}<br>${esc(m.macro6)} ｜ VIX ${esc(m.vix_date)}</p>
      ${r.todos.map(t=>`<h3>${esc(t.title)}</h3><p>${esc(t.summary)}</p>${t.details.map(line=>`<p>${esc(line)}</p>`).join("")}`).join("")}
      </details></div>
    </div>`;
}

function chart(rows,keys,label) {
  if(!rows.length) return '<p>初回の記録を待っています。</p>';
  const dd=keys.length===1;
  let lo=Infinity,hi=-Infinity;
  for(const row of rows) for(const k of keys){lo=Math.min(lo,row[k]);hi=Math.max(hi,row[k]);}
  if(dd) hi=Math.max(0,hi);
  const x=i=>rows.length===1?158:8+i*300/(rows.length-1);
  const y=v=>hi===lo?60:108-(v-lo)*96/(hi-lo);
  const pts=key=>rows.map((p,i)=>x(i).toFixed(2)+","+y(p[key]).toFixed(2)).join(" ");
  const color=dd?"#c0475a":"#007561",id=dd?"ddShade":"assetShade";
  const series=keys.map((key,j)=>`<polyline points="${pts(key)}" fill="none" stroke="${j?"#bc7825":color}" stroke-width="${j?1.8:2.6}" stroke-linejoin="round" stroke-dasharray="${j?"5 4":"none"}"/>
    <circle cx="${x(rows.length-1)}" cy="${y(rows.at(-1)[key])}" r="${j?2:4}" fill="${j?"#bc7825":color}"/>`);
  return `<div class="trend"><div class="row"><h3>${label}</h3><small>${dd?"最大下落 "+n(lo)+"%":"最高 ¥"+n(hi)}</small></div>
    <svg role="img" aria-label="${label}" viewBox="0 0 316 120"><defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".19"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="M8 12H308 M8 60H308 M8 108H308" stroke="#e0e9e6" stroke-dasharray="3 3"/>
    <polygon points="8,114 ${pts(keys[0])} 308,114" fill="url(#${id})" opacity="${rows.length===1?0:1}"/>
    ${series.join("")}<line class="marker" x1="0" x2="0" y1="5" y2="114" stroke="#537875" stroke-dasharray="3 3" transform="translate(${x(rows.length-1)} 0)"/></svg>
    <div class="row basis">${date(rows[0].date)}<span>${rows.length===1?"初回記録":date(rows.at(-1).date)}</span></div></div>`;
}

export function graphs(h) {
  if(!h.length) return "<p>初回の記録を待っています。</p>";
  return `<div class="reading"><div class="row"><b></b><small>${h.length>1?"グラフをなぞって確認":"初回記録"}</small></div>
    <dl><div><dt>総資産</dt><dd></dd></div><div><dt>Peak</dt><dd></dd></div><div><dt>DD</dt><dd></dd></div></dl></div>`
    +chart(h,["equity","peak"],"総資産とPeak")+chart(h,["dd_pct"],"ドローダウン");
}
export function bindGraphs(h) {
  if(!h.length) return;
  const root=document.querySelector("#graphs"),last=h.length-1;
  const fields=root.querySelectorAll(".reading b,.reading dd");
  const charts=[...root.querySelectorAll("svg")];
  let index=-1;
  function select(i) {
    i=Math.max(0,Math.min(last,i));
    if(i===index) return;
    index=i;
    const p=h[i];
    const values=[p.date.replaceAll("-","/"),"¥"+n(p.equity),"¥"+n(p.peak),n(p.dd_pct)+"%"];
    fields.forEach((field,j)=>field.textContent=values[j]);
    for(const svg of charts) {
      for(const [j,line] of svg.querySelectorAll("polyline").entries()) {
        const point=line.points.getItem(i),dot=svg.querySelectorAll("circle")[j];
        dot.setAttribute("cx",point.x);
        dot.setAttribute("cy",point.y);
        svg.querySelector(".marker").setAttribute("transform","translate("+point.x+" 0)");
      }
      svg.setAttribute("aria-valuenow",i);
      svg.setAttribute("aria-valuetext",values.join("　"));
    }
  }
  for(const svg of charts) {
    if(!last) break;
    svg.setAttribute("tabindex","0");
    svg.setAttribute("role","slider");
    svg.setAttribute("aria-valuemin","0");
    svg.setAttribute("aria-valuemax",last);
    svg.onkeydown=e=>{
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
      e.preventDefault();
      select({ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:last}[e.key]);
    };
    svg.onpointerdown=e=>{svg.setPointerCapture(e.pointerId);svg.onpointermove(e)};
    svg.onpointermove=e=>{
      if(e.pointerType!=="mouse"&&!svg.hasPointerCapture(e.pointerId)) return;
      const box=svg.getBoundingClientRect();
      select(Math.round(((e.clientX-box.left)*316/box.width-8)*last/300));
    };
  }
  select(last);
}
function comparison({forward:f,executions:log}) {
  return `<section class="comparison"><div class="row"><h3>仮想運用の比較</h3><small>${n(f.days)}日分</small></div>
    <p>各 ¥${n(f.initial)} から開始 ・ 税引前<br>${f.days?date(f.signal)+" 終値時点":date(f.start)+" 以降の初回集計待ち"}</p>
    ${f.books.map(b=>`<div class="trade"><div class="row"><b>${esc(b.label)}</b><b>¥${n(b.equity)}　${signed(b.pct)}%</b></div>
    <p>最大DD ${n(b.dd)}% ・ 新規 ${n(b.fills)}件 ・ 決済 ${n(b.closed)}件<br>未成立 ${n(b.missed)}件 ・ 次回予定 ${n(b.orders)}件</p></div>`).join("")}
    <p class="meta">日足による試算です。実際の資産には加算されません。</p></section>
    <details class="executions"><summary>気配・未約定・約定の記録　${log.length}件</summary>
    <p>プラスは不利な価格差、マイナスは有利な価格差です。気配未入力の約定は比較対象外です。</p>
    ${[...log].reverse().map(e=>`<div class="trade"><b>${esc(e.name)}　${esc(e.type)}</b>
      <p>${esc(e.at)} ・ ${esc(e.ticker)}<br>気配 ${n(e.quote)}円　約定 ${n(e.price)}円　${n(e.qty)}株</p>
      ${e.slipPct==null?"":`気配との差 ${signed(e.slipPct)}%（${signed(e.cost)}円）`}</div>`).join("")}</details>`;
}
export function assets(state) {
  const {history:h,trades:t,report:r}=state,a=snapshot(state),b=r.assets;
  const total=t.reduce((s,p)=>s+p.realized_pnl,0), wins=t.filter(p=>p.realized_pnl>0).length;
  return `<div class="dashboard portfolio"><aside>
    <section class="wallet">
    <div class="balance"><small>現在総資産</small><strong>¥${n(a.equity)}</strong>
    <div>累計純損益 <b>${signed(a.net_profit)}円</b> <span>${signed(a.return_pct)}%</span></div>
    <dl>${metric("Peak","¥"+n(a.peak))}${metric("現在DD",n(a.dd_pct)+"%")}</dl></div>
    <div class="ops">${action("balance",0,"残高更新","primary")}${action("in",0,"入金")}${action("out",0,"出金")}</div></section>
    <section class="risk"><div class="row"><h3>資金管理</h3><small>${stale(state)?"前回の計算結果":"直近の判定"}</small></div>
    <dl>${metric("信用余力","¥"+n(b.remaining_power))}${metric("DDブレーキ","×"+n(b.brake_multiplier),b.brake_multiplier<1?"skip":"")}
    ${metric("実効リスク",n(b.effective_risk_pct)+"%")}${metric("保有評価額","¥"+n(b.holdings_value))}</dl>
    <p class="meta">入出金累計 ¥${n(a.cumulative_cashflow)} ・ 保有 ${a.holding_count}銘柄</p></section>
    ${comparison(state)}</aside><div class="work">
    <section class="growth"><div class="row"><h3>資産推移</h3><div class="switch">${[30,90,0].map(d=>`<button data-span="${d}" aria-pressed="${d===0}">${d?d+"日":"全期間"}</button>`).join("")}</div></div>
    <div id="graphs">${graphs(h)}</div></section>
    <details><summary>日別の記録　${h.length}日</summary>${[...h].reverse().map(p=>`<p>${date(p.date)}　${esc(p.mode)} ｜ VIX ${n(p.vix)}<br>¥${n(p.equity)} ｜ Peak ${n(p.peak)} ｜ DD ${n(p.dd_pct)}%<br>純損益 ${n(p.net_profit)}円 (${n(p.return_pct)}%) ｜ 入出金累計 ${n(p.cumulative_cashflow)}円 ｜ 保有 ${n(p.holding_count)}件</p>`).join("")}</details>
    <section class="ledger"><h3>決済履歴</h3>
    <dl>${metric("勝率",t.length?n(wins/t.length*100)+"%":"—")}${metric("実現損益",money(total))}</dl>
    <p class="meta">${t.length}件中 ${wins}勝 ・ 一部決済も1件 ・ 諸費用を除く</p>
    ${[...t].reverse().map(p=>`<div class="trade"><div class="row"><b>${esc(p.name)}</b>${money(p.realized_pnl)}</div>
      <p>${date(p.date)} ・ ${esc(p.ticker)} ・ ${esc(p.mode)} ${p.partial?"一部決済":""}</p>
      <div>買 ¥${n(p.buy_price)}　売 ¥${n(p.sell_price)}　${n(p.shares)}株</div></div>`).join("")||"<p>まだ決済の記録はありません。</p>"}</section>
    </div></div>`;
}
