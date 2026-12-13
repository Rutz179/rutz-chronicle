/* Rutz's Session Chronicle — viewer. Works on a web host and from a local folder (file://). */
(function () {
  "use strict";

  const EMBED = window.CHRONICLE_EMBED || null;
  const IS_HTTP = /^https?:$/.test(location.protocol);
  const store = { catalog: undefined, sessions: {}, waiting: {} };

  /* ---------- i18n ---------- */
  const NAV = (navigator.language || "en").toLowerCase();
  const LANG = NAV.startsWith("ko") ? "ko" : NAV.startsWith("ja") ? "ja" : "en";
  const STR = {
    ko: {
      brand: "세션 기록", campaigns: "캠페인", sessions: "세션", empty: "아직 발행된 세션이 없어요.",
      emptyHint: "Foundry에서 채팅 입력창 위 책 아이콘 → '사이트에 발행'을 누르면 여기에 나타납니다.",
      msgs: "메시지", rolls: "굴림", duration: "진행", all: "전체", story: "이야기", talk: "대화", rollsOnly: "굴림",
      everyone: "모든 화자", search: "검색", searchCampaign: "이 캠페인 전체에서 검색", results: "결과",
      noResults: "결과 없음", toc: "목차", expandAll: "카드 펼치기", collapseAll: "카드 접기",
      saveHtml: "HTML로 저장", saveZip: "전체 내려받기", theme: "테마", back: "목록",
      combat: "전투", combatStart: "전투 시작", rest: "휴식", whisper: "귓속말", blind: "블라인드",
      legacy: "예전 txt에서 가져온 기록이라 판정 이름·성공도 같은 정보가 일부 없어요.",
      loading: "불러오는 중…", loadFail: "세션 파일을 불러오지 못했어요.", nat: "d20",
      crit: "대성공", success: "성공", failure: "실패", fumble: "대실패", vs: "DC", target: "대상",
      h: "시간", m: "분", searching: "검색 중", building: "만드는 중…", searchHits: "{n}개 일치",
      sessionCount: "세션 {n}개", lastPlayed: "최근", cast: "등장", openMenu: "메뉴", details: "자세히", fsDown: "글자 작게", fsUp: "글자 크게", fsGlyph: "가", lgScript: "이 언어의 글자로 보기",
      types: { "attack-roll": "공격", "spell-attack-roll": "주문 공격", "damage-roll": "피해", "damage-taken": "받은 피해",
        "saving-throw": "내성", "skill-check": "기술 판정", "perception-check": "지각", initiative: "이니셔티브",
        "flat-check": "단순 판정", "healing-roll": "회복", check: "판정", "counteract-check": "대응 판정" }
    },
    en: {
      brand: "Session Chronicle", campaigns: "Campaigns", sessions: "Sessions", empty: "No sessions published yet.",
      emptyHint: "In Foundry, click the book icon above the chat input and choose 'Publish to site'.",
      msgs: "messages", rolls: "rolls", duration: "length", all: "All", story: "Story", talk: "Talk", rollsOnly: "Rolls",
      everyone: "Everyone", search: "Search", searchCampaign: "Search the whole campaign", results: "results",
      noResults: "No results", toc: "Contents", expandAll: "Expand cards", collapseAll: "Collapse cards",
      saveHtml: "Save as HTML", saveZip: "Download all", theme: "Theme", back: "List",
      combat: "Combat", combatStart: "Combat begins", rest: "Break", whisper: "Whisper", blind: "Blind",
      legacy: "Imported from an old .txt export, so check names and outcomes are partly missing.",
      loading: "Loading…", loadFail: "Couldn't load the session file.", nat: "d20",
      crit: "Critical success", success: "Success", failure: "Failure", fumble: "Critical failure", vs: "DC", target: "target",
      h: "h", m: "m", searching: "Searching", building: "Building…", searchHits: "{n} matches",
      sessionCount: "{n} sessions", lastPlayed: "Last", cast: "Cast", openMenu: "Menu", details: "Details", fsDown: "Smaller text", fsUp: "Larger text", fsGlyph: "A", lgScript: "Show in this language's script",
      types: { "attack-roll": "Attack", "spell-attack-roll": "Spell attack", "damage-roll": "Damage", "damage-taken": "Damage taken",
        "saving-throw": "Save", "skill-check": "Skill check", "perception-check": "Perception", initiative: "Initiative",
        "flat-check": "Flat check", "healing-roll": "Healing", check: "Check", "counteract-check": "Counteract" }
    },
    ja: {
      brand: "セッション記録", campaigns: "キャンペーン", sessions: "セッション", empty: "まだ公開されたセッションがありません。",
      emptyHint: "Foundryでチャット入力欄の上の本のアイコン →「サイトに公開」を押すとここに表示されます。",
      msgs: "メッセージ", rolls: "ロール", duration: "プレイ時間", all: "すべて", story: "物語", talk: "会話", rollsOnly: "ロール",
      everyone: "すべての話者", search: "検索", searchCampaign: "このキャンペーン全体を検索", results: "件",
      noResults: "結果なし", toc: "目次", expandAll: "カードを開く", collapseAll: "カードを閉じる",
      saveHtml: "HTMLで保存", saveZip: "全体をダウンロード", theme: "テーマ", back: "一覧",
      combat: "戦闘", combatStart: "戦闘開始", rest: "休憩", whisper: "ささやき", blind: "ブラインド",
      legacy: "古いtxtから読み込んだ記録のため、判定名や成功度などの情報が一部ありません。",
      loading: "読み込み中…", loadFail: "セッションファイルを読み込めませんでした。", nat: "d20",
      crit: "大成功", success: "成功", failure: "失敗", fumble: "大失敗", vs: "DC", target: "対象",
      h: "時間", m: "分", searching: "検索中", building: "作成中…", searchHits: "{n}件一致",
      sessionCount: "セッション{n}件", lastPlayed: "最新", cast: "登場", openMenu: "メニュー", details: "詳細", fsDown: "文字を小さく", fsUp: "文字を大きく", fsGlyph: "あ", lgScript: "この言語の文字で表示",
      types: { "attack-roll": "攻撃", "spell-attack-roll": "呪文攻撃", "damage-roll": "ダメージ", "damage-taken": "受けたダメージ",
        "saving-throw": "セーヴ", "skill-check": "技能判定", "perception-check": "知覚", initiative: "イニシアチブ",
        "flat-check": "フラット判定", "healing-roll": "回復", check: "判定", "counteract-check": "対抗判定" }
    }
  }[LANG];
  const fmt = (s, d) => s.replace(/\{(\w+)\}/g, (_, k) => d[k]);

  /* ---------- utils ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  const timeOf = (t) => new Date(t).toLocaleTimeString(LANG, { hour: "2-digit", minute: "2-digit" });
  const dur = (ms) => {
    if (!ms || ms < 0) return "";
    const mins = Math.round(ms / 60000), h = Math.floor(mins / 60), m = mins % 60;
    return h ? `${h}${STR.h} ${m}${STR.m}` : `${m}${STR.m}`;
  };
  const initials = (n) => String(n ?? "?").replace(/\(.*\)/, "").trim().slice(0, 2) || "?";
  const imgUrl = (file) => {
    if (!file || file === "missing") return "";
    if (EMBED) return EMBED.images?.[file] || "";
    return `data/img/${file}`;
  };
  const fixImgs = (html) => String(html ?? "").replace(/chr:([\w.-]+)/g, (_, f) => imgUrl(f) || "data:,");
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
  const FS_STEPS = [13, 14, 15, 16, 17, 18, 20, 22, 24];
  const fsNow = () => { const v = Number(lsGet("chronicle.fs")); return FS_STEPS.includes(v) ? v : 15; };
  const fsApply = (px) => document.documentElement.style.setProperty("--fs", `${px}px`);
  function fsStep(dir) {
    const i = FS_STEPS.indexOf(fsNow());
    const px = FS_STEPS[Math.max(0, Math.min(FS_STEPS.length - 1, i + dir))];
    lsSet("chronicle.fs", String(px));
    fsApply(px);
    return px;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => { s.remove(); resolve(); };
      s.onerror = () => { s.remove(); reject(new Error(src)); };
      document.head.appendChild(s);
    });
  }

  /* ---------- data ---------- */
  const Chronicle = window.Chronicle = {
    catalog(d) { store.catalog = d || { campaigns: [] }; },
    session(d) {
      if (!d || !d.campaign) return;
      const key = `${d.campaign.id}/${d.id}`;
      store.sessions[key] = d;
    },
    start
  };

  const camp = (cid) => (store.catalog?.campaigns || []).find((c) => c.id === cid);
  const entryOf = (cid, sid) => camp(cid)?.sessions?.find((s) => s.id === sid);

  async function getSession(cid, sid) {
    const key = `${cid}/${sid}`;
    if (store.sessions[key]) return store.sessions[key];
    if (EMBED) return EMBED.sessions?.[key] || null;
    const e = entryOf(cid, sid);
    if (!e) return null;
    const v = IS_HTTP ? `?v=${encodeURIComponent(store.catalog.updated || "")}` : "";
    await loadScript(e.file + v);
    return store.sessions[key] || null;
  }

  /* ---------- layout ---------- */
  let root, side, main;

  function shell() {
    document.documentElement.dataset.theme = lsGet("chr-theme") || "dark";
    document.body.innerHTML = `
      <div class="app">
        <button class="menu-btn" aria-label="${STR.openMenu}">☰</button>
        <aside class="side"></aside>
        <main class="main"></main>
      </div>`;
    root = $(".app"); side = $(".side"); main = $(".main");
    $(".menu-btn").addEventListener("click", () => root.classList.toggle("open"));
    main.addEventListener("click", () => root.classList.remove("open"));
  }

  function avatar(sp, cls = "av") {
    const url = sp && imgUrl(sp.a);
    return url ? `<img class="${cls}" src="${url}" alt="" loading="lazy">` : `<span class="${cls} ini">${esc(initials(sp?.n))}</span>`;
  }

  function renderSide(route) {
    const cats = store.catalog?.campaigns || [];
    const html = cats.map((c) => {
      const open = route.cid === c.id;
      const list = (c.sessions || []).slice().reverse().map((s) => `
        <a class="sess ${route.sid === s.id && open ? "on" : ""}" href="#/c/${encodeURIComponent(c.id)}/s/${encodeURIComponent(s.id)}">
          <span class="no">${s.no != null ? `#${esc(s.no)}` : "·"}</span>
          <span class="tt">${esc(s.title || s.date || s.id)}</span>
        </a>`).join("");
      return `
        <div class="camp ${open ? "open" : ""}">
          <a class="cname" href="#/c/${encodeURIComponent(c.id)}">${esc(c.name || c.id)} <small>${(c.sessions || []).length}</small></a>
          <div class="slist">${list}</div>
        </div>`;
    }).join("");
    side.innerHTML = `
      <a class="brand" href="#/">${STR.brand}</a>
      <div class="camps">${html || `<p class="mute pad">${STR.empty}</p>`}</div>
      <div class="side-foot">
        ${IS_HTTP && !EMBED && cats.length ? `<button class="ghost" data-act="zip">⬇ ${STR.saveZip}</button>` : ""}
        <button class="ghost" data-act="theme">◐ ${STR.theme}</button>
      </div>`;
    side.querySelector('[data-act="theme"]').addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      lsSet("chr-theme", next);
    });
    side.querySelector('[data-act="zip"]')?.addEventListener("click", (ev) => downloadArchive(ev.currentTarget));
  }

  /* ---------- home & campaign pages ---------- */
  function castRow(files) {
    return (files || []).map((f) => `<img class="mini" src="${imgUrl(f)}" alt="" loading="lazy">`).join("");
  }

  function renderHome() {
    const cats = store.catalog?.campaigns || [];
    if (!cats.length) {
      main.innerHTML = `<div class="emptyp"><h1>${STR.brand}</h1><p>${STR.empty}</p><p class="mute">${STR.emptyHint}</p></div>`;
      return;
    }
    main.innerHTML = `
      <div class="page">
        <h1 class="ptitle">${STR.campaigns}</h1>
        <div class="cards">
          ${cats.map((c) => {
            const ss = c.sessions || [];
            const last = ss[ss.length - 1];
            const cast = [...new Set(ss.slice(-4).flatMap((s) => s.cast || []))].slice(0, 6);
            return `<a class="ccard" href="#/c/${encodeURIComponent(c.id)}">
              <div class="cn">${esc(c.name || c.id)}</div>
              <div class="mute">${fmt(STR.sessionCount, { n: ss.length })}${last ? ` · ${STR.lastPlayed} ${esc(last.date || "")}` : ""}</div>
              <div class="cast">${castRow(cast)}</div>
            </a>`;
          }).join("")}
        </div>
      </div>`;
  }

  function renderCampaign(cid) {
    const c = camp(cid);
    if (!c) return renderHome();
    const ss = (c.sessions || []).slice().reverse();
    main.innerHTML = `
      <div class="page">
        <h1 class="ptitle">${esc(c.name || c.id)}</h1>
        <form class="csearch"><input type="search" placeholder="${STR.searchCampaign}" aria-label="${STR.searchCampaign}"><button>${STR.search}</button></form>
        <div class="cresults"></div>
        <div class="slist2">
          ${ss.map((s) => `
            <a class="scard" href="#/c/${encodeURIComponent(c.id)}/s/${encodeURIComponent(s.id)}">
              <div class="sno">${s.no != null ? `#${esc(s.no)}` : "·"}</div>
              <div class="scb">
                <div class="st">${esc(s.title || s.id)}</div>
                <div class="mute small">${esc(s.date || "")} · ${s.n || 0} ${STR.msgs}${s.start && s.end ? ` · ${dur(s.end - s.start)}` : ""}</div>
                ${s.summary ? `<div class="ssum">${esc(s.summary)}</div>` : ""}
              </div>
              <div class="cast">${castRow(s.cast)}</div>
            </a>`).join("")}
        </div>
      </div>`;
    const form = $(".csearch", main);
    form.addEventListener("submit", (ev) => { ev.preventDefault(); campaignSearch(c, $("input", form).value.trim()); });
  }

  async function campaignSearch(c, q) {
    const box = $(".cresults", main);
    if (!q) { box.innerHTML = ""; return; }
    const ql = q.toLowerCase();
    const hits = [];
    const list = c.sessions || [];
    for (let i = 0; i < list.length; i++) {
      box.innerHTML = `<p class="mute">${STR.searching} ${i + 1}/${list.length}…</p>`;
      let s = null;
      try { s = await getSession(c.id, list[i].id); } catch { s = null; }
      if (!s) continue;
      for (const m of s.msgs) {
        const sp = s.speakers[m.s];
        const text = [m.p?.l, m.h, m.m, plain(m.c), plain(m.f)].filter(Boolean).join(" · ");
        const at = text.toLowerCase().indexOf(ql);
        if (at < 0 && !String(sp?.n || "").toLowerCase().includes(ql)) continue;
        const from = Math.max(0, at - 40);
        hits.push({ s, m, sp, snip: (from ? "…" : "") + text.slice(from, Math.max(at, 0) + q.length + 70) });
        if (hits.length >= 300) break;
      }
      if (hits.length >= 300) break;
    }
    box.innerHTML = `<div class="reslist"><div class="mute small">${fmt(STR.searchHits, { n: hits.length })}</div>
      ${hits.map((h) => `<a class="res" href="#/c/${encodeURIComponent(c.id)}/s/${encodeURIComponent(h.s.id)}/m/${encodeURIComponent(h.m.i)}">
        ${avatar(h.sp, "mini")}<span class="hs">#${esc(h.s.no ?? "")} ${esc(h.s.title || "")}</span>
        <span class="hn">${esc(h.sp?.n || "")}</span><span class="ht">${highlightText(h.snip, q)}</span></a>`).join("") || `<p class="mute">${STR.noResults}</p>`}</div>`;
  }

  function highlightText(text, q) {
    const t = esc(text), qe = esc(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return t.replace(new RegExp(qe, "gi"), (m) => `<mark>${m}</mark>`);
  }

  /* ---------- session page ---------- */
  const OUT = { criticalSuccess: ["crit", "o-cs"], success: ["success", "o-s"], failure: ["failure", "o-f"], criticalFailure: ["fumble", "o-cf"] };
  const SPEECH = new Set(["ic", "emote", "other"]);

  function rollLine(m) {
    const p = m.p || {};
    const r0 = (m.r || [])[0];
    const label = p.l || STR.types[p.ty] || (m.ini ? STR.types.initiative : "") || r0?.f || "";
    const out = OUT[p.o];
    const total = (m.r || []).map((r) => r.t).join(" / ");
    let nat = "";
    if (p.nat != null) nat = `<span class="nat ${p.nat === 20 ? "n20" : p.nat === 1 ? "n1" : ""}">${STR.nat} ${p.nat}</span>`;
    const isFormula = !p.l && !STR.types[p.ty] && !m.ini;
    return `<div class="rl">
      <span class="lab${isFormula ? " fx" : ""}">${esc(label)}${isFormula ? " =" : ""}</span>
      <span class="tot">${esc(total)}</span>${nat}
      ${p.dc != null ? `<span class="vs">${/attack/.test(p.ty || "") ? "AC" : STR.vs} ${esc(p.dc)}</span>` : ""}
      ${out ? `<span class="out">${STR[out[0]]}</span>` : ""}
      ${p.tg ? `<span class="tg">→ ${esc(p.tg)}</span>` : ""}
      ${p.it && !String(label).includes(p.it) ? `<span class="it">${esc(p.it)}</span>` : ""}
      <button class="more" aria-label="${STR.details}">▾</button>
    </div>`;
  }

  function diceHtml(m) {
    return (m.r || []).map((r) => {
      const dice = (r.d || []).map((d) => `<span class="dset">d${esc(d.n)}: ${d.v.map((v, i) => {
        const cls = [d.x.includes(i) ? "drop" : "", v === d.n ? "max" : "", v === 1 ? "min" : ""].join(" ").trim();
        return `<i class="${cls}">${esc(v)}</i>`;
      }).join("")}</span>`).join(" ");
      return `<div class="dice"><code>${esc(r.f)}</code> = <b>${esc(r.t)}</b> ${dice}</div>`;
    }).join("");
  }

  /* Foundry's raw card HTML loses its CSS here, so reshape the noisy parts once after render. */
  const squash = (t) => String(t || "").replace(/[\s◆◇↺⟲:：]/g, "");
  function tidyDet(det) {
    if (det.dataset.tidy) return;
    det.dataset.tidy = "1";
    // Odds bars (PF2e Chances and similar): children sized by inline % widths.
    for (const el of det.querySelectorAll("div, section")) {
      const kids = [...el.children];
      if (el.classList.contains("pf2e-chances-chatcard-container") || (kids.length >= 2 && kids.every((k) => /%$/.test(k.style?.width || "")))) {
        el.classList.add("pbar");
        el.removeAttribute("style");
        kids.forEach((k) => { k.title = k.textContent.trim(); k.style.removeProperty("color"); });
      }
    }
    // Foundry dice blocks → one compact line each.
    let lines = 0;
    for (const dr of [...det.querySelectorAll(".dice-roll")]) {
      if (dr.parentElement?.closest(".dice-roll")) continue;
      const formula = dr.querySelector(".dice-formula")?.textContent.replace(/\s+/g, " ").trim() || "";
      const totEl = dr.querySelector(".dice-total .total") || dr.querySelector(".dice-total");
      let total = totEl ? totEl.textContent.replace(/\s+/g, " ").trim() : "";
      if (total.length > 12) total = total.split(" ")[0];
      const dice = [...dr.querySelectorAll("li.roll, li.die")].map((li) => {
        const c = li.className || "";
        const cls = [/discard|rerolled|exploded-from/.test(c) ? "drop" : "", /\bmax\b/.test(c) ? "max" : "", /\bmin\b/.test(c) ? "min" : ""].join(" ").trim();
        return `<i class="${cls}" title="${esc((c.match(/\bd\d+\b/) || [""])[0])}">${esc(li.textContent.trim())}</i>`;
      }).join("");
      const old = !!dr.closest("[class*='discard']") || /discard/.test(dr.className);
      const row = document.createElement("div");
      row.className = `dl${old ? " old" : ""}`;
      row.innerHTML = `<code>${esc(formula)}</code>${dice ? `<span class="dset">${dice}</span>` : ""}${total ? `<b>= ${esc(total)}</b>` : ""}`;
      dr.replaceWith(row);
      lines++;
    }
    for (const t of det.querySelectorAll(".dice-tooltip, .dice-result > .dice-formula")) t.remove();
    if (lines) det.querySelectorAll(":scope > .dice").forEach((x) => x.remove());
    // Heading or plain flavor line that repeats the roll line's label.
    const lab = squash(det.closest(".m")?.querySelector(".rl .lab, .ch .lab")?.textContent);
    const fl = det.querySelector(":scope > .fl");
    if (fl && lab && squash(fl.textContent) === lab) fl.remove();
    const head = det.querySelector("h1, h2, h3, h4");
    if (lab.length > 3 && head) {
      const h = squash(head.textContent);
      if (h && (h === lab || h.includes(lab) || lab.includes(h))) head.remove();
    }
    // Wrappers left empty by the above.
    for (const el of [...det.querySelectorAll("div, section, span")].reverse()) {
      if (!el.children.length && !el.textContent.trim() && !el.querySelector("img")) el.remove();
    }
  }

  /* Polyglot language tag; a button that switches the line to the language's font when the font file was shipped. */
  const cssFamily = (f) => String(f ?? "").replace(/[^\p{L}\p{N} _-]/gu, "");
  function lgTag(m, s) {
    if (!m.lg?.n) return "";
    const ff = cssFamily(m.lg.ff);
    if (ff && s.fonts?.[m.lg.ff]) return `<button class="lg" data-ff="${esc(ff)}" title="${esc(STR.lgScript)}" aria-pressed="false">${esc(m.lg.n)}</button>`;
    return `<span class="lg">${esc(m.lg.n)}</span>`;
  }
  function fontFaces(s) {
    return Object.entries(s.fonts || {}).map(([fam, file]) => {
      const ff = cssFamily(fam), url = imgUrl(file);
      return ff && url ? `@font-face{font-family:"${ff}";src:url("${url.replace(/["\\]/g, "")}");font-display:swap}` : "";
    }).join("");
  }

  function msgHtml(m, s) {
    const id = `m-${esc(m.i)}`;
    if (m.lg && m.k !== "roll" && m.k !== "card") {
      const tag = lgTag(m, s);
      if (m.k === "emote") {
        const sp = s.speakers[m.s];
        return `<div class="m k-emote has-lg" id="${id}" data-k="emote">${tag}<em>${esc(sp?.n || "")} <span class="ct">${fixImgs(m.c)}</span></em></div>`;
      }
      const fl = m.f ? `<div class="fl small">${fixImgs(m.f)}</div>` : "";
      return `<div class="m k-${esc(m.k)} has-lg" id="${id}" data-k="${esc(m.k)}">${fl}${tag}<div class="ct">${fixImgs(m.c)}</div></div>`;
    }
    if (m.k === "roll") {
      const out = OUT[m.p?.o];
      const det = `${m.f ? `<div class="fl">${fixImgs(m.f)}</div>` : ""}${m.c && plain(m.c) !== String((m.r || [])[0]?.t) ? `<div class="ct">${fixImgs(m.c)}</div>` : ""}${diceHtml(m)}`;
      return `<div class="m k-roll ${out ? out[1] : ""} ${m.ini ? "ini" : ""}" id="${id}" data-k="roll">${rollLine(m)}<div class="det" hidden>${det}</div></div>`;
    }
    if (m.k === "card") {
      const body = `${m.f ? `<div class="fl">${fixImgs(m.f)}</div>` : ""}${m.c ? `<div class="ct">${fixImgs(m.c)}</div>` : ""}`;
      const short = plain(m.c).length + plain(m.f).length < 160;
      return `<div class="m k-card" id="${id}" data-k="card"><div class="ch"><span class="lab">${esc(m.h || "")}</span><button class="more" aria-label="${STR.details}">▾</button></div><div class="det" ${short ? "" : "hidden"}>${body}</div></div>`;
    }
    if (m.k === "emote") {
      const sp = s.speakers[m.s];
      return `<div class="m k-emote" id="${id}" data-k="emote"><em>${esc(sp?.n || "")} ${fixImgs(m.c)}</em></div>`;
    }
    const fl = m.f ? `<div class="fl small">${fixImgs(m.f)}</div>` : "";
    return `<div class="m k-${esc(m.k)}" id="${id}" data-k="${esc(m.k)}">${fl}<div class="ct">${fixImgs(m.c)}</div></div>`;
  }

  /** Split the log into groups and dividers (chapters, combats, breaks). */
  function structure(s) {
    const items = [];
    const toc = [];
    let g = null, lastT = null, lastIni = -Infinity, combatNo = 0;
    const whKey = (m) => (m.w ? m.w.join(",") : "") + (m.b ? "b" : "");
    for (const m of s.msgs) {
      if (lastT != null && m.t - lastT > 30 * 60000) {
        items.push({ div: "rest", t: m.t, label: `${STR.rest} · ${dur(m.t - lastT)}`, id: `d-${m.i}` });
        toc.push({ type: "rest", label: `${STR.rest} ${dur(m.t - lastT)}`, t: m.t, id: `d-${m.i}` });
        g = null;
      }
      if (m.ini && m.t - lastIni > 10 * 60000) {
        combatNo++;
        items.push({ div: "combat", t: m.t, label: `${STR.combatStart}`, id: `d-${m.i}` });
        toc.push({ type: "combat", label: `${STR.combat} ${combatNo}`, t: m.t, id: `d-${m.i}` });
        g = null;
      }
      if (m.ini) lastIni = m.t;
      lastT = m.t;
      if (m.k === "mark") {
        items.push({ div: "mark", t: m.t, label: m.m || plain(m.c), id: `m-${m.i}`, m });
        toc.push({ type: "mark", label: m.m || plain(m.c), t: m.t, id: `m-${m.i}` });
        g = null;
        continue;
      }
      const kind = m.k === "ooc" ? "ooc" : "main";
      if (g && g.s === m.s && g.kind === kind && g.wh === whKey(m) && m.t - g.last < 5 * 60000) {
        g.msgs.push(m); g.last = m.t;
      } else {
        g = { s: m.s, kind, wh: whKey(m), msgs: [m], last: m.t, t: m.t, u: m.u, w: m.w, b: m.b };
        items.push(g);
      }
    }
    return { items, toc };
  }

  function nameColor(sp, g, s) {
    if (!sp) return "";
    if (sp.t === "pc" || sp.t === "user") {
      const c = s.users?.[g.u]?.c;
      if (c && c !== "#000000") return ` style="--uc:${esc(c)}"`;
    }
    return "";
  }

  function renderLog(s) {
    const { items, toc } = structure(s);
    const html = items.map((it) => {
      if (it.div) return `<div class="div d-${it.div}" id="${esc(it.id)}"><span>${esc(it.label)}</span><time>${timeOf(it.t)}</time></div>`;
      const sp = s.speakers[it.s];
      const who = it.w ? it.w.map((id) => s.users?.[id]?.n).filter(Boolean).join(", ") : "";
      const badge = it.w || it.b ? `<span class="wh">${it.b ? STR.blind : STR.whisper}${who ? ` → ${esc(who)}` : ""}</span>` : "";
      return `<section class="g t-${esc(sp?.t || "npc")} ${it.kind === "ooc" ? "ooc" : ""} ${it.w || it.b ? "is-wh" : ""}" data-s="${esc(it.s)}">
        ${avatar(sp)}
        <div class="gb">
          <header><b class="nm"${nameColor(sp, it, s)}>${esc(sp?.n || "?")}</b><time>${timeOf(it.t)}</time>${badge}</header>
          ${it.msgs.map((m) => msgHtml(m, s)).join("")}
        </div>
      </section>`;
    }).join("");
    return { html, toc };
  }

  function sessionStats(s) {
    let rolls = 0, n20 = 0, n1 = 0;
    const counts = {};
    for (const m of s.msgs) {
      if (m.s && s.speakers[m.s]) counts[m.s] = (counts[m.s] || 0) + 1;
      if (m.k === "roll") { rolls++; if (m.p?.nat === 20) n20++; if (m.p?.nat === 1) n1++; }
    }
    const cast = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k]) => s.speakers[k]).filter((sp) => sp && sp.t !== "gm" && sp.t !== "user");
    return { rolls, n20, n1, cast, counts };
  }

  async function renderSession(cid, sid, mid) {
    main.innerHTML = `<div class="page"><p class="mute">${STR.loading}</p></div>`;
    let s = null;
    try { s = await getSession(cid, sid); } catch { s = null; }
    if (!s) { main.innerHTML = `<div class="page"><p>${STR.loadFail}</p></div>`; return; }
    for (const m of s.msgs) if (m.k === "ooc" && s.speakers[m.s]?.t === "gm") m.k = "ic";
    const st = sessionStats(s);
    const { html, toc } = renderLog(s);
    const speakerOpts = Object.entries(st.counts).sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `<option value="${esc(k)}">${esc(s.speakers[k]?.n || k)} (${n})</option>`).join("");
    main.innerHTML = `
      <div class="sess-page">
        <header class="shead">
          <a class="crumb" href="#/c/${encodeURIComponent(s.campaign.id)}">← ${esc(s.campaign.name)}</a>
          <h1>${s.no != null ? `<span class="hno">#${esc(s.no)}</span> ` : ""}${esc(s.title || s.date || "")}</h1>
          <div class="mute">${esc(s.date || "")} · ${s.msgs.length} ${STR.msgs} · ${STR.rolls} ${st.rolls}
            ${st.n20 ? ` · <span class="n20">20 ×${st.n20}</span>` : ""}${st.n1 ? ` · <span class="n1">1 ×${st.n1}</span>` : ""}
            ${s.start && s.end ? ` · ${STR.duration} ${dur(s.end - s.start)}` : ""}</div>
          ${s.summary ? `<p class="sum">${esc(s.summary)}</p>` : ""}
          ${s.legacy ? `<p class="legacy">${STR.legacy}</p>` : ""}
        </header>
        <div class="bar">
          <div class="seg" role="tablist">
            <button data-mode="all" class="on">${STR.all}</button><button data-mode="story">${STR.story}</button><button data-mode="talk">${STR.talk}</button><button data-mode="rolls">${STR.rollsOnly}</button>
          </div>
          <select class="who" aria-label="${STR.everyone}"><option value="">${STR.everyone}</option>${speakerOpts}</select>
          <div class="sbox"><input type="search" placeholder="${STR.search}" aria-label="${STR.search}"><span class="cnt"></span><button class="prev" aria-label="prev">↑</button><button class="next" aria-label="next">↓</button></div>
          <span class="fsz"><button data-fs="-1" title="${STR.fsDown}" aria-label="${STR.fsDown}">${STR.fsGlyph}−</button><button data-fs="1" title="${STR.fsUp}" aria-label="${STR.fsUp}">${STR.fsGlyph}+</button></span>
          <button class="ghost tgl">${STR.expandAll}</button>
          ${toc.length ? `<button class="ghost tocbtn">${STR.toc}</button>` : ""}
          ${IS_HTTP && !EMBED ? `<button class="ghost savehtml">⬇ ${STR.saveHtml}</button>` : ""}
        </div>
        <div class="sbody">
          ${s.fonts ? `<style>${fontFaces(s)}</style>` : ""}<div class="log">${html}</div>
          ${toc.length ? `<nav class="toc"><div class="toch">${STR.toc}</div>${toc.map((x) => `<a href="#" data-to="${esc(x.id)}" class="tc-${x.type}"><span>${esc(x.label)}</span><time>${timeOf(x.t)}</time></a>`).join("")}</nav>` : ""}
        </div>
      </div>`;
    wireSession(s, mid);
  }

  function wireSession(s, mid) {
    const page = $(".sess-page", main);
    const log = $(".log", page);
    const state = { mode: "all", who: "", q: "", hits: [], at: -1, expanded: false };
    log.querySelectorAll(".det").forEach(tidyDet);

    log.addEventListener("click", (ev) => {
      const lg = ev.target.closest("button.lg");
      if (lg) {
        const m = lg.closest(".m"), on = !m.classList.contains("scripted");
        m.classList.toggle("scripted", on);
        lg.setAttribute("aria-pressed", String(on));
        m.querySelectorAll(".ct").forEach((c) => { c.style.fontFamily = on ? `"${lg.dataset.ff}"` : ""; });
        return;
      }
      const btn = ev.target.closest(".more, .rl, .ch");
      if (!btn) return;
      const m = btn.closest(".m");
      const det = m && $(".det", m);
      if (!det) return;
      det.hidden = !det.hidden;
      m.classList.toggle("open", !det.hidden);
    });

    const apply = () => {
      const kinds = { all: null, story: new Set(["ic", "emote", "other", "card"]), talk: new Set(["ic", "emote", "ooc", "other"]), rolls: new Set(["roll"]) }[state.mode];
      for (const g of log.querySelectorAll(".g")) {
        let any = false;
        const whoOk = !state.who || g.dataset.s === state.who;
        for (const m of g.querySelectorAll(".m")) {
          const ok = whoOk && (!kinds || kinds.has(m.dataset.k));
          m.classList.toggle("hide", !ok);
          if (ok) any = true;
        }
        g.classList.toggle("hide", !any);
      }
      log.querySelectorAll(".d-combat,.d-rest").forEach((d) => d.classList.toggle("hide", state.mode === "talk"));
    };

    page.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
      page.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b));
      state.mode = b.dataset.mode;
      apply();
    }));
    $(".who", page).addEventListener("change", (ev) => { state.who = ev.target.value; apply(); });
    page.querySelectorAll(".fsz button").forEach((b) => b.addEventListener("click", () => fsStep(Number(b.dataset.fs))));

    $(".tgl", page).addEventListener("click", (ev) => {
      state.expanded = !state.expanded;
      log.querySelectorAll(".m .det").forEach((d) => { d.hidden = !state.expanded; d.closest(".m").classList.toggle("open", state.expanded); });
      ev.currentTarget.textContent = state.expanded ? STR.collapseAll : STR.expandAll;
    });

    page.querySelector(".tocbtn")?.addEventListener("click", () => page.classList.toggle("toc-open"));
    page.querySelectorAll(".toc a").forEach((a) => a.addEventListener("click", (ev) => {
      ev.preventDefault();
      page.classList.remove("toc-open");
      jump(document.getElementById(a.dataset.to));
    }));

    // search
    const sbox = $(".sbox", page), input = $("input", sbox), cnt = $(".cnt", sbox);
    const clearMarks = () => {
      log.querySelectorAll("mark.q").forEach((mk) => mk.replaceWith(document.createTextNode(mk.textContent)));
      log.normalize();
      log.querySelectorAll(".m.hit").forEach((m) => m.classList.remove("hit", "cur"));
    };
    const runSearch = () => {
      clearMarks();
      state.q = input.value.trim();
      state.hits = []; state.at = -1;
      if (!state.q) { cnt.textContent = ""; return; }
      const q = state.q.toLowerCase();
      const names = log.querySelectorAll(".g");
      for (const g of names) {
        const nm = $(".nm", g)?.textContent.toLowerCase() || "";
        for (const m of g.querySelectorAll(".m")) {
          if (!(m.textContent.toLowerCase().includes(q) || nm.includes(q))) continue;
          m.classList.add("hit");
          state.hits.push(m);
          const walker = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
          const nodes = [];
          while (walker.nextNode()) nodes.push(walker.currentNode);
          for (const node of nodes) {
            const txt = node.nodeValue, low = txt.toLowerCase();
            let i = low.indexOf(q);
            if (i < 0) continue;
            const frag = document.createDocumentFragment();
            let last = 0;
            while (i >= 0) {
              frag.append(txt.slice(last, i));
              const mk = document.createElement("mark"); mk.className = "q"; mk.textContent = txt.slice(i, i + q.length);
              frag.append(mk);
              last = i + q.length;
              i = low.indexOf(q, last);
            }
            frag.append(txt.slice(last));
            node.replaceWith(frag);
          }
        }
      }
      cnt.textContent = state.hits.length ? `0/${state.hits.length}` : STR.noResults;
      if (state.hits.length) step(1);
    };
    const step = (d) => {
      if (!state.hits.length) return;
      state.hits[state.at]?.classList.remove("cur");
      state.at = (state.at + d + state.hits.length) % state.hits.length;
      const m = state.hits[state.at];
      m.classList.add("cur");
      const det = m.querySelector(".det");
      if (det && det.hidden && det.querySelector("mark.q")) { det.hidden = false; m.classList.add("open"); }
      cnt.textContent = `${state.at + 1}/${state.hits.length}`;
      jump(m, false);
    };
    let timer = null;
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(runSearch, 250); });
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); step(ev.shiftKey ? -1 : 1); } });
    $(".prev", sbox).addEventListener("click", () => step(-1));
    $(".next", sbox).addEventListener("click", () => step(1));

    page.querySelector(".savehtml")?.addEventListener("click", (ev) => saveStandalone(s, ev.currentTarget));

    if (mid) {
      const el = document.getElementById(`m-${mid}`);
      if (el) setTimeout(() => jump(el), 50);
    } else {
      main.scrollTop = 0;
    }
  }

  function jump(el, flash = true) {
    if (!el) return;
    const g = el.closest(".g");
    if (g?.classList.contains("hide") || el.classList.contains("hide")) {
      const all = $(".seg button[data-mode='all']", main);
      all?.click();
      const who = $(".who", main);
      if (who && who.value) { who.value = ""; who.dispatchEvent(new Event("change")); }
    }
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    if (flash) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
  }

  /* ---------- downloads ---------- */
  function blobToDataUrl(blob) {
    return new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(""); r.readAsDataURL(blob); });
  }
  function saveBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  const safeJson = (o) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

  async function saveStandalone(s, btn) {
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = STR.building;
    try {
      const [css, js] = await Promise.all(["style.css", "app.js"].map((f) => fetch(f, { cache: "no-store" }).then((r) => r.text())));
      const images = {};
      for (const f of s.images || []) {
        try { images[f] = await blobToDataUrl(await (await fetch(`data/img/${f}`)).blob()); } catch { /* skip */ }
      }
      const c = camp(s.campaign.id) || { id: s.campaign.id, name: s.campaign.name };
      const catalog = { v: 1, campaigns: [{ id: c.id, name: c.name, sessions: [entryOf(s.campaign.id, s.id) || { id: s.id, no: s.no, title: s.title, date: s.date }] }] };
      const embed = { catalog, sessions: { [`${s.campaign.id}/${s.id}`]: s }, images, open: [s.campaign.id, s.id] };
      const title = esc(`${s.campaign.name} — ${s.no != null ? `#${s.no} ` : ""}${s.title || ""}`);
      const html = `<!doctype html>\n<html lang="${LANG}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}</style></head><body><script>window.CHRONICLE_EMBED=${safeJson(embed)};</script><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
      saveBlob(new Blob([html], { type: "text/html" }), `${s.campaign.id}-${s.id}.html`);
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  }

  // Minimal ZIP writer (stored, no compression) for the full local copy
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function makeZip(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = f.data, crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
  }

  async function downloadArchive(btn) {
    const label = btn.textContent;
    btn.disabled = true;
    try {
      const get = async (p) => new Uint8Array(await (await fetch(p, { cache: "no-store" })).arrayBuffer());
      const files = [];
      for (const f of ["index.html", "app.js", "style.css", "data/catalog.js"]) files.push({ name: `chronicle/${f}`, data: await get(f) });
      const imgs = new Set();
      const sessions = (store.catalog?.campaigns || []).flatMap((c) => (c.sessions || []).map((s) => [c.id, s]));
      let i = 0;
      for (const [cid, e] of sessions) {
        btn.textContent = `${STR.building} ${++i}/${sessions.length}`;
        files.push({ name: `chronicle/${e.file}`, data: await get(e.file) });
        const s = await getSession(cid, e.id).catch(() => null);
        (s?.images || []).forEach((f) => imgs.add(f));
      }
      let j = 0;
      for (const f of imgs) {
        if (++j % 20 === 0) btn.textContent = `${STR.building} img ${j}/${imgs.size}`;
        try { files.push({ name: `chronicle/data/img/${f}`, data: await get(`data/img/${f}`) }); } catch { /* skip */ }
      }
      const stamp = new Date().toISOString().slice(0, 10);
      saveBlob(makeZip(files), `chronicle-${stamp}.zip`);
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  }

  /* ---------- router ---------- */
  function parseRoute() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    const r = {};
    for (let i = 0; i < parts.length - 1; i += 2) {
      if (parts[i] === "c") r.cid = parts[i + 1];
      if (parts[i] === "s") r.sid = parts[i + 1];
      if (parts[i] === "m") r.mid = parts[i + 1];
    }
    return r;
  }

  let lastKey = "";
  function route() {
    const r = parseRoute();
    if (EMBED && !r.cid && EMBED.open) { r.cid = EMBED.open[0]; r.sid = EMBED.open[1]; }
    renderSide(r);
    root.classList.remove("open");
    const key = `${r.cid}/${r.sid}`;
    if (r.cid && r.sid) {
      if (key === lastKey && r.mid && $(".sess-page", main)) { jump(document.getElementById(`m-${r.mid}`)); return; }
      lastKey = key;
      renderSession(r.cid, r.sid, r.mid);
    } else {
      lastKey = "";
      if (r.cid) renderCampaign(r.cid); else renderHome();
      main.scrollTop = 0;
    }
    const c = r.cid && camp(r.cid);
    document.title = c ? `${c.name} — ${STR.brand}` : STR.brand;
  }

  function start() {
    if (start.done) return;
    start.done = true;
    fsApply(fsNow());
    if (EMBED) {
      store.catalog = EMBED.catalog;
      Object.assign(store.sessions, EMBED.sessions || {});
    }
    if (store.catalog === undefined) store.catalog = { campaigns: [] };
    shell();
    if (EMBED) document.documentElement.classList.add("embed");
    window.addEventListener("hashchange", route);
    route();
  }

  if (EMBED) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})();
