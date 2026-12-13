const names={sp:"S&P500",nk:"日経平均",vix:"VIX"};
const fmt=v=>Number.isFinite(v)?v.toLocaleString("ja-JP",{maximumFractionDigits:2}):"—";
const shortDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)?s.slice(5).replace("-","/"):"—";
const valid=rows=>(rows||[]).filter(row=>Number.isFinite(row[4]));
const colors=["#bd4809","#3d65b6","#8650a1"];
const buttons=(options,value,attr)=>options.map(([k,v])=>
  `<button type="button" data-${attr}="${k}" aria-pressed="${k===value}">${v}</button>`).join("");

export function nextSchedule(now=new Date()) {
  const date=new Date(now);
  date.setUTCHours(8,15,0,0);
  if(date<=now) date.setUTCDate(date.getUTCDate()+1);
  while([0,6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate()+1);
  return date;
}
const stamp=date=>new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",month:"numeric",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(date);
export function clockPanel(r) {
  return `<section class="clock">
    <div class="row"><small>自動計算　平日 17:15（日本時間）</small><span id="jobState" role="status"></span></div>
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
    `${job.event==="schedule"?"自動":"手動"}実行 ・ ${stamp(new Date(job.updated_at))} 完了。次回の開始は前後する場合があります。`;
}

function plot(rows,period,vix,stop) {
  const data=valid(rows).slice(-period);
  if(!data.length) return "<p>この期間のデータはありません。</p>";
  const current=data.at(-1),change=current[4]-data[0][4];
  const values=data.flatMap(row=>row.slice(1).filter(Number.isFinite));
  const low=Math.min(...values), high=Math.max(...values), margin=(high-low)*.07 || 1;
  const min=low-margin,max=high+margin;
  const width=406, dx=width/data.length;
  const x=i=>5+(i+.5)*dx, y=v=>10+190*(max-v)/(max-min);
  const points=index=>data.map((row,i)=>Number.isFinite(row[index])?
    `${i && Number.isFinite(data[i-1][index])?"L":"M"}${x(i).toFixed(2)},${y(row[index]).toFixed(2)}`:"").join("");
  const line=(index,color,w)=>`<path d="${points(index)}" stroke="${color}" fill="none" stroke-width="${w}" stroke-linejoin="round"/>`;
  const grid=Array.from({length:5},(_,i)=>{
    const v=max-(max-min)*i/4;
    return `<path d="M4 ${y(v)}H412" stroke="#e8e3da"/><text x="480" y="${y(v)+4}" text-anchor="end">${fmt(Math.round(v*10)/10)}</text>`;
  }).join("");
  const candles=data.map(([,o,h,l,c],i)=>{
    if(![o,h,l,c].every(Number.isFinite)) return "";
    const color=c>=o?"#b8422b":"#007766",w=Math.max(1,dx*.65);
    return `<path d="M${x(i)} ${y(h)}V${y(l)}" stroke="${color}" stroke-width="1.2"/><rect x="${x(i)-w/2}" y="${y(Math.max(o,c))}" width="${w}" height="${Math.max(1,Math.abs(y(c)-y(o)))}" fill="${color}"/>`;
  }).join("");
  const visibleStop=Number.isFinite(stop)&&stop>=min&&stop<=max;
  return `<div class="row quote"><div><strong>${fmt(current[4])}</strong> <span class="${change<0?"down":"up"}">${change>=0?"+":""}${fmt(change/data[0][4]*100)}%（期間）</span></div>
    <div class="switch">${buttons([20,60,120].map(d=>[d,d+"日"]),period,"period")}</div></div>
    <svg class="plot" viewBox="0 0 486 227" role="img" aria-label="${vix?"VIX終値":"日足と移動平均線"}・${data.length}営業日">
    ${grid}${vix?line(4,"#a24417",2.4):candles+colors.map((c,i)=>line(i+5,c,1.9)).join("")}
    ${visibleStop?`<path d="M5 ${y(stop)}H411" stroke="#b21d29" stroke-dasharray="5 3"/>`:""}
    <line class="cursor" x1="${x(data.length-1)}" x2="${x(data.length-1)}" y1="8" y2="201" stroke="#32251f" stroke-dasharray="2 3"/>
    ${[0,.5,1].map(f=>`<text x="${5+width*f}" y="220" text-anchor="${f===0?"start":f===1?"end":"middle"}">${shortDate(data[Math.round((data.length-1)*f)][0])}</text>`).join("")}
    </svg>
    <input class="scrub" type="range" aria-label="表示する営業日" min="0" max="${data.length-1}" value="${data.length-1}">
    <output>${details(current,vix)}</output>
    ${vix?"":`<div class="key">赤は陽線 ・ 緑は陰線${visibleStop?" ・ 破線はSL "+fmt(stop):""}</div>`}`;
}

function details([date,o,h,l,c,a,b,d],vix) {
  return `<b>${shortDate(date)}　終値 ${fmt(c)}</b>${vix?"":`<div>始 ${fmt(o)}　高 ${fmt(h)}　安 ${fmt(l)}</div>
    <div class="averages"><span>5日 ${fmt(a)}</span><span>20日 ${fmt(b)}</span><span>200日 ${fmt(d)}</span></div>`}`;
}

export function marketPanel(r) {
  if(!r.charts) return "<p>再計算後にチャートが表示されます。</p>";
  return `<section class="markets"><div class="row"><h3>相場チャート</h3><small>日足</small></div>
    <div class="switch indexTabs">${buttons(Object.entries(names),"sp","index")}</div>
    <div class="prices" data-index-key="sp" data-days="60">${plot(r.charts.sp,60,false)}</div></section>`;
}
export function stockPanel(ticker,stop,r) {
  if(!r.charts?.[ticker]?.length || !/^[\w.-]+$/.test(ticker)) return "";
  return `<details class="stock"><summary>日足チャートを見る</summary>
    <div class="prices" data-index-key="${ticker}" data-days="60" data-stop="${Number.isFinite(stop)?stop:""}"></div></details>`;
}

export function bindCharts(r) {
  function draw(el) {
    const key=el.dataset.indexKey;
    el.innerHTML=plot(r.charts[key],Number(el.dataset.days),key==="vix",parseFloat(el.dataset.stop));
  }
  document.querySelectorAll(".stock").forEach(d=>d.ontoggle=()=>{
    if(d.open&&!d.querySelector("svg")) draw(d.querySelector(".prices"));
  });
  document.querySelectorAll(".indexTabs button").forEach(b=>b.onclick=()=>{
    const panel=b.closest(".markets"), el=panel.querySelector(".prices");
    panel.querySelectorAll(".indexTabs button").forEach(t=>t.setAttribute("aria-pressed",String(t===b)));
    el.dataset.indexKey=b.dataset.index;
    draw(el);
  });
  document.querySelectorAll(".prices").forEach(el=>{
    el.onclick=e=>{
      const period=e.target.dataset.period;
      if(period){ el.dataset.days=period; draw(el); }
    };
    function inspect(i) {
      const key=el.dataset.indexKey, data=valid(r.charts[key]).slice(-Number(el.dataset.days));
      const index=Math.min(data.length-1,Math.max(0,i));
      const marker=el.querySelector(".cursor"), x=5+(index+.5)*406/data.length;
      marker.setAttribute("x1",x);
      marker.setAttribute("x2",x);
      el.querySelector("output").innerHTML=details(data[index],key==="vix");
      el.querySelector(".scrub").value=index;
    }
    el.oninput=e=>inspect(Number(e.target.value));
    el.onpointermove=el.onpointerdown=e=>{
      const svg=e.target.closest(".plot");
      if(!svg) return;
      const box=svg.getBoundingClientRect();
      inspect(Math.floor(((e.clientX-box.left)*486/box.width-5)/406*(1+Number(el.querySelector(".scrub").max))));
    };
  });
}
