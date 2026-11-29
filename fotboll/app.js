(() => {
  "use strict";

  // ─────────────────────────────────────────────────────────
  //  Data
  // ─────────────────────────────────────────────────────────
  const LS_KEY = "lagsida:data";
  const SESSION_KEY = "lagsida:admin";
  const DB_URL = ((window.TEAM_CONFIG && window.TEAM_CONFIG.DATABASE_URL) || "").replace(/\/+$/, "");
  const REMOTE = !!DB_URL;

  const DEFAULT_RULES = {
    pinne:
      "Efter varje träning och match delas pinnar ut.\n\n" +
      "• Träning: 3 – 2 – 1 pinnar till dagens tre bästa.\n" +
      "• Match: 5 – 3 – 1 pinnar till matchens tre bästa.\n" +
      "• Tränaren/admin har sista ordet.\n\n" +
      "Flest pinnar när säsongen är slut vinner.",
    boter:
      "Böter betalas i Bärs.\n\n" +
      "• Försenad till träning: 1 bärs\n" +
      "• Försenad till match: 2 bärs\n" +
      "• Glömt utrustning: 1 bärs\n" +
      "• Ej meddelat frånvaro: 2 bärs\n\n" +
      "Skulden regleras vid nästa lagfest.",
    ovrigt: "",
  };

  const emptyData = () => ({
    teamName: "NOL IK",
    adminHash: null,
    players: [],
    pinne: [],
    fines: [],
    results: [],
    rules: { ...DEFAULT_RULES },
    updatedAt: 0,
  });

  function normalize(d) {
    const base = emptyData();
    d = d && typeof d === "object" ? d : {};
    const arr = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
    return {
      ...base,
      ...d,
      players: arr(d.players),
      pinne: arr(d.pinne).map((p) => ({ ...p, points: p.points || {} })),
      fines: arr(d.fines),
      results: arr(d.results).map((r) => ({ ...r, stats: r.stats || {} })),
      rules: { ...base.rules, ...(d.rules || {}) },
    };
  }

  const Store = {
    async load() {
      if (REMOTE) {
        try {
          const res = await fetch(`${DB_URL}/lag.json`, { cache: "no-store" });
          if (!res.ok) throw new Error(res.status);
          const d = normalize(await res.json());
          localStorage.setItem(LS_KEY, JSON.stringify(d));
          return d;
        } catch (e) {
          console.warn("Kunde inte hämta från databasen, använder cache", e);
          toast("Offline – visar senast sparade data");
        }
      }
      try { return normalize(JSON.parse(localStorage.getItem(LS_KEY))); }
      catch { return emptyData(); }
    },
    async save(d) {
      d.updatedAt = Date.now();
      localStorage.setItem(LS_KEY, JSON.stringify(d));
      if (REMOTE) {
        const res = await fetch(`${DB_URL}/lag.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(d),
        });
        if (!res.ok) throw new Error("Kunde inte spara (" + res.status + ")");
      }
    },
  };

  let data = emptyData();

  async function commit(msg) {
    try {
      await Store.save(data);
      if (msg) toast(msg);
    } catch (e) {
      toast(e.message || "Kunde inte spara");
    }
    render();
  }

  // ─────────────────────────────────────────────────────────
  //  Helpers
  // ─────────────────────────────────────────────────────────
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => new Date().toISOString().slice(0, 10);
  const initials = (n) => String(n || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const shortName = (n) => { const w = String(n || "").trim().split(/\s+/); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0]}.` : w[0]; };
  const playerById = (id) => data.players.find((p) => p.id === id);
  const playerName = (id) => (playerById(id) || {}).name || "Borttagen spelare";
  const byDateDesc = (a, b) => (b.date || "").localeCompare(a.date || "") || (b.created || 0) - (a.created || 0);
  const beerWord = (n) => (Math.abs(n) === 1 ? "bärs" : "bärs");

  function fmtDate(iso) {
    if (!iso) return "";
    const d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return iso;
    const diff = Math.round((new Date(today() + "T12:00:00") - d) / 86400000);
    if (diff === 0) return "Idag";
    if (diff === 1) return "Igår";
    return d.toLocaleDateString("sv-SE", { day: "numeric", month: "short" });
  }

  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  async function sha256(text) {
    const salted = "lagsida::" + text;
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salted));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    // Reserv om sidan inte körs över https
    let h = 5381;
    for (let i = 0; i < salted.length; i++) h = ((h << 5) + h + salted.charCodeAt(i)) | 0;
    return "djb2-" + (h >>> 0).toString(16);
  }

  const isAdmin = () => !!data.adminHash && sessionStorage.getItem(SESSION_KEY) === data.adminHash;

  // ─────────────────────────────────────────────────────────
  //  Beräkningar
  // ─────────────────────────────────────────────────────────
  function pinneTable(filter = "all") {
    const rounds = data.pinne.filter((r) => filter === "all" || r.type === filter);
    const rows = data.players.map((p) => {
      let pts = 0, rounds_ = 0;
      rounds.forEach((r) => {
        const v = Number(r.points[p.id] || 0);
        if (v) { pts += v; rounds_++; }
      });
      return { player: p, pts, rounds: rounds_ };
    });
    rows.sort((a, b) => b.pts - a.pts || b.rounds - a.rounds || a.player.name.localeCompare(b.player.name, "sv"));
    let lastPts = null, lastRank = 0;
    rows.forEach((r, i) => {
      if (r.pts !== lastPts) { lastRank = i + 1; lastPts = r.pts; }
      r.rank = lastRank;
    });
    return rows;
  }

  function fineBalance(pid) {
    return data.fines.filter((f) => f.pid === pid).reduce((s, f) => s + Number(f.amount || 0), 0);
  }

  function fineTable() {
    return data.players
      .map((p) => ({ player: p, balance: fineBalance(p.id), total: data.fines.filter((f) => f.pid === p.id && f.amount > 0).reduce((s, f) => s + f.amount, 0) }))
      .sort((a, b) => b.balance - a.balance || a.player.name.localeCompare(b.player.name, "sv"));
  }

  function playerStats() {
    const rows = data.players.map((p) => {
      let g = 0, a = 0, games = 0;
      data.results.forEach((r) => {
        const st = (r.stats || {})[p.id];
        if (st && (st.g || st.a)) { g += Number(st.g || 0); a += Number(st.a || 0); games++; }
      });
      return { player: p, g, a, pts: g + a, games };
    });
    return rows;
  }

  function rankBy(rows, key) {
    const sorted = [...rows].sort((x, y) => y[key] - x[key] || y.pts - x.pts || x.player.name.localeCompare(y.player.name, "sv"));
    let last = null, rank = 0;
    sorted.forEach((r, i) => { if (r[key] !== last) { rank = i + 1; last = r[key]; } r.rank = rank; });
    return sorted;
  }

  function record() {
    const rec = { w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    data.results.forEach((r) => {
      rec.gf += r.us; rec.ga += r.them;
      if (r.us > r.them) rec.w++; else if (r.us < r.them) rec.l++; else rec.d++;
    });
    return rec;
  }

  function scorersText(r) {
    const st = r.stats || {};
    return Object.entries(st).filter(([, v]) => v.g > 0)
      .sort((a, b) => b[1].g - a[1].g)
      .map(([id, v]) => playerName(id).split(" ")[0] + (v.g > 1 ? " " + v.g : "")).join(", ");
  }

  const latestResult = () => [...data.results].sort(byDateDesc)[0];

  function outcome(r) {
    if (r.us > r.them) return { cls: "win", label: "Vinst" };
    if (r.us < r.them) return { cls: "loss", label: "Förlust" };
    return { cls: "draw", label: "Oavgjort" };
  }

  // ─────────────────────────────────────────────────────────
  //  Ikoner
  // ─────────────────────────────────────────────────────────
  const ICON = {
    search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    beer: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h10v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM16 10h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2M6 8a3 3 0 0 1 3-4 3 3 0 0 1 5 0 3 3 0 0 1 2 4"/></svg>',
    trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    lock: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    chevron: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" class="chev"><path d="m9 6 6 6-6 6"/></svg>',
  };

  const beers = (n) => `<span class="value">${n}<small>${beerWord(n)}</small></span>`;

  // ─────────────────────────────────────────────────────────
  //  Spelarvyer
  // ─────────────────────────────────────────────────────────
  let pinneFilter = "all";
  let searchQuery = "";

  function viewHome() {
    const r = latestResult();
    const table = pinneTable();
    const top = table.filter((t) => t.pts > 0).slice(0, 3);
    const recentFines = [...data.fines].filter((f) => f.amount > 0).sort(byDateDesc).slice(0, 5);
    const totalDebt = data.players.reduce((s, p) => s + Math.max(0, fineBalance(p.id)), 0);
    const results = [...data.results].sort(byDateDesc).slice(1, 5);

    const hero = r
      ? `<section class="hero">
          <div class="eyebrow">Senaste resultat</div>
          <div class="score-row">
            <div class="score-team">${esc(r.home ? data.teamName : r.opponent)}</div>
            <div class="score">${r.home ? r.us : r.them}–${r.home ? r.them : r.us}</div>
            <div class="score-team right">${esc(r.home ? r.opponent : data.teamName)}</div>
          </div>
          ${scorersText(r) ? `<div class="hero-scorers">⚽ ${esc(scorersText(r))}</div>` : ""}
          <div class="hero-meta"><span>${fmtDate(r.date)} · ${r.home ? "Hemma" : "Borta"}</span><span class="pill ${outcome(r).cls}">${outcome(r).label}</span></div>
        </section>`
      : `<section class="hero">
          <div class="eyebrow">Välkommen</div>
          <div class="hero-title">${esc(data.teamName)}</div>
          <div class="hero-meta"><span>Inga resultat inlagda än</span></div>
        </section>`;

    const podium = top.length
      ? `<div class="podium">
          ${[top[1], top[0], top[2]].map((t, i) => t
            ? `<div class="p ${i === 1 ? "first" : ""}" data-act="player" data-id="${t.player.id}">
                <div class="avatar">${esc(initials(t.player.name))}</div>
                <div class="n">${esc(t.player.name)}</div>
                <div class="pts">${t.pts}<small> p</small></div>
              </div>`
            : "<div></div>").join("")}
        </div>`
      : `<div class="card"><div class="empty">Inga pinnar utdelade än</div></div>`;

    return `
      ${hero}

      <label class="search">
        ${ICON.search}
        <input id="search" type="search" placeholder="Sök på ditt namn" autocomplete="off" value="${esc(searchQuery)}">
      </label>
      <div class="search-results" id="searchResults">${searchResultsHtml()}</div>

      <div class="section">
        <div class="stats">
          <div class="stat"><div class="k">Spelare</div><div class="v">${data.players.length}</div></div>
          <div class="stat dark"><div class="k">Pinnar</div><div class="v">${data.pinne.length}<span class="unit">st</span></div></div>
          <div class="stat accent"><div class="k">Bärsskuld</div><div class="v">${totalDebt}</div></div>
        </div>
      </div>

      <div class="section">
        <div class="section-head"><span class="eyebrow">Pinneligan · Topp 3</span><a href="#/pinne">Hela tabellen</a></div>
        ${podium}
      </div>

      <div class="section">
        <div class="section-head"><span class="eyebrow">Senaste böter</span><a href="#/boter">Alla</a></div>
        <div class="card">
          ${recentFines.length
            ? `<ul class="list">${recentFines.map(fineRow).join("")}</ul>`
            : `<div class="empty">Inga böter – snyggt jobbat 👏</div>`}
        </div>
      </div>

      ${results.length ? `
      <div class="section">
        <div class="section-head"><span class="eyebrow">Tidigare matcher</span></div>
        <div class="card"><ul class="list">${results.map(resultRow).join("")}</ul></div>
      </div>` : ""}
    `;
  }

  function fineRow(f) {
    const neg = f.amount < 0;
    return `<li class="row tap" data-act="player" data-id="${f.pid}">
      <div class="avatar">${esc(initials(playerName(f.pid)))}</div>
      <div class="grow">
        <div class="title">${esc(playerName(f.pid))}</div>
        <div class="sub">${esc(f.reason || (neg ? "Betalat" : "Böter"))} · ${fmtDate(f.date)}</div>
      </div>
      <span class="value ${neg ? "muted" : "accent"}">${neg ? "−" : "+"}${Math.abs(f.amount)}<small>bärs</small></span>
    </li>`;
  }

  function resultRow(r) {
    const o = outcome(r);
    return `<li class="row">
      <div class="grow">
        <div class="title">${r.home ? "" : "@ "}${esc(r.opponent)}</div>
        <div class="sub">${fmtDate(r.date)} · ${r.home ? "Hemma" : "Borta"}</div>
      </div>
      <span class="pill ${o.cls}">${r.us}–${r.them}</span>
    </li>`;
  }

  function searchResultsHtml() {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return "";
    const table = pinneTable();
    const hits = data.players.filter((p) => p.name.toLowerCase().includes(q));
    if (!hits.length) return `<div class="card"><div class="empty">Ingen spelare heter "${esc(searchQuery)}"</div></div>`;
    return `<div class="card"><ul class="list">${hits.map((p) => {
      const t = table.find((x) => x.player.id === p.id);
      const b = fineBalance(p.id);
      const ps = playerStats().find((x) => x.player.id === p.id);
      return `<li class="row tap" data-act="player" data-id="${p.id}">
        <div class="avatar">${esc(initials(p.name))}</div>
        <div class="grow"><div class="title">${esc(p.name)}</div>
        <div class="sub">${t.pts} p · ${ps.g} mål · ${ps.a} assist · ${b} bärs</div></div>
        ${ICON.chevron}
      </li>`;
    }).join("")}</ul></div>`;
  }

  function viewPinne() {
    const table = pinneTable(pinneFilter);
    const rounds = [...data.pinne].sort(byDateDesc).slice(0, 8);
    return `
      <h1 class="page-title">Pinneligan</h1>
      <p class="page-sub">${data.pinne.length} omgångar inlagda</p>
      <div class="seg">
        ${[["all", "Totalt"], ["traning", "Träning"], ["match", "Match"]].map(([k, l]) =>
          `<button data-act="pinneFilter" data-v="${k}" class="${pinneFilter === k ? "on" : ""}">${l}</button>`).join("")}
      </div>
      <div class="section tight">
        <div class="card">
          ${table.length ? `<ul class="list">${table.map((t) => `
            <li class="row tap" data-act="player" data-id="${t.player.id}">
              <div class="rank ${t.pts && t.rank <= 3 ? "r" + t.rank : ""}">${t.rank}</div>
              <div class="grow"><div class="title">${esc(t.player.name)}</div>
              <div class="sub">${t.rounds} ${t.rounds === 1 ? "omgång" : "omgångar"} med pinnar</div></div>
              <span class="value">${t.pts}<small>p</small></span>
            </li>`).join("")}</ul>` : `<div class="empty">Inga spelare inlagda än</div>`}
        </div>
      </div>
      ${rounds.length ? `
      <div class="section">
        <div class="section-head"><span class="eyebrow">Senaste omgångar</span></div>
        <div class="card"><ul class="list">${rounds.map(roundRow).join("")}</ul></div>
      </div>` : ""}
    `;
  }

  function roundRow(r, adminMode) {
    const winners = Object.entries(r.points).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const summary = winners.slice(0, 3).map(([id, v]) => `${esc(playerName(id).split(" ")[0])} ${v}`).join(" · ") || "Inga pinnar";
    return `<li class="row ${adminMode ? "tap" : ""}" ${adminMode ? `data-act="editRound" data-id="${r.id}"` : ""}>
      <div class="avatar type ${r.type === "match" ? "match" : ""}">${r.type === "match" ? "MAT" : "TRÄ"}</div>
      <div class="grow">
        <div class="title">${r.type === "match" ? "Match" : "Träning"}${r.note ? " · " + esc(r.note) : ""}</div>
        <div class="sub">${fmtDate(r.date)} · ${summary}</div>
      </div>
      ${adminMode ? ICON.chevron : ""}
    </li>`;
  }

  function viewBoter() {
    const table = fineTable();
    const log = [...data.fines].sort(byDateDesc).slice(0, 15);
    const debt = table.reduce((s, t) => s + Math.max(0, t.balance), 0);
    const totalEver = table.reduce((s, t) => s + t.total, 0);
    return `
      <h1 class="page-title">Böter</h1>
      <p class="page-sub">Vi betalar i Bärs ${ICON.beer}</p>
      <div class="section tight">
        <div class="stats two">
          <div class="stat accent"><div class="k">Obetalt</div><div class="v">${debt}<span class="unit">bärs</span></div></div>
          <div class="stat dark"><div class="k">Totalt i år</div><div class="v">${totalEver}<span class="unit">bärs</span></div></div>
        </div>
      </div>
      <div class="section">
        <div class="section-head"><span class="eyebrow">Skuldlistan</span></div>
        <div class="card">
          ${table.length ? `<ul class="list">${table.map((t, i) => `
            <li class="row tap" data-act="player" data-id="${t.player.id}">
              <div class="rank ${t.balance > 0 && i === 0 ? "r1" : ""}">${i + 1}</div>
              <div class="grow"><div class="title">${esc(t.player.name)}</div>
              <div class="sub">${t.total} bärs totalt</div></div>
              <span class="value ${t.balance > 0 ? "accent" : "muted"}">${t.balance}<small>bärs</small></span>
            </li>`).join("")}</ul>` : `<div class="empty">Inga spelare inlagda än</div>`}
        </div>
      </div>
      <div class="section">
        <div class="section-head"><span class="eyebrow">Senast inlagt</span></div>
        <div class="card">${log.length ? `<ul class="list">${log.map(fineRow).join("")}</ul>` : `<div class="empty">Inga böter än</div>`}</div>
      </div>
    `;
  }

  let statsFilter = "g";

  function viewStats() {
    const rec = record();
    const key = statsFilter;
    const rows = rankBy(playerStats(), key);
    const unit = { g: "mål", a: "ass", pts: "p" }[key];
    const matches = [...data.results].sort(byDateDesc).slice(0, 10);
    return `
      <h1 class="page-title">Statistik</h1>
      <p class="page-sub">${data.results.length} ${data.results.length === 1 ? "match" : "matcher"} spelade</p>
      <div class="section tight">
        <div class="stats four">
          <div class="stat accent"><div class="k">Vinst</div><div class="v">${rec.w}</div></div>
          <div class="stat"><div class="k">Oavgj.</div><div class="v">${rec.d}</div></div>
          <div class="stat dark"><div class="k">Förlust</div><div class="v">${rec.l}</div></div>
          <div class="stat"><div class="k">Mål</div><div class="v">${rec.gf}<span class="unit">–${rec.ga}</span></div></div>
        </div>
      </div>
      <div class="seg">
        ${[["g", "Mål"], ["a", "Assist"], ["pts", "Poäng"]].map(([k, l]) =>
          `<button data-act="statsFilter" data-v="${k}" class="${key === k ? "on" : ""}">${l}</button>`).join("")}
      </div>
      <div class="section tight">
        <div class="card">
          ${rows.length ? `<ul class="list">${rows.map((t) => `
            <li class="row tap" data-act="player" data-id="${t.player.id}">
              <div class="rank ${t[key] && t.rank <= 3 ? "r" + t.rank : ""}">${t.rank}</div>
              <div class="grow"><div class="title">${esc(t.player.name)}</div>
              <div class="sub">${t.g} mål · ${t.a} assist</div></div>
              <span class="value">${t[key]}<small>${unit}</small></span>
            </li>`).join("")}</ul>` : `<div class="empty">Inga spelare inlagda än</div>`}
        </div>
      </div>
      ${matches.length ? `
      <div class="section">
        <div class="section-head"><span class="eyebrow">Matcher</span></div>
        <div class="card"><ul class="list">${matches.map((r) => `
          <li class="row">
            <div class="grow"><div class="title">${r.home ? "" : "@ "}${esc(r.opponent)}</div>
            <div class="sub">${fmtDate(r.date)}${scorersText(r) ? " · ⚽ " + esc(scorersText(r)) : ""}</div></div>
            <span class="pill ${outcome(r).cls}">${r.us}–${r.them}</span>
          </li>`).join("")}</ul></div>
      </div>` : ""}
    `;
  }

  function viewRegler() {
    const block = (title, text, dot) => text && text.trim()
      ? `<div class="card pad rules-block"><h3><span class="dot ${dot}"></span>${title}</h3><div class="rules">${esc(text)}</div></div>`
      : "";
    return `
      <h1 class="page-title">Regler</h1>
      <p class="page-sub">Så funkar pinnar och böter</p>
      <div class="section tight">
        ${block("Pinneligan", data.rules.pinne, "")}
        ${block("Böter", data.rules.boter, "")}
        ${block("Övrigt", data.rules.ovrigt, "blue")}
      </div>
    `;
  }

  function openPlayer(id) {
    const p = playerById(id);
    if (!p) return;
    const t = pinneTable().find((x) => x.player.id === id);
    const bal = fineBalance(id);
    const ps = playerStats().find((x) => x.player.id === id);
    const rounds = data.pinne.filter((r) => Number(r.points[id] || 0) > 0).sort(byDateDesc).slice(0, 10);
    const fines = data.fines.filter((f) => f.pid === id).sort(byDateDesc).slice(0, 10);
    sheet(`
      <div class="sheet-head">
        <div class="avatar">${esc(initials(p.name))}</div>
        <div class="grow"><h2>${esc(p.name)}</h2>${p.number ? `<div class="muted small-text">Nummer ${esc(p.number)}</div>` : ""}</div>
        <button class="icon-btn" data-act="closeSheet" aria-label="Stäng">✕</button>
      </div>
      <div class="stats">
        <div class="stat dark"><div class="k">Placering</div><div class="v">#${t.rank}</div></div>
        <div class="stat"><div class="k">Pinnar</div><div class="v">${t.pts}</div></div>
        <div class="stat accent"><div class="k">Skuld</div><div class="v">${bal}</div></div>
      </div>
      <div class="stats mt-s">
        <div class="stat"><div class="k">Mål</div><div class="v">${ps.g}</div></div>
        <div class="stat"><div class="k">Assist</div><div class="v">${ps.a}</div></div>
        <div class="stat"><div class="k">Poäng</div><div class="v">${ps.pts}</div></div>
      </div>
      <div class="section">
        <div class="section-head"><span class="eyebrow">Pinnar</span></div>
        <div class="card">${rounds.length ? `<ul class="list">${rounds.map((r) => `
          <li class="row"><div class="grow"><div class="title">${r.type === "match" ? "Match" : "Träning"}${r.note ? " · " + esc(r.note) : ""}</div>
          <div class="sub">${fmtDate(r.date)}</div></div><span class="value">+${r.points[id]}<small>p</small></span></li>`).join("")}</ul>`
          : `<div class="empty">Inga pinnar än</div>`}</div>
      </div>
      <div class="section">
        <div class="section-head"><span class="eyebrow">Böter</span></div>
        <div class="card">${fines.length ? `<ul class="list">${fines.map((f) => `
          <li class="row"><div class="grow"><div class="title">${esc(f.reason || (f.amount < 0 ? "Betalat" : "Böter"))}</div>
          <div class="sub">${fmtDate(f.date)}</div></div>
          <span class="value ${f.amount < 0 ? "muted" : "accent"}">${f.amount < 0 ? "−" : "+"}${Math.abs(f.amount)}<small>bärs</small></span></li>`).join("")}</ul>`
          : `<div class="empty">Inga böter – bra jobbat</div>`}</div>
      </div>
    `);
  }

  function sheet(html) {
    closeSheet();
    const wrap = document.createElement("div");
    wrap.className = "sheet-backdrop";
    wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeSheet(); });
    document.body.appendChild(wrap);
    document.body.style.overflow = "hidden";
    return wrap;
  }
  function closeSheet() {
    $$(".sheet-backdrop").forEach((el) => el.remove());
    document.body.style.overflow = "";
  }

  // ─────────────────────────────────────────────────────────
  //  Admin
  // ─────────────────────────────────────────────────────────
  let adminTab = "spelare";
  let roundDraft = null; // { id?, date, type, note, points }

  const ADMIN_TABS = [
    ["spelare", "Spelare"], ["pinne", "Pinne"], ["boter", "Böter"],
    ["resultat", "Resultat"], ["dela", "Dela"], ["regler", "Regler"], ["installningar", "Inställningar"],
  ];

  function viewAdmin() {
    if (!isAdmin()) return viewLogin();
    const body = {
      spelare: adminPlayers, pinne: adminPinne, boter: adminBoter,
      resultat: adminResults, dela: adminShare, regler: adminRules, installningar: adminSettings,
    }[adminTab]();
    return `
      <h1 class="page-title">Admin</h1>
      <p class="page-sub">Ändringar sparas direkt${REMOTE ? " och syns för alla" : ""}</p>
      <div class="admin-nav">${ADMIN_TABS.map(([k, l]) => `<button data-act="adminTab" data-v="${k}" class="${adminTab === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="section tight">${body}</div>
    `;
  }

  function viewLogin() {
    const first = !data.adminHash;
    return `
      <div class="login">
        <div class="lock">${ICON.lock}</div>
        <h1 class="page-title center login-title">${first ? "Skapa adminlösenord" : "Admin"}</h1>
        <p class="page-sub center">${first ? "Välj ett lösenord som admins ska använda." : "Ange lösenordet för att redigera."}</p>
        <form class="card pad mt-l" id="loginForm">
          <label class="field"><span>Lösenord</span>
            <input class="input" type="password" name="pw" autocomplete="${first ? "new-password" : "current-password"}" required minlength="${first ? 4 : 1}" autofocus>
          </label>
          ${first ? `<label class="field"><span>Upprepa lösenord</span><input class="input" type="password" name="pw2" autocomplete="new-password" required></label>` : ""}
          <button class="btn block mt-l" type="submit">${first ? "Spara och logga in" : "Logga in"}</button>
        </form>
        <p class="center mt-l"><a href="#/" class="muted small-text">← Tillbaka till lagsidan</a></p>
      </div>`;
  }

  function adminPlayers() {
    const players = [...data.players].sort((a, b) => a.name.localeCompare(b.name, "sv"));
    return `
      <form class="card pad" id="addPlayerForm">
        <div class="eyebrow">Lägg till spelare</div>
        <div class="inline mt">
          <input class="input" name="name" placeholder="Namn" required autocomplete="off">
          <input class="input shrink nr" name="number" placeholder="Nr" inputmode="numeric">
        </div>
        <button class="btn block mt" type="submit">Lägg till</button>
      </form>
      <div class="section">
        <div class="section-head"><span class="eyebrow">Truppen · ${players.length}</span></div>
        <div class="card">${players.length ? `<ul class="list">${players.map((p) => `
          <li class="row">
            <div class="avatar">${esc(initials(p.name))}</div>
            <div class="grow"><div class="title">${esc(p.name)}</div><div class="sub">${p.number ? "#" + esc(p.number) + " · " : ""}${pinneTable().find((t) => t.player.id === p.id).pts} p · ${fineBalance(p.id)} bärs</div></div>
            <button class="icon-btn" data-act="renamePlayer" data-id="${p.id}" aria-label="Ändra">✎</button>
            <button class="icon-btn danger" data-act="deletePlayer" data-id="${p.id}" aria-label="Ta bort">${ICON.trash}</button>
          </li>`).join("")}</ul>` : `<div class="empty">Inga spelare än – lägg till ovan</div>`}</div>
      </div>`;
  }

  function newRoundDraft(type = "traning") {
    return { id: null, date: today(), type, note: "", points: {} };
  }

  function adminPinne() {
    if (!data.players.length) return `<div class="hint">Lägg till spelare först under <b>Spelare</b>.</div>`;
    const d = roundDraft || (roundDraft = newRoundDraft());
    const players = [...data.players].sort((a, b) => a.name.localeCompare(b.name, "sv"));
    const total = Object.values(d.points).reduce((s, v) => s + Number(v || 0), 0);
    const rounds = [...data.pinne].sort(byDateDesc);
    return `
      <div class="card pad">
        <div class="section-head flush"><span class="eyebrow">${d.id ? "Redigera omgång" : "Ny pinneomgång"}</span>
          ${d.id ? `<a href="#" data-act="cancelRound">Avbryt</a>` : ""}</div>
        <div class="seg">
          <button data-act="roundType" data-v="traning" class="${d.type === "traning" ? "on" : ""}">Träning</button>
          <button data-act="roundType" data-v="match" class="${d.type === "match" ? "on" : ""}">Match</button>
        </div>
        <div class="inline mt">
          <label class="field"><span>Datum</span><input class="input" type="date" id="roundDate" value="${esc(d.date)}"></label>
          <label class="field"><span>Notering</span><input class="input" id="roundNote" value="${esc(d.note)}" placeholder="${d.type === "match" ? "Motståndare" : "Valfritt"}"></label>
        </div>
        <div class="field"><span>Pinnar per spelare</span></div>
        <div class="card inset"><ul class="list">${players.map((p) => {
          const v = Number(d.points[p.id] || 0);
          return `<li class="row compact">
            <div class="grow"><div class="title">${esc(p.name)}</div></div>
            <div class="stepper">
              <button class="icon-btn" data-act="pt" data-id="${p.id}" data-d="-1" ${v ? "" : "disabled"}>−</button>
              <span class="num ${v ? "accent" : "zero"}">${v}</span>
              <button class="icon-btn dark" data-act="pt" data-id="${p.id}" data-d="1">+</button>
            </div>
          </li>`;
        }).join("")}</ul></div>
        <button class="btn accent block mt-l" data-act="saveRound" ${total ? "" : "disabled"}>${d.id ? "Spara ändringar" : "Spara omgång"} · ${total} p</button>
        ${d.id ? `<button class="btn ghost block mt" data-act="deleteRound" data-id="${d.id}">Ta bort omgången</button>` : ""}
      </div>
      <div class="section">
        <div class="section-head"><span class="eyebrow">Inlagda omgångar · tryck för att ändra</span></div>
        <div class="card">${rounds.length ? `<ul class="list">${rounds.map((r) => roundRow(r, true)).join("")}</ul>` : `<div class="empty">Inga omgångar än</div>`}</div>
      </div>`;
  }

  const FINE_PRESETS = [
    ["Försenad träning", 1], ["Försenad match", 2], ["Glömt utrustning", 1], ["Ej meddelat frånvaro", 2],
  ];
  let fineDraft = { pid: "", reason: FINE_PRESETS[0][0], amount: FINE_PRESETS[0][1], date: today() };

  function adminBoter() {
    if (!data.players.length) return `<div class="hint">Lägg till spelare först under <b>Spelare</b>.</div>`;
    const players = [...data.players].sort((a, b) => a.name.localeCompare(b.name, "sv"));
    const table = fineTable();
    const log = [...data.fines].sort(byDateDesc).slice(0, 25);
    return `
      <form class="card pad" id="fineForm">
        <div class="eyebrow">Ny bot</div>
        <label class="field"><span>Spelare</span>
          <select class="input" name="pid" required>
            <option value="">Välj spelare…</option>
            ${players.map((p) => `<option value="${p.id}" ${fineDraft.pid === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
          </select>
        </label>
        <div class="field"><span>Anledning</span></div>
        <div class="chips">
          ${FINE_PRESETS.map(([r, a]) => `<button type="button" class="btn small ${fineDraft.reason === r ? "" : "ghost"}" data-act="finePreset" data-r="${esc(r)}" data-a="${a}">${esc(r)}</button>`).join("")}
        </div>
        <input class="input mt" name="reason" value="${esc(fineDraft.reason)}" placeholder="Eller skriv egen anledning">
        <div class="inline mt end">
          <label class="field"><span>Datum</span><input class="input" type="date" name="date" value="${esc(fineDraft.date)}"></label>
          <div class="field shrink"><span>Bärs</span>
            <div class="stepper tall">
              <button type="button" class="icon-btn" data-act="fineAmt" data-d="-1">−</button>
              <span class="num" id="fineAmt">${fineDraft.amount}</span>
              <button type="button" class="icon-btn dark" data-act="fineAmt" data-d="1">+</button>
            </div>
          </div>
        </div>
        <button class="btn accent block mt-l" type="submit">Lägg till bot</button>
      </form>

      <div class="section">
        <div class="section-head"><span class="eyebrow">Höj / sänk skuld</span></div>
        <div class="hint mb">− registrerar att spelaren betalat 1 bärs. + lägger på 1 bärs.</div>
        <div class="card"><ul class="list">${table.map((t) => `
          <li class="row compact">
            <div class="grow"><div class="title">${esc(t.player.name)}</div></div>
            <div class="stepper">
              <button class="icon-btn" data-act="adjFine" data-id="${t.player.id}" data-d="-1">−</button>
              <span class="num ${t.balance > 0 ? "accent" : "muted"}">${t.balance}</span>
              <button class="icon-btn dark" data-act="adjFine" data-id="${t.player.id}" data-d="1">+</button>
            </div>
          </li>`).join("")}</ul></div>
      </div>

      <div class="section">
        <div class="section-head"><span class="eyebrow">Historik</span></div>
        <div class="card">${log.length ? `<ul class="list">${log.map((f) => `
          <li class="row">
            <div class="grow"><div class="title">${esc(playerName(f.pid))}</div>
            <div class="sub">${esc(f.reason || "")} · ${fmtDate(f.date)}</div></div>
            <span class="value ${f.amount < 0 ? "muted" : "accent"}">${f.amount > 0 ? "+" : "−"}${Math.abs(f.amount)}</span>
            <button class="icon-btn danger" data-act="deleteFine" data-id="${f.id}" aria-label="Ta bort">${ICON.trash}</button>
          </li>`).join("")}</ul>` : `<div class="empty">Inga böter än</div>`}</div>
      </div>`;
  }

  let resultDraft = null;
  const newResultDraft = () => ({ id: null, opponent: "", date: today(), home: true, us: 0, them: 0, stats: {} });

  function adminResults() {
    const d = resultDraft || (resultDraft = newResultDraft());
    const results = [...data.results].sort(byDateDesc);
    const players = [...data.players].sort((a, b) => a.name.localeCompare(b.name, "sv"));
    const goals = Object.values(d.stats).reduce((s, v) => s + Number(v.g || 0), 0);
    const step = (act, attrs, v, min) => `
      <div class="stepper">
        <button type="button" class="icon-btn" data-act="${act}" ${attrs} data-d="-1" ${v > min ? "" : "disabled"}>−</button>
        <span class="num ${v ? "accent" : "zero"}">${v}</span>
        <button type="button" class="icon-btn dark" data-act="${act}" ${attrs} data-d="1">+</button>
      </div>`;
    return `
      <div class="card pad">
        <div class="section-head flush"><span class="eyebrow">${d.id ? "Redigera match" : "Ny match"}</span>
          ${d.id ? `<a href="#" data-act="cancelResult">Avbryt</a>` : ""}</div>
        <label class="field"><span>Motståndare</span><input class="input" id="resOpp" value="${esc(d.opponent)}" autocomplete="off" placeholder="t.ex. IFK Exempel"></label>
        <div class="inline mt">
          <label class="field"><span>Datum</span><input class="input" type="date" id="resDate" value="${esc(d.date)}"></label>
          <div class="field"><span>Plats</span>
            <div class="seg">
              <button type="button" data-act="resHome" data-v="1" class="${d.home ? "on" : ""}">Hemma</button>
              <button type="button" data-act="resHome" data-v="0" class="${d.home ? "" : "on"}">Borta</button>
            </div>
          </div>
        </div>
        <div class="score-edit mt-l">
          <div class="score-side"><span>${esc(data.teamName)}</span>${step("resScore", 'data-k="us"', d.us, 0)}</div>
          <div class="score-dash">–</div>
          <div class="score-side"><span>${esc(d.opponent || "Motståndare")}</span>${step("resScore", 'data-k="them"', d.them, 0)}</div>
        </div>
        ${players.length ? `
        <div class="field"><span>Mål & assist</span></div>
        <div class="card inset">
          <div class="row compact stat-head"><div class="grow"></div><div class="col">Mål</div><div class="col">Assist</div></div>
          <ul class="list">${players.map((p) => {
            const st = d.stats[p.id] || {};
            return `<li class="row compact">
              <div class="grow"><div class="title" title="${esc(p.name)}">${esc(shortName(p.name))}</div></div>
              ${step("resStat", `data-id="${p.id}" data-k="g"`, st.g || 0, 0)}
              ${step("resStat", `data-id="${p.id}" data-k="a"`, st.a || 0, 0)}
            </li>`;
          }).join("")}</ul>
        </div>
        <div class="hint mt ${goals > d.us ? "warn" : ""}">${goals} av ${d.us} mål har en målskytt${goals > d.us ? " – fler målskyttar än gjorda mål" : ""}</div>` : ""}
        <button class="btn accent block mt-l" data-act="saveResult">${d.id ? "Spara ändringar" : "Spara match"}</button>
        ${d.id ? `<button class="btn ghost block mt" data-act="deleteResult" data-id="${d.id}">Ta bort matchen</button>` : ""}
      </div>
      <div class="section">
        <div class="section-head"><span class="eyebrow">Inlagda matcher · tryck för att ändra</span></div>
        <div class="card">${results.length ? `<ul class="list">${results.map((r) => `
          <li class="row tap" data-act="editResult" data-id="${r.id}">
            <div class="grow"><div class="title">${r.home ? "" : "@ "}${esc(r.opponent)}</div>
            <div class="sub">${fmtDate(r.date)}${scorersText(r) ? " · ⚽ " + esc(scorersText(r)) : ""}</div></div>
            <span class="pill ${outcome(r).cls}">${r.us}–${r.them}</span>
            ${ICON.chevron}
          </li>`).join("")}</ul>` : `<div class="empty">Inga matcher än</div>`}</div>
      </div>`;
  }

  // ── Dela-bilder (9:16 för Snapchat/Instagram story) ──
  let shareKind = "pinne";
  const SHARE_KINDS = [["pinne", "Pinneligan"], ["mal", "Skytteliga"], ["boter", "Böter"], ["match", "Senaste match"]];

  function adminShare() {
    return `
      <div class="card pad">
        <div class="eyebrow">Välj bild</div>
        <div class="chips mt">
          ${SHARE_KINDS.map(([k, l]) => `<button type="button" class="btn small ${shareKind === k ? "" : "ghost"}" data-act="shareKind" data-v="${k}">${l}</button>`).join("")}
        </div>
        <div class="share-preview mt-l"><canvas id="shareCanvas" width="1080" height="1920"></canvas></div>
        <div class="inline mt-l">
          <button class="btn accent" data-act="shareImage">Dela</button>
          <button class="btn ghost" data-act="saveImage">Spara bild</button>
        </div>
        <div class="hint mt">På mobilen öppnar <b>Dela</b> telefonens delningsmeny – välj Snapchat. Annars: spara bilden och skicka den från kamerarullen.</div>
      </div>`;
  }

  function drawShare() {
    const cv = $("#shareCanvas");
    if (!cv) return;
    const c = cv.getContext("2d");
    const W = 1080, H = 1920, F = '"Helvetica Neue", Helvetica, Arial, sans-serif';
    const BLUE = "#2158E8", POWDER = "#BFDDF0";
    // bakgrund
    c.fillStyle = "#0B0B0C"; c.fillRect(0, 0, W, H);
    let g = c.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.95);
    g.addColorStop(0, "rgba(33,88,232,.95)"); g.addColorStop(0.5, "rgba(33,88,232,.3)"); g.addColorStop(1, "rgba(33,88,232,0)");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    g = c.createRadialGradient(W * 0.1, H * 1.02, 0, W * 0.1, H * 1.02, W * 0.9);
    g.addColorStop(0, "rgba(191,221,240,.28)"); g.addColorStop(1, "rgba(191,221,240,0)");
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    const text = (t, x, y, size, weight = 800, color = "#fff", align = "left", maxW) => {
      c.font = `${weight} ${size}px ${F}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = "alphabetic";
      t = String(t);
      if (maxW) while (c.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -2) + "…";
      c.fillText(t, x, y);
    };
    const spaced = (t, x, y, size, color) => { c.save(); c.letterSpacing = "6px"; text(t.toUpperCase(), x, y, size, 700, color); c.restore(); };
    const circle = (x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };
    const rrect = (x, y, w, h, r, fill) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); };

    const PAD = 90;
    // header
    c.beginPath(); c.roundRect(PAD, 150, 64, 64, 18);
    const lg = c.createRadialGradient(PAD + 20, 170, 0, PAD + 32, 182, 60);
    lg.addColorStop(0, "#5B8BFF"); lg.addColorStop(0.5, BLUE); lg.addColorStop(1, "#0B0B0C"); c.fillStyle = lg; c.fill();
    text(data.teamName, PAD + 90, 198, 44, 800);
    const dateStr = new Date().toLocaleDateString("sv-SE", { day: "numeric", month: "long", year: "numeric" });

    const list = (title, sub, rows, valueLabel) => {
      spaced(sub, PAD, 340, 30, "rgba(255,255,255,.65)");
      text(title, PAD, 450, 112, 800);
      const top = 540, rowH = 104, max = 11;
      if (!rows.length) { text("Inget att visa än", PAD, top + 120, 44, 600, "rgba(255,255,255,.6)"); return; }
      rows.slice(0, max).forEach((r, i) => {
        const y = top + i * rowH;
        if (i < 3) rrect(PAD - 20, y, W - 2 * PAD + 40, rowH - 14, 28, i === 0 ? "rgba(33,88,232,.95)" : "rgba(255,255,255,.08)");
        else rrect(PAD - 20, y, W - 2 * PAD + 40, rowH - 14, 28, "rgba(255,255,255,.04)");
        const cy = y + (rowH - 14) / 2;
        circle(PAD + 34, cy, 30, i === 0 ? "#fff" : i === 1 ? POWDER : i === 2 ? "rgba(191,221,240,.55)" : "rgba(255,255,255,.12)");
        text(r.rank, PAD + 34, cy + 11, 30, 800, i < 3 ? "#0B0B0C" : "#fff", "center");
        text(r.name, PAD + 90, cy + 8, 40, 700, "#fff", "left", W - 2 * PAD - 330);
        if (r.sub) text(r.sub, W - PAD - 150, cy + 8, 28, 600, "rgba(255,255,255,.6)", "right");
        text(r.value, W - PAD - 40, cy + 14, 52, 800, "#fff", "right");
        text(valueLabel, W - PAD, cy + 14, 26, 600, "rgba(255,255,255,.6)", "right");
      });
      if (rows.length > max) text(`+ ${rows.length - max} till`, PAD, top + max * rowH + 40, 30, 600, "rgba(255,255,255,.5)");
    };

    if (shareKind === "pinne") {
      const rows = pinneTable().filter((t) => t.pts > 0).map((t) => ({ rank: t.rank, name: t.player.name, value: t.pts }));
      list("Pinneligan", "Ställning · " + dateStr, rows, "p");
    } else if (shareKind === "mal") {
      const rows = rankBy(playerStats(), "g").filter((t) => t.g || t.a).map((t) => ({ rank: t.rank, name: t.player.name, value: t.g, sub: `${t.a} ass` }));
      list("Skytteliga", "Mål & assist · " + dateStr, rows, "mål");
    } else if (shareKind === "boter") {
      const rows = fineTable().filter((t) => t.balance > 0).map((t, i) => ({ rank: i + 1, name: t.player.name, value: t.balance }));
      list("Bärslistan", "Obetalda böter · " + dateStr, rows, "bärs");
    } else {
      const r = latestResult();
      spaced("Slutresultat", PAD, 340, 30, "rgba(255,255,255,.65)");
      if (!r) { text("Ingen match inlagd än", PAD, 460, 56, 700); }
      else {
        const o = outcome(r);
        const homeName = r.home ? data.teamName : r.opponent, awayName = r.home ? r.opponent : data.teamName;
        text(homeName, W / 2, 560, 56, 700, "#fff", "center", W - 2 * PAD);
        text(`${r.home ? r.us : r.them}–${r.home ? r.them : r.us}`, W / 2, 860, 300, 800, "#fff", "center");
        text(awayName, W / 2, 1000, 56, 700, "#fff", "center", W - 2 * PAD);
        const pillW = 260;
        rrect(W / 2 - pillW / 2, 1060, pillW, 76, 38, o.cls === "win" ? POWDER : o.cls === "loss" ? "#fff" : "rgba(255,255,255,.18)");
        text(o.label, W / 2, 1111, 36, 800, o.cls === "draw" ? "#fff" : "#0B0B0C", "center");
        text(`${fmtDate(r.date)} · ${r.home ? "Hemma" : "Borta"}`, W / 2, 1210, 34, 600, "rgba(255,255,255,.65)", "center");
        const st = Object.entries(r.stats || {}).filter(([, v]) => v.g || v.a).sort((a, b) => (b[1].g - a[1].g) || (b[1].a - a[1].a));
        if (st.length) {
          spaced("Målskyttar & assist", PAD, 1340, 28, "rgba(255,255,255,.65)");
          st.slice(0, 6).forEach(([id, v], i) => {
            const y = 1420 + i * 72;
            text(playerName(id), PAD, y, 40, 700, "#fff", "left", W - 2 * PAD - 300);
            const parts = [v.g ? `${v.g} mål` : "", v.a ? `${v.a} ass` : ""].filter(Boolean).join("  ·  ");
            text(parts, W - PAD, y, 38, 700, "#fff", "right");
          });
        }
      }
    }
    // footer
    text(location.host || "", W / 2, H - 110, 28, 600, "rgba(255,255,255,.45)", "center");
  }

  function shareFile() {
    return new Promise((res) => $("#shareCanvas").toBlob((b) =>
      res(new File([b], `${data.teamName.replace(/\W+/g, "-").toLowerCase()}-${shareKind}-${today()}.png`, { type: "image/png" })), "image/png"));
  }
  function downloadFile(file) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function adminRules() {
    return `
      <form class="card pad" id="rulesForm">
        <label class="field"><span>Regler för pinneligan</span><textarea class="input" name="pinne">${esc(data.rules.pinne)}</textarea></label>
        <label class="field"><span>Regler för böter</span><textarea class="input" name="boter">${esc(data.rules.boter)}</textarea></label>
        <label class="field"><span>Övrigt (valfritt)</span><textarea class="input short" name="ovrigt">${esc(data.rules.ovrigt)}</textarea></label>
        <button class="btn block mt-l" type="submit">Spara regler</button>
      </form>`;
  }

  function adminSettings() {
    return `
      <form class="card pad" id="teamForm">
        <label class="field"><span>Lagnamn</span><input class="input" name="teamName" value="${esc(data.teamName)}" required></label>
        <button class="btn block mt" type="submit">Spara</button>
      </form>
      <form class="card pad mt" id="pwForm">
        <div class="eyebrow">Byt lösenord</div>
        <label class="field"><span>Nytt lösenord</span><input class="input" type="password" name="pw" minlength="4" required autocomplete="new-password"></label>
        <button class="btn block mt" type="submit">Byt lösenord</button>
      </form>
      <div class="card pad mt">
        <div class="eyebrow">Data</div>
        <div class="hint mt ${REMOTE ? "" : "warn"}">${REMOTE
          ? "Synkas med databasen – alla ser samma data."
          : "Datan sparas bara i den här webbläsaren. Fyll i <b>DATABASE_URL</b> i <code>config.js</code> för att spelarna ska se ändringarna."}</div>
        <div class="inline mt">
          <button class="btn ghost" data-act="export">Exportera</button>
          <label class="btn ghost">Importera<input type="file" accept="application/json" id="importFile" hidden></label>
        </div>
        <button class="btn ghost block mt" data-act="newSeason">Ny säsong (nollställ pinne & böter)</button>
      </div>
      <button class="btn block mt-l" data-act="logout">Logga ut</button>`;
  }

  // ─────────────────────────────────────────────────────────
  //  Routing & render
  // ─────────────────────────────────────────────────────────
  function route() {
    const h = location.hash.replace(/^#\/?/, "").split("?")[0];
    return ["pinne", "stats", "boter", "regler", "admin"].includes(h) ? h : "home";
  }

  let lastRoute = null;
  function render() {
    const r = route();
    const app = $("#app");
    const focusedId = document.activeElement && document.activeElement.id;
    app.innerHTML = { home: viewHome, pinne: viewPinne, stats: viewStats, boter: viewBoter, regler: viewRegler, admin: viewAdmin }[r]();
    if (r === "admin" && adminTab === "dela" && isAdmin()) drawShare();
    document.title = (r === "admin" ? "Admin · " : "") + data.teamName;
    $("#teamName").textContent = data.teamName;
    $$("#tabbar a").forEach((a) => a.classList.toggle("on", a.dataset.tab === r));
    $("#adminLink").classList.toggle("active", r === "admin");
    $("#adminLink").setAttribute("href", r === "admin" ? "#/" : "#/admin");
    if (r !== lastRoute) { window.scrollTo(0, 0); lastRoute = r; }
    if (focusedId === "search") { const s = $("#search"); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }

  // ─────────────────────────────────────────────────────────
  //  Händelser
  // ─────────────────────────────────────────────────────────
  document.addEventListener("input", (e) => {
    if (e.target.id === "search") {
      searchQuery = e.target.value;
      $("#searchResults").innerHTML = searchResultsHtml();
    }
    if (e.target.id === "roundDate" && roundDraft) roundDraft.date = e.target.value;
    if (e.target.id === "roundNote" && roundDraft) roundDraft.note = e.target.value;
    if (e.target.id === "resOpp" && resultDraft) resultDraft.opponent = e.target.value;
    if (e.target.id === "resDate" && resultDraft) resultDraft.date = e.target.value;
    if (e.target.closest("#fineForm")) {
      const f = e.target.form;
      fineDraft.pid = f.pid.value; fineDraft.reason = f.reason.value; fineDraft.date = f.date.value;
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.closest("#fineForm")) fineDraft.pid = e.target.form.pid.value;
    if (e.target.id === "importFile") importData(e.target.files[0]);
  });

  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const { act, id } = el.dataset;
    if (el.tagName === "A") e.preventDefault();

    switch (act) {
      case "player": closeSheet(); openPlayer(id); break;
      case "closeSheet": closeSheet(); break;
      case "pinneFilter": pinneFilter = el.dataset.v; render(); break;
      case "adminTab": adminTab = el.dataset.v; render(); break;

      // Spelare
      case "deletePlayer": {
        const p = playerById(id);
        if (!confirm(`Ta bort ${p.name}? Spelarens pinnar och böter tas också bort.`)) return;
        data.players = data.players.filter((x) => x.id !== id);
        data.fines = data.fines.filter((f) => f.pid !== id);
        data.pinne.forEach((r) => delete r.points[id]);
        data.pinne = data.pinne.filter((r) => Object.keys(r.points).length);
        commit(`${p.name} borttagen`);
        break;
      }
      case "renamePlayer": {
        const p = playerById(id);
        const name = prompt("Namn", p.name);
        if (name === null || !name.trim()) return;
        const number = prompt("Tröjnummer (valfritt)", p.number || "");
        p.name = name.trim();
        if (number !== null) p.number = number.trim();
        commit("Sparat");
        break;
      }

      // Pinne
      case "roundType": roundDraft.type = el.dataset.v; render(); break;
      case "pt": {
        const v = Math.max(0, Number(roundDraft.points[id] || 0) + Number(el.dataset.d));
        if (v) roundDraft.points[id] = v; else delete roundDraft.points[id];
        render();
        break;
      }
      case "saveRound": {
        const d = roundDraft;
        const round = { id: d.id || uid(), date: d.date || today(), type: d.type, note: d.note.trim(), points: { ...d.points }, created: Date.now() };
        if (d.id) data.pinne = data.pinne.map((r) => (r.id === d.id ? { ...r, ...round, created: r.created } : r));
        else data.pinne.push(round);
        roundDraft = newRoundDraft(d.type);
        commit(d.id ? "Omgång uppdaterad" : "Pinnar sparade");
        break;
      }
      case "editRound": {
        const r = data.pinne.find((x) => x.id === id);
        roundDraft = { id: r.id, date: r.date, type: r.type, note: r.note || "", points: { ...r.points } };
        render(); window.scrollTo({ top: 0, behavior: "smooth" });
        break;
      }
      case "cancelRound": roundDraft = newRoundDraft(); render(); break;
      case "deleteRound":
        if (!confirm("Ta bort omgången?")) return;
        data.pinne = data.pinne.filter((r) => r.id !== id);
        roundDraft = newRoundDraft();
        commit("Omgång borttagen");
        break;

      // Böter
      case "finePreset":
        fineDraft.reason = el.dataset.r; fineDraft.amount = Number(el.dataset.a);
        render();
        break;
      case "fineAmt":
        fineDraft.amount = Math.max(1, fineDraft.amount + Number(el.dataset.d));
        $("#fineAmt").textContent = fineDraft.amount;
        break;
      case "adjFine": {
        const d = Number(el.dataset.d);
        if (d < 0 && fineBalance(id) <= 0) { toast("Ingen skuld att sänka"); return; }
        data.fines.push({ id: uid(), pid: id, amount: d, reason: d < 0 ? "Betalat" : "Justering", date: today(), created: Date.now() });
        commit(`${playerName(id)}: ${fineBalance(id)} bärs`);
        break;
      }
      case "deleteFine":
        if (!confirm("Ta bort boten?")) return;
        data.fines = data.fines.filter((f) => f.id !== id);
        commit("Bot borttagen");
        break;

      // Resultat
      case "deleteResult":
        if (!confirm("Ta bort matchen?")) return;
        data.results = data.results.filter((r) => r.id !== id);
        resultDraft = newResultDraft();
        commit("Match borttagen");
        break;
      case "statsFilter": statsFilter = el.dataset.v; render(); break;
      case "resHome": resultDraft.home = el.dataset.v === "1"; render(); break;
      case "resScore": {
        const k = el.dataset.k;
        resultDraft[k] = Math.max(0, resultDraft[k] + Number(el.dataset.d));
        render();
        break;
      }
      case "resStat": {
        const st = resultDraft.stats[id] || { g: 0, a: 0 };
        st[el.dataset.k] = Math.max(0, Number(st[el.dataset.k] || 0) + Number(el.dataset.d));
        if (st.g || st.a) resultDraft.stats[id] = st; else delete resultDraft.stats[id];
        render();
        break;
      }
      case "saveResult": {
        const d = resultDraft;
        if (!d.opponent.trim()) { toast("Fyll i motståndare"); $("#resOpp").focus(); return; }
        const res = { id: d.id || uid(), opponent: d.opponent.trim(), date: d.date || today(), home: d.home, us: d.us, them: d.them, stats: JSON.parse(JSON.stringify(d.stats)), created: Date.now() };
        if (d.id) data.results = data.results.map((r) => (r.id === d.id ? { ...res, created: r.created } : r));
        else data.results.push(res);
        resultDraft = newResultDraft();
        commit(d.id ? "Match uppdaterad" : "Match sparad");
        break;
      }
      case "editResult": {
        const r = data.results.find((x) => x.id === id);
        resultDraft = { id: r.id, opponent: r.opponent, date: r.date, home: !!r.home, us: r.us, them: r.them, stats: JSON.parse(JSON.stringify(r.stats || {})) };
        render(); window.scrollTo({ top: 0, behavior: "smooth" });
        break;
      }
      case "cancelResult": resultDraft = newResultDraft(); render(); break;
      case "shareKind": shareKind = el.dataset.v; render(); break;
      case "saveImage": downloadFile(await shareFile()); break;
      case "shareImage": {
        const file = await shareFile();
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: data.teamName }); }
          catch (err) { if (err.name !== "AbortError") downloadFile(file); }
        } else {
          downloadFile(file);
          toast("Bilden sparades – skicka den från kamerarullen");
        }
        break;
      }

      // Inställningar
      case "logout": sessionStorage.removeItem(SESSION_KEY); location.hash = "#/"; toast("Utloggad"); break;
      case "export": exportData(); break;
      case "newSeason":
        if (!confirm("Nollställ alla pinnar och böter? Spelare, regler och resultat behålls. Exportera gärna först.")) return;
        data.pinne = []; data.fines = [];
        commit("Ny säsong startad");
        break;
    }
  });

  document.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const v = (n) => (f[n] ? f[n].value.trim() : "");

    switch (f.id) {
      case "loginForm": {
        const pw = f.pw.value;
        if (!data.adminHash) {
          if (pw !== f.pw2.value) return toast("Lösenorden matchar inte");
          data.adminHash = await sha256(pw);
          sessionStorage.setItem(SESSION_KEY, data.adminHash);
          return commit("Lösenord skapat");
        }
        if ((await sha256(pw)) === data.adminHash) {
          sessionStorage.setItem(SESSION_KEY, data.adminHash);
          toast("Inloggad");
          render();
        } else {
          toast("Fel lösenord");
          f.pw.value = ""; f.pw.focus();
        }
        return;
      }
      case "addPlayerForm": {
        const name = v("name");
        if (!name) return;
        if (data.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return toast("Spelaren finns redan");
        data.players.push({ id: uid(), name, number: v("number") });
        commit(`${name} tillagd`);
        setTimeout(() => { const i = $("#addPlayerForm [name=name]"); i && i.focus(); }, 0);
        return;
      }
      case "fineForm": {
        const pid = f.pid.value;
        if (!pid) return toast("Välj en spelare");
        data.fines.push({ id: uid(), pid, amount: fineDraft.amount, reason: v("reason") || "Böter", date: v("date") || today(), created: Date.now() });
        const name = playerName(pid);
        fineDraft = { ...fineDraft, pid: "" };
        return commit(`+${data.fines[data.fines.length - 1].amount} bärs till ${name}`);
      }
      case "resultForm":
        data.results.push({ id: uid(), opponent: v("opponent"), date: v("date") || today(), home: v("home") === "1", us: Number(v("us")) || 0, them: Number(v("them")) || 0, created: Date.now() });
        return commit("Resultat sparat");
      case "rulesForm":
        data.rules = { pinne: f.pinne.value, boter: f.boter.value, ovrigt: f.ovrigt.value };
        return commit("Regler sparade");
      case "teamForm":
        data.teamName = v("teamName") || "NOL IK";
        return commit("Lagnamn sparat");
      case "pwForm":
        data.adminHash = await sha256(f.pw.value);
        sessionStorage.setItem(SESSION_KEY, data.adminHash);
        return commit("Lösenord bytt");
    }
  });

  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${data.teamName.replace(/\W+/g, "-").toLowerCase()}-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const incoming = normalize(JSON.parse(reader.result));
        if (!confirm("Ersätta all nuvarande data med filens innehåll?")) return;
        incoming.adminHash = data.adminHash; // behåll nuvarande lösenord
        data = incoming;
        commit("Data importerad");
      } catch {
        toast("Ogiltig fil");
      }
    };
    reader.readAsText(file);
  }

  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
  window.addEventListener("hashchange", () => { closeSheet(); render(); });

  // Hämta nytt när man kommer tillbaka till fliken (spelarvyer)
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && REMOTE && route() !== "admin") {
      data = await Store.load();
      render();
    }
  });

  // Start
  (async () => {
    data = await Store.load();
    render();
  })();
})();
