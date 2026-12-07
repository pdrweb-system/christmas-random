/* Christmas Random — main app */
(function () {
  "use strict";
  const { SAMPLE_STUDENTS, SAMPLE_WORDS, loadFromSheet } = window.XmasData;
  const { startSnow, confetti, sound, reduceMotion } = window.XmasFx;
  const $ = (id) => document.getElementById(id);
  const LS = { url: "xmas.sheetUrl", sSheet: "xmas.studentSheet", wSheet: "xmas.wordSheet", cache: "xmas.cache", size: "xmas.size" };

  const GROUP_NAMES = [
    ["ซานต้า", "i-bell"], ["เรนเดียร์", "i-star"], ["ต้นสน", "i-tree"], ["ของขวัญ", "i-gift"],
    ["เกล็ดหิมะ", "i-snow"], ["ลูกกวาด", "i-candy"], ["ถุงเท้าแดง", "i-sock"], ["มนุษย์หิมะ", "i-snowman"],
    ["ดาวประกาย", "i-star"], ["ระฆังทอง", "i-bell"], ["เอลฟ์จิ๋ว", "i-gift"], ["คุกกี้ขิง", "i-snowman"]
  ];

  const state = {
    students: [], words: [],
    absent: new Set(), picked: new Set(), groups: [], groupNames: [],
    cls: "", size: 4,
    cat: "", used: new Set(), history: [],
    busy: false
  };

  /* ---------- utilities ---------- */
  function rand(n) { // unbiased random int [0, n)
    if (window.crypto?.getRandomValues) {
      const buf = new Uint32Array(1), lim = Math.floor(0xffffffff / n) * n;
      do crypto.getRandomValues(buf); while (buf[0] >= lim);
      return buf[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion.matches ? 0 : ms));
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  let toastT;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- data ---------- */
  function setData({ students, words }, label) {
    state.students = students; state.words = words;
    state.absent.clear(); state.used.clear(); state.history = [];
    const classes = [...new Set(students.map((s) => s.cls).filter(Boolean))];
    $("classField").hidden = classes.length < 2;
    $("classSelect").innerHTML = `<option value="">ทุกห้อง</option>` + classes.map((c) => `<option>${esc(c)}</option>`).join("");
    state.cls = classes.length === 1 ? classes[0] : "";
    if (classes.length >= 2) $("classSelect").value = "";
    const cats = [...new Set(words.map((w) => w.cat).filter(Boolean))];
    $("catField").hidden = cats.length < 2;
    $("catSelect").innerHTML = `<option value="">ทุกหมวด</option>` + cats.map((c) => `<option>${esc(c)}</option>`).join("");
    state.cat = "";
    $("dataStatus").textContent = `${label} · นักเรียน ${students.length} · คำศัพท์ ${words.length}`;
    $("dataStatus").title = $("dataStatus").textContent;
    renderHistory(); updateRemain(); resetGroupStage();
  }

  async function loadSheet(url, sName, wName, { silent } = {}) {
    const btn = $("loadSheetBtn");
    btn.disabled = true; const old = btn.innerHTML; btn.innerHTML = "กำลังโหลด...";
    $("sheetError").textContent = "";
    try {
      const data = await loadFromSheet(url, sName, wName);
      localStorage.setItem(LS.url, url); localStorage.setItem(LS.sSheet, sName); localStorage.setItem(LS.wSheet, wName);
      localStorage.setItem(LS.cache, JSON.stringify(data));
      setData(data, "Google Drive");
      if (!silent) { toast(`โหลดสำเร็จ! นักเรียน ${data.students.length} คน คำศัพท์ ${data.words.length} คำ`); sound.bell(); }
      return true;
    } catch (e) {
      $("sheetError").textContent = e.message;
      if (silent) {
        const cache = localStorage.getItem(LS.cache);
        if (cache) { setData(JSON.parse(cache), "ข้อมูลที่บันทึกไว้"); toast("ออฟไลน์: ใช้ข้อมูลล่าสุดที่บันทึกไว้"); }
        else setData({ students: SAMPLE_STUDENTS, words: SAMPLE_WORDS }, "ข้อมูลตัวอย่าง");
      }
      return false;
    } finally { btn.disabled = false; btn.innerHTML = old; }
  }

  /* ---------- tabs ---------- */
  const tabs = [$("tab-groups"), $("tab-words")];
  function selectTab(tab) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    });
    location.hash = tab.id === "tab-words" ? "words" : "groups";
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const n = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
        selectTab(n); n.focus();
      }
    });
  });

  /* ======================= GROUPS (draw ONE group of N students) ======================= */
  function presentStudents() {
    return state.students
      .map((s, i) => ({ ...s, i }))
      .filter((s) => (!state.cls || s.cls === state.cls) && !state.absent.has(s.i));
  }
  function groupPool() {
    const present = presentStudents();
    return $("noRepeatStudents").checked ? present.filter((s) => !state.picked.has(s.i)) : present;
  }
  function chipLabel(s, i) {
    return `${s.name}${state.absent.has(i) ? " (ขาด)" : state.picked.has(i) ? " (ได้กลุ่มแล้ว)" : ""}`;
  }
  function renderRoster() {
    const ul = $("studentChips"); ul.innerHTML = "";
    state.students.forEach((s, i) => {
      if (state.cls && s.cls !== state.cls) return;
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = s.name;
      const sync = () => {
        b.setAttribute("aria-pressed", state.absent.has(i));
        b.classList.toggle("picked", state.picked.has(i) && !state.absent.has(i));
        b.setAttribute("aria-label", chipLabel(s, i));
      };
      sync();
      b.addEventListener("click", () => {
        state.absent.has(i) ? state.absent.delete(i) : state.absent.add(i);
        sync(); updatePreview();
      });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  function updatePreview() {
    const present = presentStudents().length;
    const left = groupPool().length;
    $("presentCount").textContent = present;
    const el = $("groupPreview"), btn = $("groupBtn");
    btn.disabled = state.busy || present === 0;
    if (!present) { el.innerHTML = "ยังไม่มีรายชื่อนักเรียน"; return; }
    if (!left) { el.innerHTML = `ทุกคนได้กลุ่มครบแล้ว!<br>กดสุ่มอีกครั้งเพื่อเริ่มรอบใหม่`; return; }
    const k = Math.min(state.size, left);
    el.innerHTML = k < state.size
      ? `เหลือนักเรียน <strong>${left}</strong> คน<br>จะได้กลุ่มสุดท้าย <strong>${k}</strong> คน`
      : `จะสุ่ม <strong>${k}</strong> คน<br>จากนักเรียนที่ยังเหลือ <strong>${left}</strong> คน`;
  }
  function setSize(v, bump = true) {
    state.size = Math.max(3, Math.min(10, v));
    $("sizeValue").textContent = state.size;
    $("sizeRange").value = state.size;
    $("sizeMinus").disabled = state.size <= 3;
    $("sizePlus").disabled = state.size >= 10;
    localStorage.setItem(LS.size, state.size);
    if (bump) { const o = $("sizeValue"); o.classList.remove("bump"); void o.offsetWidth; o.classList.add("bump"); sound.tick(); }
    updatePreview();
  }
  $("sizeMinus").addEventListener("click", () => setSize(state.size - 1));
  $("sizePlus").addEventListener("click", () => setSize(state.size + 1));
  $("sizeRange").addEventListener("input", (e) => setSize(+e.target.value));
  $("classSelect").addEventListener("change", (e) => { state.cls = e.target.value; renderRoster(); updatePreview(); });
  $("noRepeatStudents").addEventListener("change", updatePreview);

  function resetGroupStage() {
    state.picked.clear(); state.groups = []; state.groupNames = shuffle(GROUP_NAMES);
    $("groupEmpty").hidden = false; $("shuffleShow").hidden = true;
    $("currentGroup").innerHTML = ""; $("groupsGrid").innerHTML = ""; $("pastGroups").hidden = true;
    renderRoster(); updatePreview();
  }

  function groupCard(g, num, big) {
    return `<div class="group-head"><span class="gicon" aria-hidden="true"><svg><use href="#${g.icon}"/></svg></span>
      <span>${esc(g.title)}</span><span class="gnum">${big ? `กลุ่มที่ ${num} · ` : ""}${g.members.length} คน</span></div>
      <ul>${g.members.map((m, mi) => `<li style="animation-delay:${200 + mi * 110}ms"><span class="dot" aria-hidden="true">${mi + 1}</span>${esc(m)}</li>`).join("")}</ul>`;
  }

  async function drawGroup() {
    if (state.busy) return;
    if (!presentStudents().length) return;
    if (!groupPool().length) { state.picked.clear(); renderRoster(); toast("ทุกคนได้กลุ่มครบแล้ว เริ่มรอบใหม่!"); }
    const pool = groupPool();
    state.busy = true; $("groupBtn").disabled = true;

    // 1) suspense: flickering names
    $("groupEmpty").hidden = true; $("currentGroup").innerHTML = "";
    $("shuffleShow").hidden = false;
    const nameEl = $("shuffleName");
    if (!reduceMotion.matches) {
      const t0 = performance.now(); let delay = 50;
      while (performance.now() - t0 < 1800) {
        nameEl.textContent = pool[rand(pool.length)].name;
        sound.tick();
        await wait(delay); delay = Math.min(delay * 1.08, 160);
      }
    }
    $("shuffleShow").hidden = true;

    // 2) pick N students
    const chosen = shuffle(pool).slice(0, Math.min(state.size, pool.length));
    chosen.forEach((s) => state.picked.add(s.i));
    const [title, icon] = state.groupNames[state.groups.length % state.groupNames.length];
    const g = { title: `กลุ่ม${title}`, icon, color: state.groups.length % 8, members: chosen.map((s) => s.name) };
    state.groups.push(g);
    const num = state.groups.length;

    // 3) reveal the group
    const card = document.createElement("div");
    card.className = `group big g-${g.color}`;
    card.innerHTML = groupCard(g, num, true);
    card.setAttribute("aria-label", `กลุ่มที่ ${num} ${g.title}: ${g.members.join(", ")}`);
    $("currentGroup").appendChild(card);
    void card.offsetWidth; card.classList.add("show");
    sound.bell();

    // 4) add to the list of drawn groups
    const li = document.createElement("li");
    li.className = `group g-${g.color} show`;
    li.innerHTML = groupCard(g, num, false);
    $("groupsGrid").prepend(li);
    $("pastGroups").hidden = false;

    renderRoster(); updatePreview();
    await wait(300 + g.members.length * 110);
    sound.jingle(); confetti();
    state.busy = false; updatePreview();
  }
  $("groupBtn").addEventListener("click", drawGroup);
  $("resetGroupsBtn").addEventListener("click", () => { if (state.busy) return; resetGroupStage(); toast("เริ่มสุ่มกลุ่มใหม่ทั้งหมด"); });

  $("copyGroupsBtn").addEventListener("click", async () => {
    const text = state.groups.map((g, i) => `${i + 1}. ${g.title} (${g.members.length} คน)\n` + g.members.map((m, j) => `   ${j + 1}) ${m}`).join("\n")).join("\n\n");
    try { await navigator.clipboard.writeText(text); toast("คัดลอกรายชื่อกลุ่มแล้ว"); }
    catch { toast("คัดลอกไม่ได้ในเบราว์เซอร์นี้"); }
  });

  /* ======================= WORDS ======================= */
  function wordPool() {
    return state.words.map((w, i) => ({ ...w, i })).filter((w) => !state.cat || w.cat === state.cat);
  }
  function available() {
    const pool = wordPool();
    return $("noRepeat").checked ? pool.filter((w) => !state.used.has(w.i)) : pool;
  }
  function updateRemain() {
    const pool = wordPool();
    $("wordRemain").textContent = $("noRepeat").checked
      ? `เหลือ ${available().length} / ${pool.length} คำ`
      : `ทั้งหมด ${pool.length} คำ`;
  }
  function renderHistory() {
    const ol = $("historyList");
    ol.innerHTML = state.history.map((w) => `<li><span class="hw">${esc(w.word)}</span>${w.meaning ? `<span class="hm">${esc(w.meaning)}</span>` : ""}</li>`).join("");
    $("historyEmpty").hidden = state.history.length > 0;
    ol.scrollTop = ol.scrollHeight;
  }
  function showGift() {
    const g = $("giftBtn");
    g.className = "gift idle"; $("wordCard").hidden = true;
  }

  async function drawWord() {
    if (state.busy) return;
    let pool = available();
    if (!pool.length) {
      if (!wordPool().length) { toast("ยังไม่มีคำศัพท์"); return; }
      toast("สุ่มครบทุกคำแล้ว! เริ่มรอบใหม่"); state.used.clear(); pool = available();
    }
    state.busy = true;
    const gift = $("giftBtn");
    $("wordCard").hidden = true; gift.className = "gift";
    void gift.offsetWidth;
    gift.classList.add("shake"); sound.bell();
    await wait(700);
    gift.classList.add("open"); sound.tada();
    await wait(450);
    gift.classList.add("hidden");

    const w = pool[rand(pool.length)];
    state.used.add(w.i); state.history.push(w);
    $("wordBadge").textContent = w.cat || "";
    $("wordText").textContent = w.word;
    $("wordMeaning").textContent = w.meaning || "(ไม่มีความหมายในชีต)";
    const showMeaning = $("autoMeaning").checked;
    $("wordMeaning").hidden = !showMeaning;
    $("meaningBtn").hidden = showMeaning || !w.meaning;
    $("wordCard").hidden = false;
    confetti(90);
    renderHistory(); updateRemain();
    state.busy = false;
    $("nextWordBtn").focus({ preventScroll: true });
  }
  $("giftBtn").addEventListener("click", drawWord);
  $("nextWordBtn").addEventListener("click", drawWord);
  $("meaningBtn").addEventListener("click", () => { $("wordMeaning").hidden = false; $("meaningBtn").hidden = true; sound.bell(); });
  $("noRepeat").addEventListener("change", updateRemain);
  $("catSelect").addEventListener("change", (e) => { state.cat = e.target.value; updateRemain(); });
  $("resetWordsBtn").addEventListener("click", () => {
    state.used.clear(); state.history = []; renderHistory(); updateRemain(); showGift(); toast("เริ่มสุ่มคำศัพท์ใหม่");
  });
  document.addEventListener("keydown", (e) => {
    if ($("panel-words").hidden || $("settingsDialog").open) return;
    if ((e.code === "Space" || e.key === "Enter") && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) {
      e.preventDefault(); drawWord();
    }
  });

  /* ======================= TOP BAR ======================= */
  function syncSoundBtn() {
    const b = $("soundBtn");
    b.querySelector("use").setAttribute("href", sound.muted ? "#i-mute" : "#i-sound");
    b.setAttribute("aria-label", sound.muted ? "เปิดเสียง" : "ปิดเสียง");
    b.setAttribute("aria-pressed", sound.muted);
  }
  $("soundBtn").addEventListener("click", () => { sound.setMuted(!sound.muted); syncSoundBtn(); sound.bell(); });
  $("fullscreenBtn").addEventListener("click", () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  });

  const dlg = $("settingsDialog");
  $("settingsBtn").addEventListener("click", () => {
    $("sheetUrl").value = localStorage.getItem(LS.url) || "";
    $("studentSheet").value = localStorage.getItem(LS.sSheet) || "นักเรียน";
    $("wordSheet").value = localStorage.getItem(LS.wSheet) || "คำศัพท์";
    $("sheetError").textContent = "";
    dlg.showModal();
  });
  $("closeSettings").addEventListener("click", () => dlg.close());
  $("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = $("sheetUrl").value.trim();
    if (!url) { $("sheetError").textContent = "กรุณาวางลิงก์ Google ชีต"; $("sheetUrl").focus(); return; }
    const ok = await loadSheet(url, $("studentSheet").value.trim() || "นักเรียน", $("wordSheet").value.trim() || "คำศัพท์");
    if (ok) dlg.close();
  });
  $("useSampleBtn").addEventListener("click", () => {
    [LS.url, LS.cache].forEach((k) => localStorage.removeItem(k));
    setData({ students: SAMPLE_STUDENTS, words: SAMPLE_WORDS }, "ข้อมูลตัวอย่าง");
    dlg.close(); toast("ใช้ข้อมูลตัวอย่างแล้ว");
  });

  /* ======================= INIT ======================= */
  startSnow($("snow"));
  syncSoundBtn();
  setSize(+localStorage.getItem(LS.size) || 4, false);
  showGift();
  if (location.hash === "#words") selectTab($("tab-words"));

  // A link can carry the sheet: ?sheet=<id or url>&students=<tab>&words=<tab>
  const params = new URLSearchParams(location.search);
  const url = params.get("sheet") || localStorage.getItem(LS.url);
  const sName = params.get("students") || localStorage.getItem(LS.sSheet) || "นักเรียน";
  const wName = params.get("words") || localStorage.getItem(LS.wSheet) || "คำศัพท์";
  if (url) {
    $("dataStatus").textContent = "กำลังโหลดจาก Google Drive...";
    loadSheet(url, sName, wName, { silent: true });
  } else {
    setData({ students: SAMPLE_STUDENTS, words: SAMPLE_WORDS }, "ข้อมูลตัวอย่าง");
  }
})();
