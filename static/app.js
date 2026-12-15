"use strict";
const $=id=>document.getElementById(id);
let network="mainnet";
let currentPage="home";
let blockWorkchain=-1;
let accountTab="overview";
const esc=value=>String(value??"—").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const short=(value,start=12,end=8)=>{const s=String(value??"—");return s.length>start+end+1?s.slice(0,start)+"…"+s.slice(-end):s};
const number=value=>value===undefined||value===null||value===""?"—":Number(value).toLocaleString("en-US",{maximumFractionDigits:2});
const money=value=>value===undefined||value===null?"—":Number(value).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:Number(value)<1?6:2});
const nanoTon=value=>{try{const n=BigInt(String(value));const negative=n<0n;const absolute=negative?-n:n;const whole=absolute/1000000000n;const fraction=(absolute%1000000000n).toString().padStart(9,"0").replace(/0+$/,"");return(negative?"-":"")+whole.toString()+(fraction?"."+fraction:"")}catch{return number(value)}};
const tokenAmount=(value,decimals)=>{try{const d=Math.max(0,Math.min(18,Number(decimals)||0));const n=BigInt(String(value));const unit=10n**BigInt(d);const whole=n/unit;const fraction=(n%unit).toString().padStart(d,"0").replace(/0+$/,"");return whole.toString()+(fraction?"."+fraction:"")}catch{return value??"—"}};
const date=value=>{if(!value)return"—";const d=typeof value==="number"||/^\d{9,13}$/.test(String(value))?new Date(Number(value)*1000):new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleString()};
const rows=(data,...keys)=>{if(Array.isArray(data))return data;if(data&&typeof data==="object"){for(const k of [...keys,"blocks","transactions","jetton_masters","jetton_wallets","nft_collections","nft_items","items","cycles","elections","dns_records","accounts","result","data"])if(Array.isArray(data[k]))return data[k]}return[]};
const first=data=>Array.isArray(data)?data[0]||{}:data&&typeof data==="object"?(data.accounts?.[0]||data.transactions?.[0]||data.blocks?.[0]||data.data?.[0]||data):{};
const stateKey=key=>"tons_"+key;
const readStore=(key,fallback=[])=>{try{const v=JSON.parse(localStorage.getItem(stateKey(key))||"null");return v??fallback}catch{return fallback}};
const writeStore=(key,value)=>localStorage.setItem(stateKey(key),JSON.stringify(value));
async function api(path){const url=path+(path.includes("?")?"&":"?")+"network="+encodeURIComponent(network);const response=await fetch(url,{headers:{Accept:"application/json"}});const data=await response.json().catch(()=>({detail:"The API returned an unreadable response."}));if(!response.ok)throw Error(data.detail||"Request failed ("+response.status+")");return data}
function toast(message){$("toast").textContent=message;$("toast").classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>$("toast").classList.remove("show"),2600)}
function pageHead(kicker,title,description="",right=""){return'<div class="page-top"><div><div class="eyebrow">'+esc(kicker)+'</div><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':"")+'</div>'+(right?'<div class="toolbar">'+right+'</div>':"")+'</div>'}
function panelHead(kicker,title,right=""){return'<div class="panel-head"><div><div class="eyebrow">'+esc(kicker)+'</div><h3>'+esc(title)+'</h3></div>'+(right||"")+'</div>'}
function metric(label,value,detail,cls=""){return'<article class="metric '+cls+'"><label>'+esc(label)+'</label><strong>'+value+'</strong><small>'+esc(detail)+'</small></article>'}
function marketCard(label,value,detail,cls=""){return'<article class="market-item"><label>'+esc(label)+'</label><strong>'+value+'</strong><small class="'+cls+'">'+esc(detail)+'</small></article>'}
function table(headers,data,render){if(!data.length)return'<div class="empty">No records were returned by the selected data provider.</div>';return'<div class="data-table-wrap"><table class="data-table"><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+data.map(render).join("")+'</tbody></table></div>'}
function jsonBox(data){return'<div class="json-box"><pre>'+esc(JSON.stringify(data,null,2))+'</pre></div>'}

function humanLabel(key){
 return String(key).replace(/_/g," ").replace(/\b[a-z]/g,c=>c.toUpperCase());
}
function detailValue(key,value,kind){
 if(value===null||value===undefined||value==="")return "—";
 const k=String(key).toLowerCase();
 if(/(utime|timestamp|created_at|updated_at|start_time|end_time|generation_time|auction_end|now)$/.test(k))return date(value);
 if(kind==="account"&&(k==="balance"||k==="balance_nanotons"))return nanoTon(value)+" TON";
 if((k==="total_fees"||k==="fee")&&kind==="transaction")return nanoTon(value)+" TON";
 if(typeof value==="boolean")return value?"Yes":"No";
 if(typeof value==="object")return Array.isArray(value)?value.length+" records":Object.keys(value).length+" fields";
 return String(value);
}
function recordDetail(data,kind){
 const record=first(data);
 if(!record||typeof record!=="object"||!Object.keys(record).length)return jsonBox(data);
 const presets={
  account:["address","balance","status","account_state","last_transaction_lt","last_transaction_now","code_hash","data_hash"],
  transaction:["hash","transaction_hash","account","lt","now","utime","total_fees","orig_status","end_status","aborted","compute_exit_code"],
  block:["seqno","workchain","shard","tx_count","transactions_count","gen_utime","root_hash","file_hash"],
  domain:["domain","address","owner","wallet","site","record"],
  trace:["trace_id","transaction_count","transactions","state","status"]
 };
 const selected=presets[kind]||Object.keys(record).slice(0,8);
 const primary=selected.filter(k=>record[k]!==undefined&&record[k]!==null&&typeof record[k]!=="object");
 const primaryHtml=primary.map(k=>'<article class="record-stat"><span>'+esc(humanLabel(k))+'</span><b>'+esc(detailValue(k,record[k],kind))+'</b></article>').join("");
 const excluded=new Set(primary);
 const fields=Object.entries(record).filter(([k,v])=>!excluded.has(k)&&v!==undefined&&v!==null&&typeof v!=="object").slice(0,28);
 const fieldHtml=fields.map(([k,v])=>'<div class="detail-field"><span>'+esc(humanLabel(k))+'</span><b>'+esc(detailValue(k,v,kind))+'</b></div>').join("");
 const nested=Object.entries(record).filter(([,v])=>v!==null&&typeof v==="object").slice(0,14);
 const nestedHtml=nested.map(([k,v])=>'<div class="detail-field"><span>'+esc(humanLabel(k))+'</span><b>'+esc(detailValue(k,v,kind))+'</b></div>').join("");
 return '<div class="record-view"><div class="record-stats">'+(primaryHtml||'<article class="record-stat"><span>RECORD</span><b>Indexed data</b></article>')+'</div>'+(fieldHtml||nestedHtml?'<section class="record-fields">'+fieldHtml+nestedHtml+'</section>':"")+'<details class="raw-data"><summary>RAW PROVIDER RESPONSE</summary>'+jsonBox(data)+'</details></div>';
}
function traceRows(data){
 const items=rows(data,"traces","transactions");
 if(!items.length)return recordDetail(data,"trace");
 return table(["TRANSACTION","ACCOUNT","LT","STATUS","TIME"],items,x=>'<tr><td class="mono clickable" data-open-tx="'+esc(x.transaction_hash||x.hash||"")+'">'+esc(short(x.transaction_hash||x.hash,15,7))+'</td><td class="mono clickable" data-open-account="'+esc(x.account||"")+'">'+esc(short(x.account,12,6))+'</td><td>'+esc(number(x.lt))+'</td><td>'+esc(x.end_status??x.status??"—")+'</td><td>'+esc(date(x.now??x.utime))+'</td></tr>');
}

function loading(text="Loading on-chain data"){return'<div class="loading">'+esc(text)+'</div>'}
function errorBox(error){return'<div class="empty">'+esc(error?.message||"Unable to load data.")+'</div>'}
function recordAddress(x){return x.address||x.account||x.owner_address||x.jetton_master_address||x.master||"—"}
function blockRows(data){const items=rows(data,"blocks");return table(["BLOCK","WORKCHAIN","SHARD","TRANSACTIONS","GENERATED"],items,b=>'<tr><td class="mono clickable" data-open-block="'+esc(b.seqno)+'">'+esc(number(b.seqno))+'</td><td>'+esc(b.workchain??"—")+'</td><td class="mono">'+esc(b.shard??"—")+'</td><td>'+esc(number(b.tx_count??b.transactions_count??b.transactions))+'</td><td>'+esc(date(b.gen_utime??b.utime))+'</td></tr>')}
function transactionRows(data){const items=rows(data,"transactions");return table(["TRANSACTION HASH","ACCOUNT","LT","FEE","TIME"],items,t=>'<tr><td class="mono clickable" data-open-tx="'+esc(t.hash||t.transaction_hash||"")+'">'+esc(short(t.hash||t.transaction_hash,15,7))+'</td><td class="mono clickable" data-open-account="'+esc(t.account||"")+'">'+esc(short(t.account,10,6))+'</td><td>'+esc(number(t.lt))+'</td><td>'+esc(t.total_fees==null?"—":nanoTon(t.total_fees)+" TON")+'</td><td>'+esc(date(t.now??t.utime))+'</td></tr>')}
function activityRows(data){
 const items=rows(data,"transactions");
 return items.slice(0,12).map(t=>{
  const hash=t.hash||t.transaction_hash||"";
  const source=t.in_msg?.source||t.source||t.account||"";
  const destination=t.in_msg?.destination||t.destination||t.out_msgs?.[0]?.destination||"";
  const rawAmount=t.in_msg?.value??t.value??null;
  const amount=rawAmount===null?"—":nanoTon(rawAmount)+" TON";
  const when=date(t.now??t.utime);
  return '<article class="classic-tx-row"><span class="tx-direction">↙</span><div class="classic-tx-main"><div><b class="clickable" data-open-account="'+esc(source)+'">'+esc(short(source,13,6))+'</b><span class="tx-arrow">→</span><b class="clickable" data-open-account="'+esc(destination)+'">'+esc(short(destination,13,6))+'</b></div><small class="clickable" data-open-tx="'+esc(hash)+'">'+esc(short(hash,15,8))+' · '+esc(when)+'</small></div><strong class="classic-tx-amount">'+esc(amount)+'</strong></article>';
 }).join("")||'<div class="empty">No recent transactions returned.</div>';
}
function coinPriceChange(v){if(v===undefined||v===null)return{label:"Not available",cls:""};return{label:(Number(v)>0?"+":"")+Number(v).toFixed(2)+"% · 24h",cls:Number(v)>=0?"positive":"negative"}}
function svgLine(values){const vals=values.map(Number).filter(Number.isFinite);if(vals.length<2)return'<div class="empty">Market history is not available for this range.</div>';const lo=Math.min(...vals),hi=Math.max(...vals),range=hi-lo||1;const pts=vals.map((v,i)=>[i/(vals.length-1)*700,155-(v-lo)/range*135]);const d=pts.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");return'<svg class="chart" viewBox="0 0 700 180" role="img" aria-label="Market price history chart"><defs><linearGradient id="tonFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#56c9df" stop-opacity=".3"/><stop offset="1" stop-color="#56c9df" stop-opacity="0"/></linearGradient></defs><path d="'+d+' L700 180 L0 180Z" fill="url(#tonFill)"/><path d="'+d+'" fill="none" stroke="#56c9df" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
function rememberSearch(q,type){if(!q)return;let a=readStore("recent",[]).filter(x=>x.query!==q);a.unshift({query:q,type,at:Date.now()});writeStore("recent",a.slice(0,15))}
function isSaved(address){return readStore("saved",[]).some(x=>x.address===address)}
function saveAddress(address,label=""){if(!address)return;let items=readStore("saved",[]);if(items.some(x=>x.address===address)){writeStore("saved",items.filter(x=>x.address!==address));toast("Removed from saved addresses.");}else{items.unshift({address,label,added:Date.now()});writeStore("saved",items.slice(0,100));toast("Address saved in this browser.");}if(currentPage==="saved")savedPage();if(currentPage==="account")openAccount(address,false)}
function miniSparkline(values){
 const vals=(Array.isArray(values)?values:[]).map(Number).filter(Number.isFinite);
 if(vals.length<2)return "";
 const lo=Math.min(...vals),hi=Math.max(...vals),range=hi-lo||1;
 const points=vals.map((v,i)=>[i/(vals.length-1)*90,20-(v-lo)/range*16]);
 const d=points.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");
 return '<svg class="market-sparkline" viewBox="0 0 90 22" aria-hidden="true"><path d="'+d+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function blockActivityRows(data){
 return rows(data,"blocks").slice(0,8).map(b=>'<article class="classic-block-row"><span class="block-icon">▦</span><div class="classic-block-main"><b class="clickable" data-open-block="'+esc(b.seqno)+'">#'+esc(number(b.seqno))+'</b><small>Workchain '+esc(b.workchain??"—")+' · '+esc(date(b.gen_utime??b.utime))+'</small></div><strong>'+esc(number(b.tx_count??b.transactions_count??b.transactions))+' <small>TX</small></strong></article>').join("")||'<div class="empty">No recent blocks returned.</div>';
}
async function homePage(){
 currentPage="home";
 const appEl=$("app");
 appEl.innerHTML='<section class="classic-hero"><div class="classic-wordmark">TON</div><p class="classic-tagline">The Open Network · Blockchain Explorer</p><form class="classic-search" id="homeSearchForm"><span>⌕</span><input id="homeSearchInput" autocomplete="off" placeholder="Address, alice.ton, transaction or block" aria-label="Search TON blockchain"><button type="submit" aria-label="Search">⌕</button></form><div class="classic-network-status"><i></i> MAINNET <span>·</span> LIVE BLOCKCHAIN DATA</div><div class="classic-market" id="marketStrip">'+loading("Loading market data")+'</div></section><section class="classic-stats" id="homeMetrics">'+loading("Loading network statistics")+'</section><section class="classic-columns"><div class="classic-transactions panel" id="homeTransactions">'+panelHead("BLOCKCHAIN","Latest transactions",'<button class="link-btn" data-page="transactions">View all ›</button>')+'<div class="classic-activity-list">'+loading("Loading recent transactions")+'</div></div><div class="classic-transactions classic-blocks panel" id="homeBlocks">'+panelHead("BLOCKCHAIN","Latest blocks",'<button class="link-btn" data-page="blocks">View all ›</button>')+'<div class="classic-block-list">'+loading("Loading recent blocks")+'</div></div></section>';
 const searchForm=$("homeSearchForm");
 if(searchForm)searchForm.addEventListener("submit",e=>{e.preventDefault();resolveSearch($("homeSearchInput").value)});
 const results=await Promise.allSettled([api("/api/market"),api("/api/network"),api("/api/blocks?limit=8&workchain=-1"),api("/api/transactions?limit=12")]);
 const [market,net,blocks,tx]=results.map(x=>x.status==="fulfilled"?x.value:null);
 if(market){
  const change=coinPriceChange(market.price_change_percentage_24h);
  const spark=miniSparkline(market.sparkline_in_7d?.price);
  $("marketStrip").innerHTML='<div class="market-pill"><div class="market-value"><span class="market-gem">◆</span><b>'+esc(money(market.current_price))+'</b><small>TON</small></div>'+spark+'<div class="market-change '+change.cls+'">'+esc(change.label)+'</div><div class="market-divider"></div><div class="market-secondary"><small>Market cap</small><b>'+esc(money(market.market_cap))+'</b></div><div class="market-divider"></div><div class="market-secondary"><small>24h volume</small><b>'+esc(money(market.total_volume))+'</b></div></div>';
 }else $("marketStrip").innerHTML='<div class="market-pill market-unavailable">Market data temporarily unavailable</div>';
 $("homeMetrics").innerHTML=net
  ?metric("MASTERCHAIN BLOCK",number(net.latest_block),"Latest indexed block","classic-metric")+metric("TRANSACTIONS IN LAST BLOCK",number(net.latest_block_transactions),"Masterchain block","classic-metric")+metric("LAST BLOCK TIME",date(net.latest_block_time),"Block generation time","classic-metric")+metric("NETWORK",network.toUpperCase(),"TON blockchain","classic-metric")
  :metric("MASTERCHAIN BLOCK","—","Provider unavailable","classic-metric")+metric("TRANSACTIONS IN LAST BLOCK","—","Provider unavailable","classic-metric")+metric("LAST BLOCK TIME","—","Provider unavailable","classic-metric")+metric("NETWORK",network.toUpperCase(),"TON blockchain","classic-metric");
 const txList=$("homeTransactions").querySelector(".classic-activity-list");
 if(txList)txList.innerHTML=tx?activityRows(tx):errorBox(results[3].reason);
 const blockList=$("homeBlocks").querySelector(".classic-block-list");
 if(blockList)blockList.innerHTML=blocks?blockActivityRows(blocks):errorBox(results[2].reason);
}
function tokenTable(data,compact=false){const items=rows(data,"jetton_masters");return table(compact?["TOKEN","MASTER ADDRESS","SUPPLY"]:["TOKEN","SYMBOL","MASTER ADDRESS","SUPPLY","DECIMALS"],items,t=>'<tr><td><b>'+esc(t.name||t.jetton_name||"Unnamed Jetton")+'</b></td>'+(compact?"":'<td>'+esc(t.symbol??"—")+'</td>')+'<td class="mono clickable" data-open-account="'+esc(t.address||"")+'">'+esc(short(t.address,15,7))+'</td><td>'+esc(tokenAmount(t.total_supply,t.decimals))+'</td>'+(compact?"":'<td>'+esc(t.decimals??"—")+'</td>')+'</tr>')}
async function blocksPage(){
 currentPage="blocks";let offset=0,items=[];
 const app=$("app");
 app.innerHTML=pageHead("CHAIN DATA","All blocks","Browse indexed masterchain and basechain blocks.")+'<div class="page-controls"><div class="tabs"><button class="tab '+(blockWorkchain===-1?"active":"")+'" data-workchain="-1">Masterchain</button><button class="tab '+(blockWorkchain===0?"active":"")+'" data-workchain="0">Basechain</button><button class="tab '+(blockWorkchain===null?"active":"")+'" data-workchain="all">All workchains</button></div><button class="outline-btn" id="refreshBlocks">↻ REFRESH</button></div><section class="panel explorer-list-panel">'+panelHead("CHAIN DATA","Latest blocks")+'<div id="blocksTable">'+loading()+'</div><div class="list-pagination" id="blocksPagination"></div></section>';
 async function load(reset=true){
  if(reset){offset=0;items=[];$("blocksTable").innerHTML=loading()}
  try{
   const path="/api/blocks?limit=50&offset="+offset+(blockWorkchain===null?"":"&workchain="+blockWorkchain);
   const payload=await api(path),batch=rows(payload,"blocks");
   items=items.concat(batch);offset+=batch.length;
   $("blocksTable").innerHTML=blockRows({blocks:items});
   $("blocksPagination").innerHTML='<span>'+number(items.length)+' records loaded</span>'+(batch.length===50?'<button class="outline-btn" id="loadMoreBlocks">LOAD MORE</button>':"");
   const more=$("loadMoreBlocks");if(more)more.onclick=()=>load(false);
  }catch(e){if(!items.length)$("blocksTable").innerHTML=errorBox(e);else toast(e.message)}
 }
 $("refreshBlocks").onclick=()=>load(true);
 $("app").querySelectorAll("[data-workchain]").forEach(b=>b.onclick=()=>{blockWorkchain=b.dataset.workchain==="all"?null:Number(b.dataset.workchain);blocksPage()});
 await load(true);
}
async function transactionsPage(){
 currentPage="transactions";let offset=0,items=[];
 $("app").innerHTML=pageHead("CHAIN ACTIVITY","Latest transactions","Explore recently indexed transactions on the selected network.")+'<section class="panel explorer-list-panel">'+panelHead("TRANSACTION FEED","Latest on-chain activity",'<button class="outline-btn" id="refreshTransactions">↻ REFRESH</button>')+'<div id="transactionsTable">'+loading()+'</div><div class="list-pagination" id="transactionsPagination"></div></section>';
 async function load(reset=true){
  if(reset){offset=0;items=[];$("transactionsTable").innerHTML=loading()}
  try{
   const payload=await api("/api/transactions?limit=50&offset="+offset),batch=rows(payload,"transactions");
   items=items.concat(batch);offset+=batch.length;
   $("transactionsTable").innerHTML=transactionRows({transactions:items});
   $("transactionsPagination").innerHTML='<span>'+number(items.length)+' records loaded</span>'+(batch.length===50?'<button class="outline-btn" id="loadMoreTransactions">LOAD MORE</button>':"");
   const more=$("loadMoreTransactions");if(more)more.onclick=()=>load(false);
  }catch(e){if(!items.length)$("transactionsTable").innerHTML=errorBox(e);else toast(e.message)}
 }
 $("refreshTransactions").onclick=()=>load(true);
 await load(true);
}
async function tokensPage(){
 currentPage="tokens";let payload=null;
 $("app").innerHTML=pageHead("TON ECOSYSTEM","Jetton directory","Browse Jetton master contracts indexed on TON. Verify contract addresses independently.")+'<section class="panel explorer-list-panel">'+panelHead("TOKEN CONTRACTS","Jetton master directory",'<button class="outline-btn" id="refreshTokens">↻ REFRESH</button>')+'<div class="form-row token-search-row"><input class="field" id="tokenFilter" placeholder="Filter by token name, symbol or master address"></div><div id="tokensTable">'+loading()+'</div><div class="list-pagination" id="tokensCount"></div></section><p class="notice">A token name or symbol does not prove authenticity. Always verify the master contract address against official issuer information.</p>';
 function render(){
  const q=$("tokenFilter").value.trim().toLowerCase(),items=rows(payload,"jetton_masters");
  const filtered=items.filter(x=>[x.name,x.jetton_name,x.symbol,x.address].some(v=>String(v||"").toLowerCase().includes(q)));
  $("tokensTable").innerHTML=tokenTable({jetton_masters:filtered});
  $("tokensCount").textContent=number(filtered.length)+" of "+number(items.length)+" indexed tokens";
 }
 async function load(){ $("tokensTable").innerHTML=loading();try{payload=await api("/api/tokens?limit=100");render()}catch(e){$("tokensTable").innerHTML=errorBox(e)}}
 $("refreshTokens").onclick=load;$("tokenFilter").oninput=()=>{if(payload)render()};await load();
}
async function nftsPage(){currentPage="nfts";let mode="collections";$("app").innerHTML=pageHead("TON COLLECTIBLES","NFT explorer","Browse NFT collections and individual items indexed on TON.")+'<div class="tabs"><button class="tab active" data-nft-mode="collections">Collections</button><button class="tab" data-nft-mode="items">Latest items</button><button class="tab" data-nft-mode="sales">Sales & auctions</button></div><section class="panel"><div id="nftList">'+loading()+'</div></section>';async function load(){const el=$("nftList");el.innerHTML=loading();try{const path=mode==="collections"?"/api/nfts?limit=60":mode==="items"?"/api/nft-items?limit=60":"/api/nft-sales?limit=40";const d=await api(path);const a=rows(d,mode==="collections"?"nft_collections":mode==="items"?"nft_items":"nft_sales");el.innerHTML=table(mode==="collections"?["COLLECTION","ADDRESS","ITEM COUNT","OWNER"]:mode==="items"?["ITEM","ADDRESS","COLLECTION","OWNER"]:["SALE","ITEM","PRICE","TIME"],a,x=>mode==="collections"?'<tr><td>'+esc(x.collection_name??x.name??"Unnamed collection")+'</td><td class="mono clickable" data-open-account="'+esc(x.address)+'">'+esc(short(x.address,14,7))+'</td><td>'+esc(number(x.next_item_index??x.next_item_id))+'</td><td class="mono">'+esc(short(x.owner_address,12,6))+'</td></tr>':mode==="items"?'<tr><td>'+esc(x.name??x.index??"NFT item")+'</td><td class="mono clickable" data-open-account="'+esc(x.address)+'">'+esc(short(x.address,14,7))+'</td><td class="mono">'+esc(short(x.collection_address,12,6))+'</td><td class="mono">'+esc(short(x.owner_address,12,6))+'</td></tr>':'<tr><td>'+esc(x.marketplace??x.sale_type??"Sale")+'</td><td class="mono">'+esc(short(x.nft_address??x.address,13,6))+'</td><td>'+esc(x.price??x.full_price??"—")+'</td><td>'+esc(date(x.utime??x.created_at))+'</td></tr>')}catch(e){el.innerHTML=errorBox(e)}}$("app").querySelectorAll("[data-nft-mode]").forEach(b=>b.onclick=()=>{mode=b.dataset.nftMode;$("app").querySelectorAll("[data-nft-mode]").forEach(x=>x.classList.toggle("active",x===b));load()});await load()}
async function domainsPage(){
 currentPage="domains";
 $("app").innerHTML=pageHead("TON DNS","Domain explorer","Resolve TON DNS names and inspect active domain auctions.")+'<section class="panel domain-lookup-panel">'+panelHead("TON DNS LOOKUP","Resolve a .ton domain")+'<form class="form-row" id="domainForm"><input class="field" id="domainInput" placeholder="example.ton" autocomplete="off" spellcheck="false"><button class="primary-btn">LOOK UP DOMAIN</button></form><div id="domainResult"></div></section><section class="panel domain-auctions-panel">'+panelHead("TON DNS MARKET","Active auctions")+'<div id="domainAuctions">'+loading()+'</div></section>';
 $("domainForm").onsubmit=async e=>{e.preventDefault();let name=$("domainInput").value.trim().toLowerCase();if(!name)return;if(!name.endsWith(".ton"))name+=".ton";$("domainResult").innerHTML=loading("Resolving DNS record");try{const d=await api("/api/dns/"+encodeURIComponent(name));$("domainResult").innerHTML=recordDetail(d,"domain")}catch(err){$("domainResult").innerHTML=errorBox(err)}};
 try{const d=await api("/api/dns-auctions?limit=30");const a=rows(d,"auctions","dns_auctions");$("domainAuctions").innerHTML=table(["DOMAIN","BIDS","BIDDER","ENDS"],a,x=>'<tr><td>'+esc(x.domain??x.name??"—")+'</td><td>'+esc(number(x.bids??x.last_bid))+'</td><td class="mono clickable" data-open-account="'+esc(x.buyer??x.bidder??"")+'">'+esc(short(x.buyer??x.bidder,12,6))+'</td><td>'+esc(date(x.auction_end??x.end_time))+'</td></tr>')}
 catch(e){$("domainAuctions").innerHTML=errorBox(e)}
}
async function validatorsPage(){
 currentPage="validators";let mode="cycles";
 $("app").innerHTML=pageHead("NETWORK CONSENSUS","Validators","Validator cycle and election information from the TON indexer.")+'<div class="tabs"><button class="tab active" data-validator-mode="cycles">Validator cycles</button><button class="tab" data-validator-mode="elections">Elections</button></div><section class="panel explorer-list-panel"><div id="validatorList">'+loading()+'</div></section><p class="notice">Validator records are displayed as indexed by the data provider. This page does not submit staking operations or connect to a wallet.</p>';
 async function load(){
  const el=$("validatorList");el.innerHTML=loading();
  try{
   const d=await api(mode==="cycles"?"/api/validators":"/api/validator-elections"),a=rows(d,mode==="cycles"?"cycles":"elections");
   const headers=mode==="cycles"?["CYCLE","VALIDATORS","TOTAL STAKE","START","END"]:["ELECTION","ELECTED","STAKE","START","END"];
   el.innerHTML=table(headers,a,x=>'<tr><td>'+esc(x.cycle_id??x.election_id??x.id??"—")+'</td><td>'+esc(number(x.validators_count??x.validators?.length??x.elected_validators))+'</td><td>'+esc(x.total_stake??x.stake??"—")+'</td><td>'+esc(date(x.utime_since??x.start_time))+'</td><td>'+esc(date(x.utime_until??x.end_time))+'</td></tr>')
  }catch(e){el.innerHTML=errorBox(e)}
 }
 $("app").querySelectorAll("[data-validator-mode]").forEach(b=>b.onclick=()=>{mode=b.dataset.validatorMode;$("app").querySelectorAll("[data-validator-mode]").forEach(x=>x.classList.toggle("active",x===b));load()});
 await load();
}
function savedPage(){currentPage="saved";const saved=readStore("saved",[]),recent=readStore("recent",[]);$("app").innerHTML=pageHead("YOUR WORKSPACE","Saved addresses","Saved items and recent searches are stored locally in this browser. No account is needed.")+'<div class="content-grid"><section class="panel">'+panelHead("BOOKMARKS","Saved addresses")+'<div id="savedList">'+(saved.length?saved.map(x=>'<div class="saved-item"><div><b class="clickable" data-open-account="'+esc(x.address)+'">'+esc(short(x.address,18,8))+'</b><small>'+esc(x.label||"TON address")+' · saved '+esc(date(x.added))+'</small></div><button class="outline-btn" data-remove-saved="'+esc(x.address)+'">REMOVE</button></div>').join(""):'<div class="empty">You have not saved any addresses yet. Open an account and choose Save.</div>')+'</div></section><section class="panel">'+panelHead("LOCAL HISTORY","Recent searches",'<button class="text-btn" id="clearRecent">CLEAR</button>')+'<div id="recentList">'+(recent.length?recent.map(x=>'<div class="saved-item"><div><b class="clickable" data-run-search="'+esc(x.query)+'">'+esc(short(x.query,22,10))+'</b><small>'+esc(x.type||"Search")+' · '+esc(date(x.at))+'</small></div><button class="outline-btn" data-run-search="'+esc(x.query)+'">OPEN</button></div>').join(""):'<div class="empty">Your recent searches will appear here.</div>')+'</div></section></div>';$("clearRecent").onclick=()=>{writeStore("recent",[]);savedPage()}}
async function toolsPage(){currentPage="tools";$("app").innerHTML=pageHead("EXPLORER TOOLS","TON tools","Utilities for reading public TON data. These tools do not sign or send blockchain transactions.")+'<div class="info-grid"><article class="info-card"><h3>Staking projection</h3><p>Illustrative compound-interest calculator. Enter an APY yourself; the result is a mathematical scenario, not a quoted validator return.</p><button class="text-btn" data-tool="staking">OPEN CALCULATOR ↗</button></article><article class="info-card"><h3>Address lookup</h3><p>Inspect a public TON address, its state and recent activity.</p><button class="text-btn" data-page="home">USE SEARCH ↗</button></article><article class="info-card"><h3>TON DNS</h3><p>Resolve a .ton domain and explore auction records.</p><button class="text-btn" data-page="domains">OPEN DNS ↗</button></article><article class="info-card"><h3>Top accounts</h3><p>Browse the indexer top accounts by balance.</p><button class="text-btn" data-tool="topaccounts">OPEN LIST ↗</button></article><article class="info-card"><h3>NFT sales</h3><p>Inspect marketplace sale records indexed on TON.</p><button class="text-btn" data-page="nfts">OPEN NFT EXPLORER ↗</button></article><article class="info-card"><h3>Jetton transfers</h3><p>Browse recent Jetton transfer records.</p><button class="text-btn" data-tool="jettons">OPEN TRANSFERS ↗</button></article></div><div id="toolOutput"></div>'}
async function toolAction(tool){if(tool==="staking"){ $("toolOutput").innerHTML=pageHead("CALCULATOR","Staking projection","Educational scenario only. This is not a forecast or a recommendation.")+'<section class="panel"><div class="form-row"><label>Initial amount (TON)<input class="field" id="stakeAmount" type="number" min="0" value="1000"></label><label>Annual rate (%)<input class="field" id="stakeRate" type="number" min="0" max="100" step=".1" value="5"></label><label>Duration (months)<input class="field" id="stakeMonths" type="number" min="1" max="600" value="12"></label></div><button class="primary-btn" id="calculateStake">CALCULATE SCENARIO</button><div id="stakeResult" class="notice">Change the inputs and calculate to see the illustrative compound amount.</div></section>';$("calculateStake").onclick=()=>{const p=Number($("stakeAmount").value),r=Number($("stakeRate").value),m=Number($("stakeMonths").value);if(!Number.isFinite(p)||!Number.isFinite(r)||!Number.isFinite(m)||p<0||r<0||r>100||m<1||m>600){toast("Enter valid non-negative values.");return}const result=p*Math.pow(1+r/100,m/12);$("stakeResult").innerHTML='<div class="metrics-grid" style="margin-top:15px">'+metric("FINAL SCENARIO",number(result)+" TON","Mathematical result")+metric("ILLUSTRATIVE CHANGE","+"+number(result-p)+" TON","Compared with initial amount")+metric("INITIAL AMOUNT",number(p)+" TON","User-entered amount")+metric("DURATION",number(m)+" months","User-entered duration")+'</div><p class="notice">Assumes a constant annual rate compounded monthly. Actual staking results, fees, lock-ups, validator performance and network conditions can differ or change. No staking action has been performed.</p>'}}
 else if(tool==="topaccounts"){$("toolOutput").innerHTML=pageHead("RICH DATA","Top accounts by balance")+'<section class="panel" id="topTool">'+loading()+'</section>';try{$("topTool").innerHTML=table(["ACCOUNT","BALANCE"],rows(await api("/api/top-accounts?limit=50"),"accounts"),x=>'<tr><td class="mono clickable" data-open-account="'+esc(x.account||x.address)+'">'+esc(short(x.account||x.address,17,7))+'</td><td>'+esc(x.balance??"—")+'</td></tr>')}catch(e){$("topTool").innerHTML=errorBox(e)}}
 else if(tool==="jettons"){$("toolOutput").innerHTML=pageHead("TOKEN ACTIVITY","Latest Jetton transfers")+'<section class="panel" id="jettonTransferTool">'+loading()+'</section>';try{$("jettonTransferTool").innerHTML=table(["JETTON","SOURCE","DESTINATION","AMOUNT","TIME"],rows(await api("/api/jetton-transfers?limit=50"),"jetton_transfers"),x=>'<tr><td class="mono">'+esc(short(x.jetton_master||x.jetton_master_address,13,6))+'</td><td class="mono">'+esc(short(x.source,12,6))+'</td><td class="mono">'+esc(short(x.destination,12,6))+'</td><td>'+esc(x.amount??"—")+'</td><td>'+esc(date(x.transaction_now??x.utime))+'</td></tr>')}catch(e){$("jettonTransferTool").innerHTML=errorBox(e)}}
}
async function configPage(){currentPage="config";$("app").innerHTML=pageHead("PROTOCOL DATA","Blockchain configuration","Configuration parameters are protocol-level values. This build links to the official reference rather than inventing an incomplete configuration snapshot.")+'<div class="info-grid"><article class="info-card"><h3>TON Center API v3</h3><p>Indexed blockchain access for account states, blocks, transactions, traces, Jettons, NFTs and DNS records.</p><a href="https://toncenter.com/v3/" target="_blank" rel="noreferrer">OPEN API REFERENCE ↗</a></article><article class="info-card"><h3>TON protocol documentation</h3><p>Official protocol and configuration documentation maintained by the TON ecosystem.</p><a href="https://docs.ton.org/" target="_blank" rel="noreferrer">OPEN DOCUMENTATION ↗</a></article><article class="info-card"><h3>Selected network</h3><p>'+esc(network.toUpperCase())+' · read-only queries</p></article></div><p class="notice">A full configuration decoder requires a full-node configuration endpoint and raw cell decoding. It is not represented as complete in this interface.</p>'}
async function apiPage(){currentPage="api";$("app").innerHTML=pageHead("DEVELOPER STATUS","API & service health","Current service availability and read-only routes.")+'<div class="metrics-grid" id="apiMetrics">'+loading()+'</div><section class="panel" style="margin-top:12px">'+panelHead("HTTP API","Available endpoints")+'<div class="data-table-wrap"><table class="data-table"><thead><tr><th>METHOD</th><th>PATH</th><th>DESCRIPTION</th></tr></thead><tbody>'+[["GET","/api/health","Service health"],["GET","/api/network","Masterchain status"],["GET","/api/blocks","Block records"],["GET","/api/transactions","Transaction records"],["GET","/api/account/{address}","Account state"],["GET","/api/transaction/{hash}","Transaction detail"],["GET","/api/trace/{trace_id}","Trace detail"],["GET","/api/tokens","Jetton masters"],["GET","/api/nfts","NFT collections"],["GET","/api/dns/{domain}","TON DNS records"],["GET","/api/validators","Validator cycles"],["GET","/api/market","TON market summary"],["GET","/api/market/chart","Market history"]].map(x=>'<tr><td class="mono">'+x[0]+'</td><td class="mono">'+x[1]+'</td><td>'+x[2]+'</td></tr>').join("")+'</tbody></table></div></section><div id="apiInfo" class="notice"></div>';try{const [h,p]=await Promise.all([api("/api/health"),api("/api/provider-status")]);$("apiMetrics").innerHTML=metric("APPLICATION","ONLINE","TONSCOPE "+h.version,"primary")+metric("DATA PROVIDER","ONLINE",p.provider)+metric("LATENCY",number(p.latency_ms)+" ms","Latest provider response")+metric("ACCESS MODE",p.access_mode==="authenticated"?"AUTHENTICATED":"PUBLIC","API key configured: "+(p.api_key_configured?"yes":"no"));$("apiInfo").textContent="Provider operational · "+network+" · data is cached briefly to reduce public API request volume."}catch(e){$("apiMetrics").innerHTML=errorBox(e)}}
async function settingsPage(){currentPage="settings";$("app").innerHTML=pageHead("PREFERENCES","Settings","Settings and saved data are kept locally in this browser.")+'<div class="info-grid"><article class="info-card"><h3>Appearance</h3><p>Switch between the dark and light interface themes.</p><button class="outline-btn" id="toggleThemeSetting">TOGGLE THEME</button></article><article class="info-card"><h3>Network</h3><p>Current explorer network: <b>'+esc(network.toUpperCase())+'</b>. Use the header selector to switch Mainnet/Testnet.</p></article><article class="info-card"><h3>Local data</h3><p>Saved addresses and recent searches stay in this browser local storage.</p><button class="outline-btn" id="clearLocal">CLEAR SAVED DATA</button></article><article class="info-card"><h3>Safety</h3><p>TONSCOPE is read-only. Never enter a seed phrase, private key or wallet password into an explorer.</p></article></div>'; $("toggleThemeSetting").onclick=toggleTheme;$("clearLocal").onclick=()=>{if(confirm("Clear saved addresses and recent searches from this browser?")){localStorage.removeItem(stateKey("saved"));localStorage.removeItem(stateKey("recent"));toast("Local explorer data cleared.");settingsPage()}}}
function legalPage(kind){
 const pages={
  privacy:{kicker:"YOUR DATA",title:"Privacy",body:`<h3>Information stored in this browser</h3><p>Saved addresses, recent searches and the theme preference are stored in local browser storage. They are not sent as a saved list to TONSCOPE. Clearing browser site data removes these local entries.</p><h3>Information used to answer a lookup</h3><p>When you search an address, transaction, block or TON domain, the query is sent to the TONSCOPE service so it can retrieve matching public blockchain data from TON Center. Market requests use CoinGecko. The site also loads its typefaces from Google Fonts.</p><h3>Wallet and secret information</h3><p>TONSCOPE does not connect to a wallet or request seed phrases, private keys, wallet passwords or signatures. Do not enter secret wallet information into an explorer.</p><h3>Service operation</h3><p>The hosting and infrastructure providers may process standard technical request information, such as IP address, requested path and timestamps, to operate and protect the service.</p>`},
  terms:{kicker:"SERVICE INFORMATION",title:"Terms of use",body:`<h3>Read-only explorer</h3><p>TONSCOPE provides a read-only interface to public TON blockchain information. It does not submit transactions, hold funds or provide wallet custody.</p><h3>Data accuracy</h3><p>Blockchain and market data are supplied by external providers. Data may be delayed, incomplete or incorrect. Check important records against independent sources.</p><h3>No financial advice</h3><p>Market prices and calculator outputs are informational only. A calculator result is a mathematical scenario, not a quoted yield or a promise of future returns.</p><h3>Acceptable use</h3><p>Use the service responsibly. Do not attempt to overload, disrupt or gain unauthorized access to the site or its providers.</p>`},
  legal:{kicker:"PROJECT INFORMATION",title:"Legal notice",body:`<h3>Independent project</h3><p>TONSCOPE is an independent TON blockchain explorer project. It is not affiliated with, endorsed by or sponsored by GRAM Explorer, the TON Foundation, Telegram or CoinGecko.</p><h3>Third-party names and marks</h3><p>TON, CoinGecko and other third-party names and marks belong to their respective owners. They are referenced only to identify networks and data sources.</p><h3>Public blockchain content</h3><p>Names, messages, comments and other on-chain content are supplied by blockchain participants. TONSCOPE does not verify claims written into transactions or endorse linked assets.</p>`}
 };
 const p=pages[kind]||pages.legal;
 $("app").innerHTML=pageHead(p.kicker,p.title,"Information about the independent TONSCOPE explorer.")+'<section class="panel legal-content">'+p.body+'</section>';
}
async function accountPage(address,shouldRemember=true){
 currentPage="account";if(shouldRemember)rememberSearch(address,"account");accountTab="overview";
 $("app").innerHTML=pageHead("ADDRESS EXPLORER","Account details",short(address,21,12),'<div class="toolbar"><button class="outline-btn" data-copy="'+esc(address)+'">COPY ADDRESS</button><button class="outline-btn" data-save-address="'+esc(address)+'">'+(isSaved(address)?"★ SAVED":"☆ SAVE ADDRESS")+'</button></div>')+'<div class="record-address-line"><span class="eyebrow">TON ACCOUNT</span><code>'+esc(address)+'</code></div><div class="tabs record-tabs"><button class="tab active" data-account-tab="overview">Overview</button><button class="tab" data-account-tab="history">Transactions</button><button class="tab" data-account-tab="jettons">Jettons</button><button class="tab" data-account-tab="nfts">NFT items</button></div><div id="accountDetail">'+loading()+'</div>';
 async function load(tab){
  accountTab=tab;$("app").querySelectorAll("[data-account-tab]").forEach(b=>b.classList.toggle("active",b.dataset.accountTab===tab));
  const target=$("accountDetail");target.innerHTML=loading();
  try{
   let d;
   if(tab==="overview"){d=await api("/api/account/"+encodeURIComponent(address));target.innerHTML=recordDetail(d,"account")}
   else if(tab==="history"){d=await api("/api/account/"+encodeURIComponent(address)+"/transactions?limit=50");target.innerHTML=transactionRows(d)}
   else if(tab==="jettons"){d=await api("/api/account/"+encodeURIComponent(address)+"/jettons?limit=50");const a=rows(d,"jetton_wallets");target.innerHTML=table(["JETTON WALLET","MASTER CONTRACT","BALANCE","OWNER"],a,x=>'<tr><td class="mono">'+esc(short(x.address,14,7))+'</td><td class="mono clickable" data-open-account="'+esc(x.jetton||x.jetton_master||x.jetton_master_address||"")+'">'+esc(short(x.jetton||x.jetton_master||x.jetton_master_address,14,7))+'</td><td>'+esc(x.balance==null?"—":tokenAmount(x.balance,x.jetton_decimals??x.decimals))+'</td><td class="mono">'+esc(short(x.owner,14,7))+'</td></tr>')}
   else{d=await api("/api/account/"+encodeURIComponent(address)+"/nfts?limit=50");const a=rows(d,"nft_items");target.innerHTML=table(["NFT ITEM","ADDRESS","COLLECTION","INDEX"],a,x=>'<tr><td>'+esc(x.name??x.index??"NFT item")+'</td><td class="mono clickable" data-open-account="'+esc(x.address||"")+'">'+esc(short(x.address,14,7))+'</td><td class="mono clickable" data-open-account="'+esc(x.collection_address||"")+'">'+esc(short(x.collection_address,14,7))+'</td><td>'+esc(x.index??"—")+'</td></tr>')}
  }catch(e){target.innerHTML=errorBox(e)}
 }
 $("app").querySelectorAll("[data-account-tab]").forEach(b=>b.onclick=()=>load(b.dataset.accountTab));
 await load("overview");
}
async function transactionPage(hash,remember=true){
 currentPage="transaction";if(remember)rememberSearch(hash,"transaction");
 $("app").innerHTML=pageHead("TRANSACTION EXPLORER","Transaction details",short(hash,24,12),'<button class="outline-btn" data-copy="'+esc(hash)+'">COPY HASH</button>')+'<div class="record-address-line"><span class="eyebrow">TRANSACTION HASH</span><code>'+esc(hash)+'</code></div><div class="tabs"><button class="tab active" data-tx-tab="details">Overview</button><button class="tab" data-tx-tab="trace">Trace</button></div><section class="panel explorer-detail-panel" id="txDetail">'+loading()+'</section>';
 async function load(tab){
  $("app").querySelectorAll("[data-tx-tab]").forEach(b=>b.classList.toggle("active",b.dataset.txTab===tab));$("txDetail").innerHTML=loading();
  try{const d=tab==="details"?await api("/api/transaction/"+encodeURIComponent(hash)):await api("/api/trace/"+encodeURIComponent(hash));$("txDetail").innerHTML=tab==="details"?recordDetail(d,"transaction"):traceRows(d)}
  catch(e){$("txDetail").innerHTML=errorBox(e)}
 }
 $("app").querySelectorAll("[data-tx-tab]").forEach(b=>b.onclick=()=>load(b.dataset.txTab));await load("details");
}
async function blockPage(seqno,remember=true){
 currentPage="block";if(remember)rememberSearch(String(seqno),"block");
 $("app").innerHTML=pageHead("BLOCK EXPLORER","Block details","Masterchain sequence number "+esc(seqno),'<button class="outline-btn" data-copy="'+esc(seqno)+'">COPY SEQNO</button>')+'<div class="record-address-line"><span class="eyebrow">MASTERCHAIN SEQNO</span><code>'+esc(seqno)+'</code></div><section class="panel explorer-detail-panel" id="blockDetail">'+loading()+'</section>';
 try{$("blockDetail").innerHTML=recordDetail(await api("/api/block/"+encodeURIComponent(seqno)),"block")}
 catch(e){$("blockDetail").innerHTML=errorBox(e)}
}
async function resolveSearch(query){const q=query.trim();if(!q)return;rememberSearch(q,"search");$("searchInput").blur();try{const result=await api("/api/search?q="+encodeURIComponent(q));if(result.type==="account")await accountPage(q,false);else if(result.type==="block")await blockPage(q,false);else if(result.type==="transaction")await transactionPage(q,false);else if(result.type==="domain"){await domainsPage();$("domainInput").value=q;$("domainForm").requestSubmit()}else toast("Search returned an unsupported record type.")}catch(e){toast(e.message)}}
async function openSearchPage(q){await resolveSearch(q)}
function toggleTheme(){document.body.classList.toggle("light");localStorage.setItem(stateKey("theme"),document.body.classList.contains("light")?"light":"dark")}
function updateActiveNav(page){document.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));document.querySelectorAll(".mobile-bottom-nav button").forEach(b=>b.classList.toggle("active",b.dataset.page===page))}
async function openPage(page){if($("moreMenu"))$("moreMenu").classList.remove("open");if($("mobileDrawer"))$("mobileDrawer").classList.remove("open");if(!page)return;updateActiveNav(page);switch(page){case"home":await homePage();break;case"blocks":await blocksPage();break;case"transactions":await transactionsPage();break;case"tokens":await tokensPage();break;case"stats":await statsPage();break;case"saved":savedPage();break;case"nfts":await nftsPage();break;case"domains":await domainsPage();break;case"validators":await validatorsPage();break;case"config":await configPage();break;case"tools":await toolsPage();break;case"api":await apiPage();break;case"settings":await settingsPage();break;case"privacy":legalPage("privacy");break;case"terms":legalPage("terms");break;case"legal":legalPage("legal");break;}}
document.addEventListener("click",async event=>{const page=event.target.closest("[data-page]");if(page){event.preventDefault();openPage(page.dataset.page);return}const block=event.target.closest("[data-open-block]");if(block){blockPage(block.dataset.openBlock);return}const tx=event.target.closest("[data-open-tx]");if(tx){transactionPage(tx.dataset.openTx);return}const account=event.target.closest("[data-open-account]");if(account){accountPage(account.dataset.openAccount);return}const save=event.target.closest("[data-save-address]");if(save){saveAddress(save.dataset.saveAddress);return}const remove=event.target.closest("[data-remove-saved]");if(remove){saveAddress(remove.dataset.removeSaved);return}const recent=event.target.closest("[data-run-search]");if(recent){resolveSearch(recent.dataset.runSearch);return}const copy=event.target.closest("[data-copy]");if(copy){try{await navigator.clipboard.writeText(copy.dataset.copy);toast("Copied to clipboard.")}catch{toast("Clipboard access is unavailable.")};return}const tool=event.target.closest("[data-tool]");if(tool){toolAction(tool.dataset.tool);return}});
$("searchForm").addEventListener("submit",e=>{e.preventDefault();resolveSearch($("searchInput").value)});
$("networkSelect").addEventListener("change",e=>{network=e.target.value;toast("Network changed to "+network+".");openPage(currentPage==="account"||currentPage==="transaction"||currentPage==="block"?"home":currentPage)});
$("themeButton").addEventListener("click",toggleTheme);
if($("moreButton"))$("moreButton").addEventListener("click",()=>$("moreMenu").classList.toggle("open"));
$("mobileMenuButton").addEventListener("click",()=>$("mobileDrawer").classList.toggle("open"));
if($("mobileMoreButton"))$("mobileMoreButton").addEventListener("click",()=>$("mobileDrawer").classList.toggle("open"));
document.addEventListener("click",e=>{if(!e.target.closest(".more-wrap")&&$("moreMenu"))$("moreMenu").classList.remove("open");if(!e.target.closest("#mobileDrawer")&&!e.target.closest("#mobileMenuButton")&&!e.target.closest("#mobileMoreButton"))$("mobileDrawer").classList.remove("open")});
if(localStorage.getItem(stateKey("theme"))==="light")document.body.classList.add("light");
openPage("home");
