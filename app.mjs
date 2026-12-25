import {github,discover} from "./api.mjs?v=9";
import {seal,unlock} from "./vault.mjs?v=2";
import {stale,update,today} from "./journal.mjs";
import {home,assets,n,etfBar,graphs,bindGraphs,otherPlans} from "./view.mjs?v=10";
import {typed,entries,clearDraft} from "./quotes.mjs?v=1";
import {bindCharts,showJob,clearCharts} from "./market.mjs?v=9";

const $ = s=>document.querySelector(s);
const key="morning-journal.connection";
const login=$("#login"), dialog=$("dialog"), editor=$("#editor");
let state,api,tab="setup",pending,busy=false,connection,timer,requestTime=0;
let rendered,renderDay,toastTimer,jobSequence=0,quotesOpen=false;
const overview=()=>tab==="home"||tab==="market";
const offsets={home:0,assets:0};

let nextPoll=0;
async function checkJob(force=false) {
  clearTimeout(timer);
  const id=++jobSequence;
  if(!state || !overview() || document.hidden) return;
  if(renderDay!==today()) return render();
  if(!force && nextPoll>Date.now() && $("#jobState")?.textContent) {
    timer=setTimeout(checkJob,nextPoll-Date.now());
    return;
  }
  const job=await api.latestRun().catch(()=>null);
  if(id!==jobSequence || !overview()) return;
  const queued=Date.now()-requestTime<60000 && (!job || Date.parse(job.created_at)<requestTime-5000);
  showJob(queued?{status:"queued"}:job,state.report);
  const delay=queued || (job && job.status!=="completed")?15000:60000;
  nextPoll=Date.now()+delay;
  timer=setTimeout(checkJob,delay);
}
document.addEventListener("visibilitychange",()=>checkJob(true));

function message(text,ok=false,loading=false) {
  clearTimeout(toastTimer);
  const status=$("#status");
  status.hidden=!text;
  status.className=loading?"loading":ok?"ok":"error";
  $("#status span").textContent=text;
  $("#status button").hidden=loading;
  if(text && ok && !loading) toastTimer=setTimeout(()=>message(""),4800);
}
$("#status button").onclick=()=>message("");

function render(y=0) {
  document.body.classList.toggle("connected",Boolean(state));
  $("nav").hidden=$("#refresh").hidden=!state;
  $("#settings").hidden=tab!=="setup";
  $("#remember").hidden=tab!=="setup" || !state || !window.PublicKeyCredential || !!JSON.parse(localStorage.getItem(key)||"null")?.id;
  document.querySelectorAll("[data-tab]").forEach(el=>{
    el.classList.toggle("active",el.dataset.tab===tab);
    el.setAttribute("aria-current",el.dataset.tab===tab?"page":"false");
  });
  const view=$("#view");
  view.hidden=tab==="setup";
  if(!state) return;
  if(rendered!==state || renderDay!==today()) {
    renderDay=today();
    clearCharts();
    rendered=state;
    offsets.home=offsets.assets=0;
    view.innerHTML=`${etfBar(state)}
      ${stale(state)?'<p class="alert">再計算待ち。判定と余力は更新前の値です。<a href="#recalc">再計算へ</a></p>':""}
      <div id="daily"></div><div id="portfolio"></div>
      <section class="recalc" id="recalc"><button class="primary" id="run">今すぐ再計算</button>
      <label><input type="checkbox" id="notify"> Discordにも送る</label></section>`;
  }
  $("#daily").hidden=!overview();
  $("#portfolio").hidden=tab!=="assets";
  if(overview() && !$("#daily").childElementCount) {
    $("#daily").innerHTML=home(state,quotesOpen);
    quotesOpen=false;
    const other=$(".other");
    if(other) other.ontoggle=()=>{
      if(!other.open || !other.isConnected) return;
      other.insertAdjacentHTML("beforeend",otherPlans(state));
      other.ontoggle=null;
    };
    $(".held.change")?.setAttribute("id","changes");
    bindCharts(state.report);
  }
  if(tab==="assets"&&!$("#portfolio").childElementCount) {
    $("#portfolio").innerHTML=assets(state);
    bindGraphs(state.history);
  }
  checkJob();
  if(tab==="market") $("#market").scrollIntoView();
  else window.scrollTo(0,y);
}

async function task(fn,label="読み込み中…") {
  if(busy) return;
  busy=true;
  document.body.setAttribute("aria-busy","true");
  $("main").inert=$("nav").inert=$("#refresh").disabled=true;
  $(".skeleton").hidden=!!state;
  message(label,true,true);
  try { await fn(); }
  catch(err) {
    message(err.name==="NotAllowedError"?"端末認証を完了できませんでした。トークンでの利用は続けられます。":err instanceof TypeError?"通信できません。再読込して保存状況を確認してください。":err.message);
  } finally {
    busy=false;
    document.body.removeAttribute("aria-busy");
    $("main").inert=$("nav").inert=$("#refresh").disabled=false;
    $(".skeleton").hidden=true;
  }
}
async function connect(config,replace=false) {
  const next=github(config);
  const result=await next.read();
  if(replace) localStorage.removeItem(key);
  connection=config;
  api=next;
  state=result;
  login.reset();
  login.hidden=true;
  $("#replace").hidden=false;
  $("#unlock").hidden=true;
  $("#logout").hidden=false;
  tab="home";
  render();
  message(replace?"接続しました。設定からパスキーを登録できます。":"",true);
}
login.onsubmit=e=>{
  e.preventDefault();
  const token=login.elements.token.value.trim();
  task(async()=>connect(await discover(token),true),"ノートに接続中…");
};
$("#replace").onclick=()=>{
  $("#unlock").hidden=true;
  $("#replace").hidden=true;
  login.hidden=false;
  message("");
  login.elements.token.focus();
};
$("#saveKey").onclick=()=>task(async()=>{
  localStorage.setItem(key,await seal(connection));
  render();
  message("保存しました。次回から端末認証で開けます。",true);
},"パスキーを設定中…");
$("#unlock").onsubmit=e=>{
  e.preventDefault();
  const password=e.target.elements.phrase.value;
  e.target.reset();
  task(async()=>connect(await unlock(localStorage.getItem(key),password)));
};
$("#logout").onclick=()=>{
  localStorage.removeItem(key);
  clearDraft();
  login.reset();
  location.reload();
};
$("#refresh").onclick=()=>task(async()=>{
  const latest=await api.read(state);
  if(latest===state) {
    checkJob(true);
    message("最新の記録です。変更はありません。",true);
    return;
  }
  state=latest;
  render();
  message("最新の記録を読み込みました。",true);
},"最新の記録を取得中…");

document.addEventListener("click",e=>{
  const btn=e.target.closest("button");
  if(!btn || busy) return;
  const {tab:dest,op,i,span}=btn.dataset;
  if(dest) {
    if(tab==="home"||tab==="assets") offsets[tab]=window.scrollY;
    const y=dest===tab||dest==="home"?0:offsets[dest]||0;
    tab=dest;
    message("");
    render(y);
    return;
  }
  if(btn.classList.contains("tier")) {
    const on=btn.getAttribute("aria-pressed")!=="true";
    btn.closest(".ladder").querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b===btn&&on)));
  }
  if(span!=null) {
    document.querySelectorAll("[data-span]").forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));
    const h=state.history;
    const cutoff=Date.parse(h.at(-1)?.date)-(Number(span)-1)*86400000;
    const rows=Number(span)?h.filter(p=>Date.parse(p.date)>=cutoff):h;
    $("#graphs").innerHTML=graphs(rows);
    bindGraphs(rows);
  }
  if(btn.id==="run") {
    const notify=$("#notify").checked;
    task(async()=>{
      await api.run(notify);
      requestTime=Date.now();
      nextPoll=0;
      tab="home";
      render();
      message("再計算を依頼しました。完了後に「更新」を押してください。",true);
    },"再計算を依頼中…");
  }
  if(!op) return;
  const watch=["quote","miss"].includes(op);
  const entry=watch||op==="buy";
  const p=entry?state.report.step3[i]:["sell","partial"].includes(op)?state.account.positions[i]:null;
  pending={op,i:Number(i),watch,entry,p};
  editor.reset();
  $("#editTitle").textContent=btn.textContent;
  $("#editor p").textContent=p?p.ticker+" "+p.name+(entry?" ・ SL "+n(p.sl_price_tick):" ・ 保有 "+n(p.shares)+"株（残高は別途更新）"):"現在 ¥"+n(state.account.equity);
  $("#priceLabel span").textContent=watch?"気配値（円）":p?"実際の約定価格（円）":op==="balance"?"更新後の総資産（円）":btn.textContent+"額（円）";
  $("#benchmark").hidden=!p||watch;
  $("#qtyLabel").hidden=!["buy","partial","miss"].includes(op);
  $("#qtyLabel").firstChild.textContent=op==="miss"?"未約定株数":"約定株数";
  const last=entry&&state.executions.findLast(e=>e.day===today()&&e.ticker===p.ticker&&e.op==="quote");
  if(last&&op==="buy") editor.elements.benchmark.value=last.quote;
  if(last&&op==="miss") editor.elements.price.value=last.quote;
  editor.elements.qty.required=!$("#qtyLabel").hidden;
  editor.elements.qty.step=op==="buy"?100:1;
  editor.elements.qty.min=editor.elements.qty.step;
  setReview(false);
  dialog.showModal();
  editor.elements.price.focus();
});

document.addEventListener("input",e=>{
  if(e.target.dataset.quote) typed(state,e.target);
});
document.addEventListener("keydown",e=>{
  if(e.key!=="Enter"||!e.target.dataset.quote) return;
  e.preventDefault();
  const inputs=[...document.querySelectorAll("[data-quote]")];
  (inputs[inputs.indexOf(e.target)+1]??$("#quoteForm button")).focus();
});
document.addEventListener("submit",e=>{
  if(e.target.id!=="quoteForm") return;
  e.preventDefault();
  if(busy) return;
  const problem=e.target.querySelector(".quoteProblem");
  let added;
  try { added=entries(state,e.target); }
  catch(err) { problem.textContent=err.message;return; }
  problem.textContent=added.length?"":"新しく入力した気配はありません。";
  if(!added.length) return;
  const {report,...records}=state;
  const draft={...structuredClone(records),report};
  draft.quotes.push(...added);
  const y=window.scrollY;
  task(async()=>{
    await api.save(draft,["quotes"]);
    state=draft;
    quotesOpen=true;
    render(y);
    const late=added.filter(q=>q.flag).length;
    message(`気配を${added.length}件保存しました。${late?`うち${late}件は集計外です。`:""}`,true);
  },"気配を保存中…");
});

function setReview(review) {
  $("#problem").textContent="";
  $("#entryFields").hidden=review;
  $("#review").hidden=!review;
  $("#cancel").textContent=review?"修正":"キャンセル";
  $("#editor .primary").textContent=review?"この内容で保存":"内容を確認";
  if(!review) pending.draft=null;
}
$("#cancel").onclick=()=>{
  if(!pending.draft) return dialog.close();
  setReview(false);
  editor.elements.price.focus();
};
editor.onsubmit=e=>{
  e.preventDefault();
  if(busy) return;
  const {op,i,watch,entry,p}=pending;
  if(!pending.draft) {
    const price=editor.elements.price.valueAsNumber, qty=editor.elements.qty.valueAsNumber;
    const {report,...records}=state;
    const draft={...structuredClone(records),report};
    try {
      if(watch && today()!==report.target_date) throw Error("対象日を確認してください。");
      pending.changed=watch?[]:update(draft,op,i,price,qty);
    }
    catch(err) { $("#problem").textContent=err.message;return; }
    pending.draft=draft;
    pending.day=today();
    const shares=op==="sell"?state.account.positions[i].shares:qty;
    let summary=(watch?"気配 ":"")+(Number.isFinite(shares)?`¥${n(price)} × ${n(shares)}株`:`¥${n(price)}`);
    if(op==="sell"||op==="partial") summary+=`\n実現損益　${n(draft.trades.at(-1).realized_pnl)}円\n残り　${op==="sell"?0:n(draft.account.positions[i].shares)}株`;
    else if(op==="buy") summary+=`\n登録額　¥${n(price*qty)}`;
    else if(!watch) summary+=`\n保存後の総資産　¥${n(draft.account.equity)}`;
    if(p) {
      const quote=watch?price:editor.elements.benchmark.valueAsNumber||null;
      const delta=quote&&!watch?(price-quote)*(p.side==="SHORT"?-1:1)*(entry?1:-1):null;
      const cost=delta==null?null:delta*shares;
      const at=new Date().toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"});
      draft.executions.push({at,day:today(),op,type:$("#editTitle").textContent,ticker:p.ticker,name:p.name,
        side:p.side,quote,price:watch?null:price,qty:Number.isFinite(shares)?shares:null,
        cost,slipPct:delta==null?null:100*delta/quote,signal:report.signal_date});
      pending.changed.push("executions");
      if(watch) summary+="\n記録のみ・保有と残高は変わりません";
      if(cost!=null) summary+="\n気配との差 "+n(cost)+"円（＋は不利）";
    }
    $("#review").textContent=summary;
    setReview(true);
    document.activeElement.blur();
    return;
  }
  if(pending.day!==today()) {
    setReview(false);
    $("#problem").textContent="日付が変わりました。記録日と入力内容を再確認してください。";
    return;
  }
  const {draft,changed}=pending;
  dialog.close();
  pending=null;
  task(async()=>{
    await api.save(draft,changed);
    state=draft;
    render();
    message("保存しました。",true);
  },"記録を保存中…");
};
dialog.addEventListener("close",()=>editor.reset());
window.addEventListener("storage",e=>{if(e.key===key || !e.key) location.reload()});
if(localStorage.getItem(key)) {
  let device=false;
  try { device=!!JSON.parse(localStorage.getItem(key)).id; } catch {}
  $("#legacy").hidden=device;
  $("#unlock").elements.phrase.disabled=device;
  $("#unlock button").textContent=device?"端末認証で開く":"合言葉で開く";
  $("#replace").hidden=false;
  login.hidden=true;
  $("#unlock").hidden=false;
  $("#logout").hidden=false;
}
if("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.mjs",{scope:"./"});
