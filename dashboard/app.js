// app.js — Token Radar dashboard. Renders the board from ../data.js.
// The value model lives here too, so the dossier's source shows the
// formula the board is ranked by — it is not a list of names.

var DATA = window.TOKEN_RADAR_DATA || { rows: [] };
var ROWS = DATA.rows || [];

// Implied launch value, the same formula the board was built with:
//   value = TVL x 0.8 x growthFactor x ageFactor
// growthFactor is 1 plus the seven-day TVL change, clamped to +/-50%.
// ageFactor is 1 + 0.5 * (1 - e^(-ageDays/365)): a year tracked adds about
// a third, two years about two-fifths, levelling off after that.
function impliedValue(tvlUsd, change7d, ageDays) {
  var growth = change7d === null || change7d === undefined ? 0 : change7d / 100;
  growth = Math.max(-0.5, Math.min(0.5, growth));
  var growthFactor = 1 + growth;
  var ageFactor = 1 + 0.5 * (1 - Math.exp(-ageDays / 365));
  return {
    value: Math.max(1, Math.round(tvlUsd * 0.8 * growthFactor * ageFactor)),
    base: Math.round(tvlUsd * 0.8),
    growthFactor: growthFactor,
    ageFactor: ageFactor
  };
}

function fmtUsd(n) {
  if (n === null || n === undefined) return "—";
  var abs = Math.abs(n);
  if (abs >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (abs >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
  if (abs >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + Math.round(n);
}

function fmtUsdFull(n) {
  if (n === null || n === undefined) return "—";
  return "$" + Math.round(n).toLocaleString("en-US");
}

function fmtPct(c) {
  if (c === null || c === undefined) return "—";
  var s = (c >= 0 ? "+" : "") + c.toFixed(1) + "%";
  var cls = c > 0 ? "up" : c < 0 ? "down" : "flat";
  return '<span class="' + cls + '">' + s + "</span>";
}

function fmtAge(days) {
  if (!days && days !== 0) return "—";
  if (days < 30) return days + "d";
  if (days < 365) return Math.round(days / 30) + "mo";
  var y = (days / 365).toFixed(1);
  return y + "y";
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---- state ---------------------------------------------------------------
var state = { q: "", cat: "", chain: "", watchonly: false, sortKey: "rank", sortDir: 1 };
var bySlug = {};
ROWS.forEach(function (r) { bySlug[r.slug] = r; });

function filteredRows() {
  var q = state.q.trim().toLowerCase();
  var out = ROWS.filter(function (r) {
    if (state.watchonly && !r.on_watchlist) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
    if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0)) return false;
    return true;
  });
  var k = state.sortKey, d = state.sortDir;
  out.sort(function (a, b) {
    var av = a[k], bv = b[k];
    if (av === null || av === undefined) av = "";
    if (bv === null || bv === undefined) bv = "";
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * d;
    return String(av).localeCompare(String(bv)) * d;
  });
  return out;
}

function renderBoard() {
  var rows = filteredRows();
  var tb = document.getElementById("rows");
  if (!rows.length) {
    tb.innerHTML = '<tr><td colspan="9"><div class="empty">No protocols match this filter.</div></td></tr>';
  } else {
    tb.innerHTML = rows.map(function (r) {
      var badges = '<span class="badge pre">PRE-TOKEN</span>' +
        (r.on_watchlist ? ' <span class="badge watch">WATCHLIST</span>' : "");
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num">' + r.rank + "</td>" +
        '<td><div class="pname">' + esc(r.name) + '</div><div class="pslug">' + esc(r.slug) + "</div></td>" +
        '<td class="cat">' + esc(r.category || "—") + "</td>" +
        '<td class="chain">' + esc(r.chains.slice(0, 3).join(", ")) + (r.chains.length > 3 ? " +" + (r.chains.length - 3) : "") + "</td>" +
        '<td class="num">' + fmtUsd(r.tvl_usd) + "</td>" +
        '<td class="num">' + fmtPct(r.change_7d) + "</td>" +
        '<td class="num">' + fmtAge(r.age_days) + "</td>" +
        '<td class="num val">' + fmtUsd(r.implied_value_usd) + "</td>" +
        "<td>" + badges + "</td></tr>";
    }).join("");
  }
  document.getElementById("result-count").textContent =
    rows.length + " of " + ROWS.length + " protocols";
  document.querySelectorAll("thead th[data-sort]").forEach(function (th) {
    th.classList.toggle("sorted", th.getAttribute("data-sort") === state.sortKey);
  });
}

// ---- detail view ---------------------------------------------------------
function openDetail(slug) {
  var r = bySlug[slug];
  if (!r) return;
  var m = impliedValue(r.tvl_usd, r.change_7d, r.age_days);
  var steps = r.farm_steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
  var chainList = r.chains.slice(0, 3).join(", ") + (r.chains.length > 3 ? " +" + (r.chains.length - 3) : "");
  document.getElementById("detail-body").innerHTML =
    "<h2>" + esc(r.name) + "</h2>" +
    '<p class="dsub">' + esc(r.slug) + " · " + esc(r.category || "No category") + " · " + esc(chainList) + "</p>" +
    '<div class="stats">' +
    '<div class="stat"><div class="k">Implied value</div><div class="v gold">' + fmtUsd(r.implied_value_usd) + "</div></div>" +
    '<div class="stat"><div class="k">TVL</div><div class="v">' + fmtUsd(r.tvl_usd) + "</div></div>" +
    '<div class="stat"><div class="k">7-day change</div><div class="v">' + (r.change_7d === null ? "—" : (r.change_7d >= 0 ? "+" : "") + r.change_7d.toFixed(1) + "%") + "</div></div>" +
    '<div class="stat"><div class="k">Tracked</div><div class="v">' + fmtAge(r.age_days) + "</div></div>" +
    '<div class="stat"><div class="k">Board rank</div><div class="v">#' + r.rank + "</div></div>" +
    '<div class="stat"><div class="k">Status</div><div class="v">' + (r.on_watchlist ? "Watchlist" : "Pre-token") + "</div></div>" +
    "</div>" +
    "<h3>Why this value</h3>" +
    '<table class="breakdown"><tr><th>Base — TVL &times; 0.8</th><td>' + fmtUsdFull(m.base) + "</td></tr>" +
    "<tr><th>Growth factor — 1 + 7d change (clamped &plusmn;50%)</th><td>&times; " + m.growthFactor.toFixed(3) + "</td></tr>" +
    "<tr><th>Age factor — 1 + 0.5 &times; (1 &minus; e<sup>&minus;age/365</sup>)</th><td>&times; " + m.ageFactor.toFixed(3) + "</td></tr>" +
    '<tr class="total"><td>Implied value</td><td>' + fmtUsdFull(r.implied_value_usd) + "</td></tr></table>" +
    "<h3>How to farm it</h3>" +
    '<ol class="steps">' + steps + "</ol>" +
    '<p class="note">Implied value is this entry&rsquo;s own claim, not a prediction that a token will launch. ' +
    "The protocol records no token in the snapshot; that is not proof it has none.</p>";
  document.getElementById("detail").hidden = false;
  document.getElementById("board-wrap").hidden = true;
  document.getElementById("method").hidden = true;
  document.getElementById("controls").hidden = true;
  window.scrollTo(0, 0);
  if (location.hash !== "#protocol=" + slug) {
    history.replaceState(null, "", "#protocol=" + slug);
  }
}

function closeDetail() {
  document.getElementById("detail").hidden = true;
  document.getElementById("board-wrap").hidden = false;
  document.getElementById("method").hidden = false;
  document.getElementById("controls").hidden = false;
  history.replaceState(null, "", location.pathname + location.search);
}

// ---- filters + hash ------------------------------------------------------
function fillSelects() {
  var cats = [], chains = [];
  ROWS.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  var catSel = document.getElementById("cat");
  catSel.innerHTML = '<option value="">All categories</option>' +
    cats.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join("");
  var chSel = document.getElementById("chain");
  chSel.innerHTML = '<option value="">All chains</option>' +
    chains.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join("");
}

function applyHash() {
  var h = location.hash || "";
  var m = h.match(/#protocol=([\w-]+)/);
  if (m && bySlug[m[1]]) { openDetail(m[1]); return; }
  var c = h.match(/#category=([^&]+)/);
  if (c) {
    var cat = decodeURIComponent(c[1]);
    state.cat = cat;
    document.getElementById("cat").value = cat;
  }
  if (/#watchlist=1/.test(h)) {
    state.watchonly = true;
    document.getElementById("watchonly").checked = true;
  }
  renderBoard();
}

function init() {
  document.getElementById("asof").innerHTML = "Snapshot <b>" + esc(DATA.as_of || "") + "</b>";
  document.getElementById("asof2").textContent = DATA.as_of || "";
  var pre = ROWS.length;
  document.getElementById("counts").innerHTML =
    "<b>" + pre + "</b>&nbsp;pre-token protocols ranked &nbsp;·&nbsp; <b>" + (DATA.watchlist_count || 0) + "</b>&nbsp;on the watchlist";
  fillSelects();
  document.getElementById("q").addEventListener("input", function (e) { state.q = e.target.value; renderBoard(); });
  document.getElementById("cat").addEventListener("change", function (e) { state.cat = e.target.value; renderBoard(); });
  document.getElementById("chain").addEventListener("change", function (e) { state.chain = e.target.value; renderBoard(); });
  document.getElementById("watchonly").addEventListener("change", function (e) { state.watchonly = e.target.checked; renderBoard(); });
  document.querySelectorAll("thead th[data-sort]").forEach(function (th) {
    th.addEventListener("click", function () {
      var k = th.getAttribute("data-sort");
      if (state.sortKey === k) state.sortDir = -state.sortDir;
      else { state.sortKey = k; state.sortDir = k === "rank" || k === "name" ? 1 : -1; }
      renderBoard();
    });
  });
  document.getElementById("rows").addEventListener("click", function (e) {
    var tr = e.target.closest("tr[data-slug]");
    if (tr) openDetail(tr.getAttribute("data-slug"));
  });
  document.getElementById("detail-close").addEventListener("click", closeDetail);
  window.addEventListener("hashchange", applyHash);
  applyHash();
}

init();
