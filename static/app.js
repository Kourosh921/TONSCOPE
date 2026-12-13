const $ = (id) => document.getElementById(id);
let network = "mainnet";
let toastTimer;

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}
function short(value, left = 10, right = 7) {
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  return text.length > left + right + 3 ? text.slice(0, left) + "…" + text.slice(-right) : text;
}
function number(value) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : String(value);
}
function dateFromUnix(value) {
  if (!value) return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return new Date(n * 1000).toLocaleString("en-GB", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) + " UTC";
}
async function api(path) {
  const join = path.includes("?") ? "&" : "?";
  const response = await fetch(path + join + "network=" + network);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Request failed (" + response.status + ")");
  return data;
}
function rowsFrom(data, keys) {
  if (Array.isArray(data)) return data;
  for (const key of keys) if (Array.isArray(data?.[key])) return data[key];
  return [];
}
function table(headers, rows) {
  if (!rows.length) return '<div class="loading">No records returned by the data provider.</div>';
  return '<table class="data-table"><thead><tr>' + headers.map(h => '<th>' + h + '</th>').join("") +
    '</tr></thead><tbody>' + rows.join("") + '</tbody></table>';
}
function escapeHtml(value) {
  return String(value ?? "—").replace(/[&<>"\']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","\'":"&#39;"}[c]));
}
function cell(value, mono = false) {
  return '<td class="' + (mono ? "mono" : "") + '">' + String(value ?? "—").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])) + '</td>';
}
function errorBox(error) {
  return '<div class="loading error-text">' + String(error.message || error).replace(/[&<>]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;"}[c])) + '</div>';
}
function blockRows(data) {
  const items = rowsFrom(data, ["blocks"]);
  return table(["SEQNO","WORKCHAIN","SHARD","TX COUNT","GENERATION TIME (UTC)"], items.map(b =>
    "<tr>" + cell(number(b.seqno),true) + cell(b.workchain) + cell(short(b.shard,12,5),true) + cell(number(b.tx_count)) + cell(dateFromUnix(b.gen_utime)) + "</tr>"));
}
function transactionRows(data) {
  const items = rowsFrom(data, ["transactions"]);
  return table(["TRANSACTION","ACCOUNT","LT","FEE (NANO)","TIME"], items.map(t =>
    "<tr>" + cell(short(t.hash || t.transaction_id,12,8),true) + cell(short(t.account,10,7),true) + cell(t.lt,true) + cell(number(t.total_fees),true) + cell(dateFromUnix(t.now)) + "</tr>"));
}
function tokenRows(data) {
  const items = rowsFrom(data, ["jetton_masters","masters"]);
  return table(["TOKEN","SYMBOL","MASTER ADDRESS","TOTAL SUPPLY"], items.map(t =>
    "<tr>" + cell(t.name || t.jetton_content?.name || "Unknown") + cell(t.symbol || t.jetton_content?.symbol || "—",true) + cell(short(t.address || t.jetton_master,12,8),true) + cell(t.total_supply ? number(t.total_supply) : "—",true) + "</tr>"));
}
function nftRows(data) {
  const items = rowsFrom(data, ["nft_collections","collections"]);
  return table(["COLLECTION","ADDRESS","ITEM COUNT","OWNER"], items.map(n =>
    "<tr>" + cell(n.collection_content?.name || n.name || "Unnamed collection") + cell(short(n.address || n.collection_address,12,8),true) + cell(number(n.next_item_index)) + cell(short(n.owner_address,10,7),true) + "</tr>"));
}
function validatorRows(data) {
  const items = rowsFrom(data, ["cycles","validator_cycles"]);
  return table(["CYCLE","START","END","VALIDATORS"], items.map(v =>
    "<tr>" + cell(v.cycle_id || v.id || "—",true) + cell(dateFromUnix(v.utime_since)) + cell(dateFromUnix(v.utime_until)) + cell(number(v.validators_count)) + "</tr>"));
}
async function loadNetwork() {
  try {
    const [net, provider] = await Promise.all([api("/api/network"), api("/api/provider-status")]);
    $("statHeight").textContent = number(net.latest_block);
    $("statNetwork").textContent = network.toUpperCase();
    $("statApi").textContent = "ONLINE";
    $("statApi").style.color = "var(--green)";
    $("statLatency").textContent = number(provider.latency_ms) + " ms response";
    $("liveLabel").textContent = "NETWORK LIVE";
    $("updatedAt").textContent = "Updated " + new Date().toLocaleTimeString();
    $("providerStatus").textContent = "Operational";
    $("providerLatency").textContent = number(provider.latency_ms) + " ms · " + network;
  } catch (error) {
    $("statApi").textContent = "OFFLINE";
    $("statApi").style.color = "#ef9d9d";
    $("statLatency").textContent = "Provider unavailable";
    $("liveLabel").textContent = "DATA UNAVAILABLE";
    $("providerStatus").textContent = "Unavailable";
    $("providerLatency").textContent = error.message;
    showToast(error.message);
  }
}
async function loadBlocks(target = "overviewBlocks") {
  try {
    const data = await api("/api/blocks?limit=12");
    const html = blockRows(data);
    $(target).innerHTML = html;
  } catch (error) { $(target).innerHTML = errorBox(error); }
}
async function loadTransactions(target = "overviewTransactions") {
  try {
    const data = await api("/api/transactions?limit=10");
    const items = rowsFrom(data, ["transactions"]);
    if (target === "overviewTransactions") {
      $(target).innerHTML = items.length ? items.slice(0,8).map(t =>
        '<div class="activity-item"><div class="activity-main"><div class="activity-hash">' + escapeHtml(short(t.hash,14,8)) +
        '</div><div class="activity-sub">Account ' + escapeHtml(short(t.account,9,6)) + '</div></div><div class="activity-value">' +
        escapeHtml(number(t.total_fees)) + '<div class="activity-sub">' + escapeHtml(dateFromUnix(t.now)) + '</div></div></div>').join("") :
        '<div class="loading">No recent transactions returned.</div>';
    } else $(target).innerHTML = transactionRows(data);
  } catch (error) { $(target).innerHTML = errorBox(error); }
}
async function loadList(endpoint, target, renderer) {
  try { $(target).innerHTML = renderer(await api(endpoint)); }
  catch (error) { $(target).innerHTML = errorBox(error); }
}
function openView(view) {
  document.querySelectorAll(".view").forEach(el => el.classList.remove("active-view"));
  document.querySelectorAll(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  $("view-" + view)?.classList.add("active-view");
  $("crumbName").textContent = view.toUpperCase();
  $("sidebar").classList.remove("open");
  if (view === "blocks") loadBlocks("blocksTable");
  if (view === "transactions") loadTransactions("transactionsTable");
  if (view === "tokens") loadList("/api/tokens?limit=20","tokensTable",tokenRows);
  if (view === "nfts") loadList("/api/nfts?limit=20","nftsTable",nftRows);
  if (view === "validators") loadList("/api/validators","validatorsTable",validatorRows);
  if (view === "api") checkApi();
}
async function checkApi() {
  try {
    await api("/api/health");
    const provider = await api("/api/provider-status");
    $("appStatus").textContent = "Operational";
    $("providerStatus").textContent = "Operational";
    $("providerLatency").textContent = number(provider.latency_ms) + " ms · " + network;
  } catch (error) {
    $("providerStatus").textContent = "Unavailable";
    $("providerLatency").textContent = error.message;
  }
}
function showSearchResult(title, data) {
  const box = $("searchResult");
  box.classList.remove("hidden");
  const pretty = JSON.stringify(data, null, 2);
  box.innerHTML = '<div class="result-title">' + escapeHtml(title) + '</div><pre style="white-space:pre-wrap;overflow-wrap:anywhere;color:#a9c1d8;font:10px/1.7 DM Mono,monospace;margin:0"></pre>';
  box.querySelector("pre").textContent = pretty;
}
async function performSearch(event) {
  event?.preventDefault();
  const q = $("searchInput").value.trim();
  if (!q) { showToast("Enter an address, transaction hash or block number."); return; }
  $("searchResult").classList.remove("hidden");
  $("searchResult").innerHTML = '<div class="loading">Searching the TON blockchain…</div>';
  try {
    const result = await api("/api/search?q=" + encodeURIComponent(q));
    const typeName = result.type.charAt(0).toUpperCase() + result.type.slice(1);
    showSearchResult(typeName + " result · " + result.query, result.data);
    if (result.type === "account") {
      $("accountResult").innerHTML = '<div class="panel" style="margin-top:15px"><span class="eyebrow">ACCOUNT LOOKUP</span><h3 style="font-size:14px">Account state</h3><pre style="white-space:pre-wrap;overflow-wrap:anywhere;color:#a9c1d8;font:10px/1.7 DM Mono,monospace"></pre></div>';
      $("accountResult").querySelector("pre").textContent = JSON.stringify(result.data,null,2);
      openView("accounts");
    }
  } catch (error) {
    $("searchResult").innerHTML = errorBox(error);
  }
}
document.querySelectorAll(".nav-item").forEach(button => button.addEventListener("click", () => openView(button.dataset.view)));
document.querySelectorAll("[data-open]").forEach(button => button.addEventListener("click", () => openView(button.dataset.open)));
$("searchForm").addEventListener("submit", performSearch);
$("networkSelect").addEventListener("change", event => {
  network = event.target.value;
  $("statNetwork").textContent = network.toUpperCase();
  $("searchResult").classList.add("hidden");
  loadNetwork(); loadBlocks(); loadTransactions();
  const active = document.querySelector(".nav-item.active")?.dataset.view;
  if (active && active !== "overview") openView(active);
});
$("refreshBlocks").addEventListener("click", () => loadBlocks("blocksTable"));
$("refreshTransactions").addEventListener("click", () => loadTransactions("transactionsTable"));
$("refreshTokens").addEventListener("click", () => loadList("/api/tokens?limit=20","tokensTable",tokenRows));
$("refreshNfts").addEventListener("click", () => loadList("/api/nfts?limit=20","nftsTable",nftRows));
$("refreshValidators").addEventListener("click", () => loadList("/api/validators","validatorsTable",validatorRows));
$("refreshApi").addEventListener("click", checkApi);
$("menuButton").addEventListener("click", () => $("sidebar").classList.toggle("open"));
loadNetwork();
loadBlocks();
loadTransactions();
setInterval(loadNetwork, 30000);
