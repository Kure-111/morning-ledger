import {github,discover} from "./api.mjs?v=4";
import {seal,unlock} from "./vault.mjs?v=2";
import {stale,update} from "./journal.mjs";
import {home,assets,n,etfBar} from "./view.mjs?v=5";
import {bindCharts,showJob,clearCharts} from "./market.mjs?v=5";

const $ = s=>document.querySelector(s);
const key="morning-journal.connection";
const login=$("#login"), dialog=$("dialog"), editor=$("#editor");
let state, api, tab="setup", pending, busy=false, connection, timer, requestTime=0;

async function checkJob() {
  clearTimeout(timer);
  if(!state || tab!=="home" || document.hidden) return;
  const source=api;
  const job=await source.latestRun().catch(()=>null);
  if(source!==api || tab!=="home") return;
  const queued=Date.now()-requestTime<60000 && (!job || Date.parse(job.created_at)<requestTime-5000);
  showJob(queued?{status:"queued"}:job,state.report);
  timer=setTimeout(checkJob,queued || (job && job.status!=="completed")?15000:60000);
}
document.addEventListener("visibilitychange",checkJob);

function message(text,ok=false) {
  $("#status").textContent=text;
  $("#status").className=ok?"ok":"";
}
function render() {
  clearCharts();
  document.body.classList.toggle("connected",Boolean(state));
  $("nav").hidden=$("#refresh").hidden=!state;
  $("#settings").hidden=tab!=="setup";
  $("#remember").hidden=tab!=="setup" || !state || !window.PublicKeyCredential || !!JSON.parse(localStorage.getItem(key)||"null")?.id;
  document.querySelectorAll("[data-tab]").forEach(el=>el.classList.toggle("active",el.dataset.tab===tab));
  $("#view").innerHTML=tab==="setup"?"":`${stale(state)?'<p class="alert">記録更新済み。判定・余力・候補は前回分です。再計算後に再読込してください。</p>':""}
    ${etfBar(state)}
    ${tab==="home"?home(state):assets(state)}
    <section class="recalc"><button class="primary" id="run">今すぐ再計算</button>
    <label><input type="checkbox" id="notify"> Discordにも送る</label></section>`;
  if(tab==="home") bindCharts(state.report);
  checkJob();
  window.scrollTo(0,0);
}
async function task(fn) {
  if (busy) return;
  busy=true;
  document.querySelectorAll("button").forEach(b=>b.disabled=true);
  message("通信中…",true);
  try { await fn(); }
  catch(err) {
    message(err.name==="NotAllowedError"?"端末認証を完了できませんでした。トークンでの利用は続けられます。":err instanceof TypeError?"通信できません。再読込して保存状況を確認してください。":err.message);
    window.scrollTo(0,0);
  } finally {
    busy=false;
    document.querySelectorAll("button").forEach(b=>b.disabled=false);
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
    if(tab==="setup") tab="home";
    message(replace?"接続しました。次回も使うには「設定」でパスキーを登録できます。":"",true);
    render();
}
login.onsubmit=e=>{
  e.preventDefault();
  const token=login.elements.token.value.trim();
  task(async()=>connect(await discover(token),true));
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
});
$("#unlock").onsubmit=e=>{
  e.preventDefault();
  const password=e.target.elements.phrase.value;
  e.target.reset();
  task(async()=>connect(await unlock(localStorage.getItem(key),password)));
};
$("#logout").onclick=()=>{
  localStorage.removeItem(key);
  login.reset();
  location.reload();
};
$("#refresh").onclick=()=>task(async()=>{
  state=await api.read();
  message("");
  render();
});
$("#cancel").onclick=()=>dialog.close();
document.addEventListener("click",e=>{
  const btn=e.target.closest("button");
  if(!btn || busy) return;
  const {tab:dest,op,i}=btn.dataset;
  if(dest) {
    tab=dest;
    message("");
    render();
  }
  if(btn.id==="run") {
    const notify=$("#notify").checked;
    task(async()=>{
      await api.run(notify);
      requestTime=Date.now();
      checkJob();
      message("再計算を依頼しました。完了後に再読込してください。",true);
      window.scrollTo(0,0);
    });
  }
  if(!op) return;
  pending={op,i:Number(i)};
  const p=op==="buy"?state.report.step3[i]:["sell","partial"].includes(op)?state.account.positions[i]:null;
  editor.reset();
  $("dialog h2").textContent=btn.textContent;
  $("dialog p").textContent=p?p.ticker+" "+p.name+(op==="buy"?" ・ SL "+n(p.sl_price_tick):" ・ 保有 "+p.shares+"株（残高は別途更新）"):"現在 ¥"+n(state.account.equity);
  $("#priceLabel span").textContent=p?"実際の約定価格（円）":op==="balance"?"更新後の総資産（円）":btn.textContent+"額（円）";
  $("#qtyLabel").hidden=!["buy","partial"].includes(op);
  editor.elements.qty.required=!$("#qtyLabel").hidden;
  editor.elements.qty.step=op==="buy"?100:1;
  editor.elements.qty.min=editor.elements.qty.step;
  dialog.showModal();
  editor.elements.price.focus();
});
editor.onsubmit=e=>{
  e.preventDefault();
  const {op,i}=pending;
  const price=editor.elements.price.valueAsNumber, qty=editor.elements.qty.valueAsNumber;
  const draft=structuredClone(state);
  let changed;
  try { changed=update(draft,op,i,price,qty); }
  catch(err) { alert(err.message);return; }
  if(!confirm($("dialog h2").textContent+" ｜ "+$("dialog p").textContent+"\n¥"+n(price)+(qty?" × "+qty+"株":"")+"\nこの内容で記録しますか？")) return;
  dialog.close();
  task(async()=>{
    await api.save(draft,changed);
    state=draft;
    message("保存しました。",true);
    render();
  });
};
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
