const names={sp:"S&P500",nk:"日経平均",vix:"VIX"};
const fmt=v=>Number.isFinite(v)?v.toLocaleString("ja-JP",{maximumFractionDigits:2}):"—";
const shortDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)?s.slice(5).replace("-","/"):"—";
const valid=rows=>(rows||[]).filter(row=>Number.isFinite(row[4]));
const colors=["#bd4809","#3d65b6","#8650a1"];
const buttons=(options,value,attr)=>options.map(([k,v])=>
  `<button type="button" data-${attr}="${k}" aria-pressed="${k===value}">${v}</button>`).join("");

export function nextSchedule(now=new Date()) {
  const date=new Date(now);
  date.setUTCHours(7,0,0,0);
  if(date<=now) date.setUTCDate(date.getUTCDate()+1);
  while([0,6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate()+1);
  return date;
}
const stamp=date=>new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",month:"numeric",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(date);
export function clockPanel(r) {
  return `<section class="clock">
    <div class="row"><small>自動計算　平日 16:00（日本時間）</small><span id="jobState" role="status"></span></div>
    <div class="timings"><div>次回の開始予定<b id="nextTime">${stamp(nextSchedule())}</b></div>
    <div>表示中の計算結果<b>${stamp(new Date(r.generated_at))}</b></div></div>
    <p id="jobNote">開始時刻は混雑で遅れる場合があります。</p>
  </section>`;
}
export function showJob(job,report) {
  const label=document.querySelector("#jobState");
  if(!label) return;
  document.querySelector("#nextTime").textContent=stamp(nextSchedule());
  const running=job && job.status!=="completed";
  const failed=job && !running && job.conclusion!=="success";
  label.textContent=!job?"状況不明":running?(job.status==="in_progress"?"計算中":"開始待ち"):failed?"更新失敗":"計算完了";
  label.className=failed?"loss":running?"pending":"";
  const newer=job && new Date(job.created_at)>new Date(report.generated_at);
  document.querySelector("#jobNote").textContent=!job?"実行状況を取得できません。開始時刻は目安です。":
    running?"前回の結果を表示中です。完了後に「更新」を押してください。":
    failed?"前回の結果を表示中です。GitHub Actionsの実行履歴を確認してください。":
    newer?"新しい結果があります。上の「更新」で読み込んでください。":
    `${job.event==="workflow_dispatch"?"手動":"自動"}実行 ・ ${stamp(new Date(job.updated_at))} 完了。自動通知は平日16時以降、当日分のみです。`;
}

const notice=`<a class="credit" href="https://www.tradingview.com/" rel="noopener noreferrer" target="_blank">TradingView Lightweight Charts™<br>Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/</a>`;
const active=new Map();
let observer;

export function marketPanel(r) {
  if(!r.charts) return "<p>再計算後にチャートが表示されます。</p>";
  return `<section class="markets"><div class="row"><h3>相場チャート</h3><small>日足</small></div>
    <div class="switch indexTabs">${buttons(Object.entries(names),"sp","index")}</div>
    <div class="prices" data-index-key="sp"></div></section>`;
}
export function stockPanel(ticker,stop,r) {
  if(!r.charts?.[ticker]?.length || !/^[\w.-]+$/.test(ticker)) return "";
  return `<details class="stock"><summary>日足チャートを見る</summary>
    <div class="prices" data-index-key="${ticker}" data-stop="${Number.isFinite(stop)?stop:""}"></div></details>`;
}

function remove(el) {
  active.get(el)?.();
  active.delete(el);
}
export function clearCharts() {
  observer?.disconnect();
  for(const el of active.keys()) remove(el);
  document.body.classList.remove("chart-open");
}

async function draw(el,r) {
  remove(el);
  const loading=document.createElement("div");
  loading.className="chartLoading";
  loading.textContent="チャートを準備中…";
  el.replaceChildren(loading);
  try {
    const lib=await import("./lightweight-charts-5.4.0.mjs");
    if(loading.isConnected) mount(el,r,lib);
  } catch {
    if(!el.isConnected) return;
    const retry=document.createElement("button");
    retry.textContent="チャートを再読み込み";
    retry.onclick=()=>draw(el,r);
    el.replaceChildren(retry);
  }
}

function mount(el,r,{createChart,CandlestickSeries,LineSeries,CrosshairMode,ColorType,LineStyle}) {
  const ticker=el.dataset.indexKey, vix=ticker==="vix";
  const data=valid(r.charts[ticker]).filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row[0]) && (vix||row.slice(1,4).every(Number.isFinite)));
  if(!data.length) {el.textContent="データがありません。";return;}
  const last=data.length-1, current=data[last], previous=data[last-1];
  const diff=previous?100*(current[4]/previous[4]-1):null;
  const stop=parseFloat(el.dataset.stop);
  el.innerHTML=`<div class="fullEtf"></div><div class="row quote">
    <div><small class="assetLabel"></small> <strong>${fmt(current[4])}</strong>
      <span class="${diff<0?"down":"up"}">前日比 ${diff>0?"+":""}${fmt(diff)}%</span></div>
    <button type="button" class="expand">⛶ 全画面</button></div>
    <div class="row tools"><div class="switch">${buttons([20,60,120].map(d=>[d,d+"日"]),60,"period")}</div>
      <div class="scale"><button data-zoom="out" aria-label="縮小">−</button><button data-zoom="in" aria-label="拡大">＋</button><button data-zoom="reset">最新</button></div>
    </div>
    <output></output>
    <div class="canvas" tabindex="0" aria-label="日足チャート。左右矢印で日付を移動"></div>
    <div class="extent"></div>
    <div class="lines">${vix?"":colors.map((_,i)=>`<button data-ma="${i}" aria-pressed="true">${[5,20,200][i]}日線</button>`).join("")}
    ${Number.isFinite(stop)?`<b class="loss">SL ${fmt(stop)}</b>`:""}</div>
    <div class="hint"><span>横にドラッグで移動 ・ <em>ピンチで拡大縮小 ・ 長押しで価格</em><i>ホイールで拡大縮小 ・ 右軸で縦幅調整</i></span>
    ${vix?"":"<span>赤は陽線 ・ 緑は陰線</span>"}</div>${notice}`;
  const find=s=>el.querySelector(s);
  find(".fullEtf").textContent="S&P500 ETF　"+document.querySelector(".etfHead strong").textContent+"　"+
    document.querySelector(".etfTarget").textContent.trim();
  find(".assetLabel").textContent=names[ticker]||ticker;
  const panel=find(".canvas");
  const chart=createChart(panel,{
    autoSize:true,
    layout:{background:{type:ColorType.Solid,color:"#ffffff"},textColor:"#496264",fontSize:11,attributionLogo:true},
    grid:{vertLines:{color:"#ebf2f0"},horzLines:{color:"#deebe8"}},
    rightPriceScale:{borderVisible:false,scaleMargins:{top:.09,bottom:.09}},
    localization:{locale:"ja-JP",dateFormat:"yyyy/MM/dd"},
    timeScale:{borderColor:"#d3e2df",fixLeftEdge:true,fixRightEdge:true,minBarSpacing:1.3,
      lockVisibleTimeRangeOnResize:true,rightOffset:0},
    crosshair:{mode:CrosshairMode.Normal},
    handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},
    handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},
    kineticScroll:{touch:true,mouse:false}
  });
  const main=vix?chart.addSeries(LineSeries,{color:"#a24417",lineWidth:2}):
    chart.addSeries(CandlestickSeries,{upColor:"#c0442f",downColor:"#007766",borderVisible:false,
      wickUpColor:"#b43724",wickDownColor:"#006651"});
  main.setData(data.map(([time,open,high,low,close])=>vix?{time,value:close}:{time,open,high,low,close}));
  const averages=vix?[]:colors.map((color,i)=>{
    const line=chart.addSeries(LineSeries,{color,lineWidth:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
    line.setData(data.filter(row=>Number.isFinite(row[5+i])).map(row=>({time:row[0],value:row[5+i]})));
    return line;
  });
  if(Number.isFinite(stop)) main.createPriceLine({price:stop,color:"#a72029",lineWidth:1,lineStyle:LineStyle.Dashed,title:"SL"});
  const axis=chart.timeScale();
  let selected=last,period=Number(el.dataset.days)||60;
  function inspect(i) {
    selected=Math.max(0,Math.min(last,i));
    const [day,o,h,l,c,a,b,d]=data[selected];
    find("output").innerHTML=`<b>${day.slice(2).replaceAll("-","/")}　終 ${fmt(c)}</b>${vix?"":`<span>始 ${fmt(o)}　高 ${fmt(h)}　安 ${fmt(l)}</span>
      <div class="averages"><span>5日 ${fmt(a)}</span><span>20日 ${fmt(b)}</span><span>200日 ${fmt(d)}</span></div>`}`;
  }
  chart.subscribeCrosshairMove(e=>{
    const i=e.logical==null?last:Math.round(e.logical);
    if(i!==selected) inspect(i);
  });
  function range(from,to) {
    const width=Math.min(last,Math.max(5,to-from));
    const left=Math.max(0,Math.min(last-width,from));
    if(last) axis.setVisibleLogicalRange({from:left,to:left+width});
    else axis.fitContent();
  }
  function reset() {
    chart.priceScale("right").setAutoScale(true);
    range(last-period+1,last);
    chart.clearCrosshairPosition();
    inspect(last);
  }
  let previousRange="";
  axis.subscribeVisibleLogicalRangeChange(bounds=>{
    if(!bounds) return;
    const start=Math.min(last,Math.max(0,Math.ceil(bounds.from-.01)));
    const end=Math.max(0,Math.min(last,Math.floor(bounds.to+.01)));
    const count=end-start+1;
    if(previousRange===start+":"+end) return;
    previousRange=start+":"+end;
    find(".extent").textContent=`${data[start][0]} 〜 ${data[end][0]}　${count}営業日`;
    el.querySelectorAll("[data-period]").forEach(b=>b.setAttribute("aria-pressed",String(end===last&&Number(b.dataset.period)===count)));
  });
  el.querySelectorAll("[data-period]").forEach(btn=>btn.onclick=()=>{
    period=Number(btn.dataset.period);
    el.dataset.days=period;
    reset();
  });
  el.querySelectorAll("[data-zoom]").forEach(btn=>btn.onclick=()=>{
    const action=btn.dataset.zoom, bounds=axis.getVisibleLogicalRange();
    if(action==="reset"||!bounds) return reset();
    const center=(bounds.from+bounds.to)/2,delta=(bounds.to-bounds.from)*(action==="in"?.33:.75);
    range(center-delta,center+delta);
  });
  el.querySelectorAll("[data-ma]").forEach(btn=>btn.onclick=()=>{
    const visible=btn.getAttribute("aria-pressed")!=="true";
    averages[Number(btn.dataset.ma)].applyOptions({visible});
    btn.setAttribute("aria-pressed",String(visible));
  });
  panel.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const i=Math.max(0,Math.min(last,selected+(e.key==="ArrowLeft"?-1:1)));
    const bounds=axis.getVisibleLogicalRange();
    if(bounds && (i<bounds.from||i>bounds.to)) {
      const width=bounds.to-bounds.from;
      range(i-width/2,i+width/2);
    }
    chart.setCrosshairPosition(data[i][4],data[i][0],main);
    inspect(i);
  };
  const expand=find(".expand");
  function toggle() {
    const on=el.classList.toggle("expanded");
    document.body.classList.toggle("chart-open",on);
    expand.textContent=on?"× 閉じる":"⛶ 全画面";
    expand.setAttribute("aria-expanded",String(on));
    expand.focus({preventScroll:true});
  }
  expand.onclick=toggle;
  const escape=e=>{if(e.key==="Escape"&&el.classList.contains("expanded"))toggle()};
  document.addEventListener("keydown",escape);
  active.set(el,()=>{
    document.removeEventListener("keydown",escape);
    if(el.classList.contains("expanded")) toggle();
    chart.remove();
    el.replaceChildren();
  });
  reset();
}

export function bindCharts(r) {
  const market=document.querySelector(".markets .prices");
  function loadMarket(){
    observer?.disconnect();
    draw(market,r);
  }
  if(market) {
    observer=new IntersectionObserver(entries=>{
      if(market.isConnected && !market.hasChildNodes() && entries.some(e=>e.isIntersecting)) loadMarket();
    },{rootMargin:"280px"});
    observer.observe(market);
  }
  const tasks=document.querySelector(".tasks");
  tasks.addEventListener("toggle",({target:d})=>{
    if(!d.isConnected||!d.matches(".stock")) return;
    const el=d.querySelector(".prices");
    if(d.open) draw(el,r);
    else {remove(el);el.replaceChildren();}
  },true);
  document.querySelectorAll(".indexTabs button").forEach(b=>b.onclick=()=>{
    if(market.dataset.indexKey===b.dataset.index) return;
    document.querySelectorAll(".indexTabs button").forEach(t=>t.setAttribute("aria-pressed",String(t===b)));
    market.dataset.indexKey=b.dataset.index;
    loadMarket();
  });
}
