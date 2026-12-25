// 朝の気配の一括記録。残高・保有・売買記録には触れない。reports/quote_log.json に追記だけする。
const DRAFT="morning-journal.quotes";
const esc=v=>String(v??"—").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const yen=x=>Number.isFinite(x)?x.toLocaleString("ja-JP",{maximumFractionDigits:2}):"—";
// 端末時刻を日本時間の文字列にする
const stamp=()=>new Date(Date.now()+9*3600000).toISOString().replace("Z","+09:00");
const flag=(at,target)=>at.slice(0,10)!==target?"other_day":at.slice(11,19)>="09:00:00"?"after_open":"";
const flagText={other_day:"対象日以外・集計外",after_open:"9時以降・集計外"};
const candidates=r=>r.historical?[]:r.step3.filter(c=>c.side==="LONG");
const history=(state,ticker)=>state.quotes.filter(q=>q.target===state.report.target_date&&q.ticker===ticker);

function load(state) {
  let d;
  try { d=JSON.parse(localStorage.getItem(DRAFT)); } catch {}
  const rows=d?.target===state.report.target_date?d.rows:{};
  // 保存済みの内容と同じ下書きは捨てる
  for(const [ticker,v] of Object.entries(rows)) if(history(state,ticker).some(q=>q.at===v.at)) delete rows[ticker];
  return rows;
}
function store(target,rows) {
  if(Object.keys(rows).length) localStorage.setItem(DRAFT,JSON.stringify({target,rows}));
  else localStorage.removeItem(DRAFT);
}
export const clearDraft=()=>localStorage.removeItem(DRAFT);

function note(state,ticker,draft) {
  const saved=history(state,ticker),last=saved.at(-1);
  const at=draft?.at??last?.at;
  if(!at) return "未入力";
  const label=draft?"未保存":last.quote==null?"取消を保存":"保存済";
  const changes=saved.length-(draft?0:1);
  const f=flag(at,state.report.target_date);
  return `${label} ${at.slice(11,16)}${changes>0?` ・ 上書き${changes}回`:""}${f?" ・ "+flagText[f]:""}`;
}
const move=(value,prev)=>value>0?`前日比 ${value>prev?"+":""}${(100*(value/prev-1)).toFixed(2)}%`:"";
const count=state=>candidates(state.report).filter(c=>history(state,c.ticker).at(-1)?.quote!=null).length;

export function quotePanel(state,today,open) {
  const list=candidates(state.report);
  if(!list.length) return "";
  const draft=load(state);
  return `<details class="quotes" id="quotes" ${open||Object.keys(draft).length?"open":""}>
    <summary>気配をまとめて記録　保存済 ${count(state)}/${list.length}</summary>
    ${state.report.target_date===today?"":'<p class="alert">対象日が今日ではありません。入力しても集計から外れます。</p>'}
    <p>8:53〜8:57に、★以外や前日終値以下の気配も入力。分からない銘柄は空欄のままにします。</p>
    <form id="quoteForm" novalidate>
    ${list.map(c=>{
      const value=draft[c.ticker]?.value??history(state,c.ticker).at(-1)?.quote??"";
      return `<label class="quoteRow"><span><b>${c.recommended?"★ ":""}${esc(c.name)}</b>
        <small>${esc(c.ticker)} ・ 前日 ${yen(c.prev_close)}円</small>
        <small class="quoteMove">${move(Number(value),c.prev_close)}</small>
        <small class="quoteNote">${note(state,c.ticker,draft[c.ticker])}</small></span>
        <input type="number" inputmode="decimal" enterkeyhint="next" step="any" min="0.01" data-quote="${esc(c.ticker)}" value="${esc(value)}" aria-label="${esc(c.name)}の気配（円）"></label>`;
    }).join("")}
    <p class="quoteProblem" role="alert"></p>
    <button class="primary">気配を保存</button></form></details>`;
}

// 入力のたびに時刻を付けて端末に下書き保存する（アプリ切り替えや再読込に備える）
export function typed(state,input) {
  const ticker=input.dataset.quote,draft=load(state);
  const c=candidates(state.report).find(c=>c.ticker===ticker);
  if(input.value===""&&!input.validity.badInput&&history(state,ticker).at(-1)?.quote==null) delete draft[ticker];
  else draft[ticker]={value:input.value,at:stamp()};
  store(state.report.target_date,draft);
  const row=input.closest("label");
  row.querySelector(".quoteNote").textContent=note(state,ticker,draft[ticker]);
  row.querySelector(".quoteMove").textContent=move(Number(input.value),c.prev_close);
}

// 保存する追記分を返す。空欄は未入力。保存済みの値を消した場合だけ取消（null）を残す。
export function entries(state,form) {
  const {report:r}=state,draft=load(state);
  return candidates(r).flatMap(c=>{
    const input=form.querySelector(`[data-quote="${CSS.escape(c.ticker)}"]`),d=draft[c.ticker];
    const quote=input.value===""?null:Number(input.value);
    if(input.validity.badInput||quote!=null&&!(quote>0&&Number.isFinite(quote)))
      throw Error(c.name+"の気配を確認してください。");
    if(!d) return [];
    return [{at:d.at,day:d.at.slice(0,10),target:r.target_date,signal:r.signal_date,ticker:c.ticker,name:c.name,
      star:!!c.recommended,prev_close:c.prev_close,quote,flag:flag(d.at,r.target_date)}];
  });
}
