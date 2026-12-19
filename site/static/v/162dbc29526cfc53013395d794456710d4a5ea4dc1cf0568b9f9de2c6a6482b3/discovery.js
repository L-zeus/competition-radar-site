"use strict";

// Dates in the catalog are sourced facts; their relevance is recomputed from
// the device clock without changing the underlying evidence or portal status.
(() => {
  const api = window.RadarTemporalState;
  const catalog = window.RadarDecisionCatalog;
  if (!api || !catalog || !Array.isArray(catalog.competitions)) return;
  const byId = new Map(catalog.competitions.map((item) => [String(item.id), item]));
  const findEvent = (id) => byId.get(id) || (id.startsWith("g6-") ? byId.get(id.slice(3)) : null);
  const elements = Array.from(document.querySelectorAll("[data-temporal-id]"));
  const home = document.querySelector("[data-temporal-home-list]");
  const homeOrder = new Map(home ? Array.from(home.children).map((child, index) => [child, index]) : []);
  const brief = document.querySelector("[data-brief-ids]");
  const region = document.querySelector("[data-regional-state]");
  function refreshBrief(now) {
    if (region) {
      const state = api.evaluateWindow({closes:region.dataset.regionalState, precision:"date", timezone:"UNKNOWN"}, now, {referenceDate:"2026-12-20"}).state;
      region.textContent = state === "ended" ? "已过节点 · 查延期" : state === "boundary" ? "临近边界 · 查时刻" : "华东赛区 · 查资格";
    }
    if (!brief) return;
    const rows = (brief.dataset.briefIds || "").split("|").map(findEvent).filter(Boolean);
    const states = rows.map(item => api.evaluateCompetition(item, now));
    const amount = name => states.filter(state => state.view === name).length;
    brief.querySelectorAll("[data-total]").forEach(node => { node.textContent = amount(node.dataset.total); });
    const date = new Date(now);
    brief.querySelector("[data-device-day]").textContent = new Intl.DateTimeFormat("zh-CN", {month:"long", day:"numeric",weekday:"long"}).format(date);
    const clockError = states.some(s => s.state === "clock_error");
    const age = document.querySelector("[data-evidence-age]");
    if (age) {
      const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
      const days = (today - Date.parse(age.dataset.evidenceAge + "T00:00:00Z")) / 86400000;
      age.textContent = !clockError && days >= 1 ? "（距今 " + days + " 天）" : "";
    }
    brief.querySelector("[data-brief-title]").textContent = clockError ? "先核对设备日期"
      : amount("open") ? "先核对报名期内的 " + amount("open") + " 场比赛"
      : amount("check") ? "有 " + amount("check") + " 场比赛需核对时间" : "查看已报名后的安排";
    brief.querySelector("[data-brief-advice]").textContent = clockError ? "日期偏离资料范围，暂时无法推断时间状态。"
      : amount("open") ? "打开章程确认适用赛道、校内手续和平台受理情况。"
      : "正式目录暂未确认有比赛处于公布报名期内。先查最新章程和学校通知。";
  }
  function refresh() {
    const now = Date.now();
    refreshBrief(now);
    let changed = false;
    elements.forEach((element) => {
      const event = findEvent(element.dataset.temporalId || "");
      if (!event) return;
      const result = api.evaluateCompetition(event, now);
      const windows = Array.isArray(result.windows) ? result.windows : [];
      const signature = JSON.stringify([result.lifecycle, result.current_opportunity, result.state, result.label, result.registration, windows.map((item) => [item.state, item.label, item.window && item.window.closes])]);
      if (element.dataset.temporalSignature === signature) return;
      element.dataset.temporalSignature = signature;
      element.dataset.temporalState = result.state;
      element.dataset.temporalView = result.view;
      element.dataset.temporalRegistration = result.registration || "unknown";
      element.dataset.temporalArchived = String(result.archived);
      element.dataset.temporalCurrent = String(result.current_opportunity);
      if (element.hasAttribute("data-temporal-current-only")) element.hidden = !result.current_opportunity;
      const next = windows.filter(item => ["upcoming", "within", "boundary"].includes(item.state))
        .sort((a,b) => a.latest - b.latest)[0]?.window;
      const nextDate = next?.closes || "";
      element.dataset.sortDate = nextDate;
      element.querySelectorAll("[data-temporal-next-date]").forEach(node => {
        const scope = next?.scope?.track_scope;
        const range = scope === "regional" ? "区域赛" : scope || "";
        const shown = next?.label || (nextDate && nextDate.replace("T", " ") + (next.timezone && next.timezone !== "UNKNOWN" ? " · " + next.timezone : "（时区未说明）"));
        node.textContent = nextDate ? [range, shown].filter(Boolean).join(" · ") : result.archived ? "—" : "待核对";
      });
      element.querySelectorAll("[data-temporal-summary]").forEach((node) => { node.textContent = result.archived ? "已归档 · " + result.label : result.label; });
      element.querySelectorAll("[data-temporal-window-claim]").forEach((node) => {
        const item = windows.find((entry) => entry.window && String(entry.window.claim_id) === node.dataset.temporalWindowClaim);
        node.textContent = item ? item.label : "时间状态需核对";
      });
      element.querySelectorAll("[data-temporal-scopes]").forEach((node) => {
        node.replaceChildren();
        if (windows.length < 2) return;
        windows.forEach((item) => {
          const raw = item.window || {};
          const scope = raw.scope && raw.scope.track_scope || raw.track_name || "适用范围待核对";
          const line = document.createElement("p");
          line.textContent = `${scope}：${item.label}`;
          node.appendChild(line);
        });
      });
      element.querySelectorAll("[data-temporal-registration-advice]").forEach((node) => {
        node.hidden = result.archived || result.view === "reference";
      });
      if (element.hasAttribute("data-discovery-card")) {
        element.dataset.discoveryRegistration = result.registration || "unknown";
      }
      changed = true;
    });
    if (changed && home) {
      const order = { open: 0, unknown: 1, closed: 2 };
      let shown = 0;
      Array.from(home.querySelectorAll(":scope > [data-temporal-id]")).sort((a, b) =>
        (order[a.dataset.temporalRegistration] ?? 1) - (order[b.dataset.temporalRegistration] ?? 1)
        || (a.dataset.sortDate || "9999").localeCompare(b.dataset.sortDate || "9999")
        || homeOrder.get(a) - homeOrder.get(b)).forEach(card => {
          card.hidden = card.dataset.temporalCurrent !== "true" || !card.dataset.sortDate || shown >= 3;
          if (!card.hidden) shown++;
          home.appendChild(card);
        });
      const empty = document.querySelector("[data-temporal-home-empty]");
      if (empty) empty.hidden = shown > 0;
    }
    if (changed) document.dispatchEvent(new Event("radar-temporal-change"));
  }
  if (elements.length || region || brief) api.onClockChange(refresh);
  refresh();
})();

document.querySelectorAll("[data-discovery-feed]").forEach((feed) => {
  const cards = Array.from(feed.querySelectorAll("[data-discovery-card]"));
  const search = feed.querySelector("[data-discovery-search]");
  const tagSelect = feed.querySelector("[data-discovery-tag-select]");
  const viewSelect = feed.querySelector("[data-discovery-view]");
  const cycleSelect = feed.querySelector("[data-discovery-cycle-filter]");
  const registrationSelect = feed.querySelector("[data-discovery-registration-filter]");
  const verificationSelect = feed.querySelector("[data-discovery-verification-filter]");
  const formatSelect = feed.querySelector("[data-discovery-format-filter]");
  const submissionSelect = feed.querySelector("[data-discovery-submission-filter]");
  const sortSelect = feed.querySelector("[data-discovery-sort]");
  const count = feed.querySelector("[data-discovery-count]");
  const empty = feed.querySelector("[data-discovery-empty]");
  const chips = Array.from(feed.querySelectorAll("[data-discovery-tag]"));
  const clear = feed.querySelector("[data-discovery-clear]");
  const initialOrder = new Map(cards.map((card, index) => [card, index]));
  let activeTag = "";
  const switches = Array.from(feed.querySelectorAll("[data-quick-view]"));
  const inGroup = (card, group) => group === "all" ||
    (group === "archive" ? card.dataset.temporalArchived === "true" :
     group === "current" ? card.dataset.temporalCurrent === "true" : card.dataset.temporalView === group);
  const initial = window.location.hash.slice(1);
  if (viewSelect && switches.some(node => node.dataset.quickView === initial)) viewSelect.value = initial;

  const update = () => {
    const needle = search?.value.trim().toLocaleLowerCase("zh-CN") || "";
    const tag = tagSelect?.value || activeTag;
    const cycle = cycleSelect?.value || "";
    const registration = registrationSelect?.value || "";
    const verification = verificationSelect?.value || "";
    const format = formatSelect?.value || "";
    const submission = submissionSelect?.value || "";
    let visible = 0;
    cards.forEach((card) => {
      const text = (card.dataset.searchText || card.textContent).toLocaleLowerCase("zh-CN");
      const tags = (card.dataset.discoveryTags || "").split("|");
      const matches = (!needle || text.includes(needle))
        && (!tag || tags.includes(tag))
        && (!cycle || card.dataset.discoveryCycle === cycle);
      const view = viewSelect?.value || "all";
      const inView = inGroup(card, view);
      const fullyMatches = matches && inView
        && (!registration || card.dataset.discoveryRegistration === registration)
        && (!verification || card.dataset.discoveryVerification === verification)
        && (!format || card.dataset.discoveryFormat === format)
        && (!submission || card.dataset.discoverySubmission === submission);
      card.hidden = !fullyMatches;
      if (fullyMatches) visible += 1;
    });
    if (count) count.textContent = `显示 ${visible} / ${cards.length} 场`;
    switches.forEach(node => {
      node.setAttribute("aria-pressed", String(node.dataset.quickView === viewSelect.value));
      node.querySelector("span").textContent = cards.filter(card => inGroup(card, node.dataset.quickView)).length;
    });
    if (empty) {
      empty.hidden = visible > 0;
      if (!visible) empty.textContent = viewSelect?.value === "open"
        ? "该筛选下暂未确认有赛事处于公布报名期内。切换到待核验，查看尚缺时间或需要核对的赛道。"
        : "当前条件没有匹配结果。试试切换到全部记录，或清除筛选。";
    }

    if (sortSelect) {
      const list = feed.querySelector(".discovery-grid");
      const mode = sortSelect.value;
      const sorted = [...cards].sort((left, right) => {
        if (mode === "date") {
          const leftDate = left.dataset.sortDate || "9999-12-31";
          const rightDate = right.dataset.sortDate || "9999-12-31";
          const dateDifference = leftDate.localeCompare(rightDate);
          if (dateDifference) return dateDifference;
        } else if (mode === "relevance") {
          const registrationOrder = { open: 0, unknown: 1, closed: 2 };
          const registrationDifference = (registrationOrder[left.dataset.discoveryRegistration] ?? 1)
            - (registrationOrder[right.dataset.discoveryRegistration] ?? 1);
          if (registrationDifference) return registrationDifference;
          const timing = (left.dataset.sortDate || "9999").localeCompare(right.dataset.sortDate || "9999");
          if (timing) return timing;
          const rankDifference = Number(right.dataset.sortRank || 0) - Number(left.dataset.sortRank || 0);
          if (rankDifference) return rankDifference;
        }
        const nameOrder = (left.dataset.sortName || "").localeCompare(right.dataset.sortName || "", "zh-CN", { sensitivity: "base" });
        return nameOrder || initialOrder.get(left) - initialOrder.get(right);
      });
      sorted.forEach((card) => list?.appendChild(card));
    }
    chips.forEach((chip) => chip.classList.toggle("is-active", (chip.dataset.discoveryTag || "") === activeTag));
  };

  switches.forEach(button => button.addEventListener("click", () => {
    viewSelect.value = button.dataset.quickView;
    update();
  }));
  search?.addEventListener("input", update);
  tagSelect?.addEventListener("change", update);
  viewSelect?.addEventListener("change", update);
  cycleSelect?.addEventListener("change", update);
  registrationSelect?.addEventListener("change", update);
  verificationSelect?.addEventListener("change", update);
  formatSelect?.addEventListener("change", update);
  submissionSelect?.addEventListener("change", update);
  sortSelect?.addEventListener("change", update);
  chips.forEach((chip) => chip.addEventListener("click", () => {
    activeTag = chip.dataset.discoveryTag || "";
    if (tagSelect) tagSelect.value = activeTag;
    update();
  }));
  clear?.addEventListener("click", () => {
    if (search) search.value = "";
    if (tagSelect) tagSelect.value = "";
    if (viewSelect) viewSelect.value = "current";
    if (cycleSelect) cycleSelect.value = "";
    if (registrationSelect) registrationSelect.value = "";
    if (verificationSelect) verificationSelect.value = "";
    if (formatSelect) formatSelect.value = "";
    if (submissionSelect) submissionSelect.value = "";
    if (sortSelect) sortSelect.value = "relevance";
    activeTag = "";
    update();
    search?.focus();
  });
  document.addEventListener("radar-temporal-change", update);
  update();
});

document.querySelectorAll("[data-preparation-fit]").forEach((panel) => {
  const form = panel.querySelector("[data-fit-form]");
  const result = panel.querySelector("[data-fit-result]");
  const submit = panel.querySelector("[data-fit-submit]");
  const clear = panel.querySelector("[data-fit-clear]");
  if (!form || !result) return;

  submit?.addEventListener("click", () => {
    const selectedDirection = form.querySelector("[data-fit-direction]")?.value || "";
    const time = form.querySelector("[data-fit-time]")?.value || "";
    const hasProject = Boolean(form.querySelector("[data-fit-project]")?.checked);
    const skillChoices = Array.from(form.querySelectorAll("[data-fit-skill]"));
    const familiar = skillChoices.filter((choice) => choice.checked).map((choice) => choice.value);
    const notYet = skillChoices.filter((choice) => !choice.checked).map((choice) => choice.value);

    const directionMessage = selectedDirection
      ? `方向：你选了“${selectedDirection}”，它与本赛的公开内容方向相符。`
      : "方向：尚未填写兴趣方向。";
    const skillMessage = familiar.length
      ? `你标记了 ${familiar.length} 项熟悉的能力：${familiar.join("、")}。`
      : "你还没有标记熟悉的能力；可以先挑一项最有把握的。";
    const gapMessage = notYet.length
      ? `可以优先了解或补练：${notYet.join("、")}。这些是任务相关能力参考，不是报名硬性条件。`
      : "你已标记所有列出的能力；这不代表官方资格或比赛结果。";
    const projectMessage = hasProject
      ? "你表示已有可复用项目经验，可以检查现有作品能否覆盖本赛任务。"
      : "你表示还没有可复用项目；可以从详情页的第一步准备建议开始。";
    const timeMessage = time
      ? `你填写的可用时间是“${time}”。官方没有公布统一准备工时，这里不会把该数字判为足够或不足。`
      : "可用时间未填写；官方没有公布统一准备工时。";

    result.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = "你的准备参照（本机临时计算）";
    const text = document.createElement("p");
    text.textContent = [directionMessage, skillMessage, gapMessage, projectMessage, timeMessage].join(" ");
    const note = document.createElement("p");
    note.textContent = "这不是资格审核、适合度打分或获奖预测。输入不会保存，刷新页面后清除；正式资格仍以官方规则和现有资格匹配页为准。";
    result.append(heading, text, note);
    result.hidden = false;
  });

  clear?.addEventListener("click", () => {
    form.reset();
    result.replaceChildren();
    result.hidden = true;
  });
});

// Hash links remain usable when their target lives inside an on-demand section.
// Only DOM identifiers are resolved; no personal state is written to the URL.
(() => {
  const reveal = (hash) => {
    if (!hash || hash === '#') return;
    let id;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    if (!target) return;
    let current = target;
    while (current) {
      if (current instanceof HTMLDetailsElement) current.open = true;
      current = current.parentElement;
    }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  };
  window.addEventListener('hashchange', () => reveal(location.hash));
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link) return;
    const url = new URL(link.href, location.href);
    if (url.origin === location.origin && url.pathname === location.pathname) reveal(url.hash);
  });
  reveal(location.hash);
})();
