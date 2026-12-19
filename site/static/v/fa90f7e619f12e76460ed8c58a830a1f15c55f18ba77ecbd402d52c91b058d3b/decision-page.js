(function () {
  "use strict";

  const root = document.querySelector("[data-decision-app]");
  const catalog = window.RadarDecisionCatalog;
  const engine = window.RadarDecisionEngine;
  const intelligence = window.RadarEligibilityIntelligence;
  const campusIntelligence = window.RadarCampusIntelligence;
  const institutionContext = campusIntelligence && campusIntelligence.institution_context;
  if (!root || !catalog || !engine || root.dataset.initialized) return;
  root.dataset.initialized = "true";

  const competitions = Array.isArray(catalog.competitions) ? catalog.competitions : [];
  const compareIds = new Set();
  const planIds = new Set();
  let profile = {};
  let recommendation = null;
  let comparison = null;
  let plan = null;
  const completed = new Set();
  let lastTimeSignature = "";
  let showAll = false;
  const sharedExplanations = new Set();
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const add = (parent, tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined && content !== null) node.textContent = document.body.hasAttribute("data-ux-polish") && !parent.closest?.("details") ? String(content).replaceAll("UNKNOWN", "待核验").replaceAll("NOT_VERIFIED", "尚未验证").replaceAll("ADMITTED_PUBLIC_ONLY", "已接纳公开资料") : String(content);
    parent.appendChild(node);
    return node;
  };
  const text = (value, fallback) => typeof value === "string" && value.trim() ? value.trim() : fallback;
  // Descriptive snapshots may contain a once-current status. Keep the task
  // description but use the runtime judgement for today's status.
  const neutralTask = engine.neutralTask;
  const localHref = (competition) => {
    if (typeof competition.href !== "string" || !competition.href) return null;
    const rootLink = new URL("../index.html", window.location.href);
    const base = rootLink.href.replace(/index\.html(?:[?#].*)?$/, "");
    try {
      const resolved = new URL(competition.href, base);
      if (resolved.origin !== window.location.origin || !resolved.href.startsWith(base)) return null;
      if (resolved.protocol === "file:" && resolved.pathname.endsWith("/")) resolved.pathname += "index.html";
      return resolved.href;
    } catch (_error) {
      return null;
    }
  };
  const sourceUrl = (source) => {
    if (!source || typeof source.url !== "string") return null;
    try {
      const parsed = new URL(source.url, window.location.href);
      return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : null;
    } catch (_error) {
      return null;
    }
  };
  const listText = (items, fallback) => Array.isArray(items) && items.length ? items.join("、") : fallback;
  const displayScope = (value) => {
    const labels = {
      "edition-wide registration notice; track requirements remain separate": "全赛事报名公告（各赛道条件分别适用）",
      "edition-wide; track-specific requirements remain separate": "全赛事通用（各赛道条件分别适用）",
      "edition-wide fee policy; travel and accommodation excluded": "全赛事费用政策（不含交通住宿）",
      "traditional three tracks vs WeChat Xiaowei special": "传统三赛项与微信小微专项分别适用",
      "traditional team track; vocational students only": "传统团队赛项（仅高职学生）",
      "all tracks; national final progression": "各赛项国赛晋级阶段",
      "national final; not regional entry": "全国决赛（不适用于区域赛报名）",
      "regional；报名原文补证": "区域赛报名",
      "regional；资格原文补证": "区域赛参赛条件",
      "regional；费用": "区域赛费用",
      "regional；退赛与缺赛": "区域赛退赛与缺赛",
    };
    return Object.entries(labels).reduce((result, [raw, label]) => result.split(raw).join(label), value);
  };
  const taskPreview = (value) => {
    value = displayScope(value);
    const sentence = value.match(/^.{12,}?[。！？]/u);
    return sentence ? sentence[0] : value.length > 110 ? value.slice(0, 110) + "…" : value;
  };
  const WINDOW_LABELS = {
    registration: "报名窗口", national_registration: "全国报名窗口",
    preliminary_registration_and_submission: "初赛报名与作品提交",
    work_creation: "作品完成时段", national_submission: "国赛资料提交",
    qualification_review: "资格审核", work_submission: "作品提交",
    live_ctf_preliminary: "实网对抗初赛", competition: "比赛时间",
    regional_competition: "区域赛比赛时间", national_final: "全国总决赛",
    current_phase: "当前赛期", edition_state: "届次状态",
  };
  function windowLabel(window) {
    if (!window) return "UNKNOWN · 未核实报名窗口";
    const range = window.opens || window.starts
      ? (window.opens || window.starts) + (window.closes || window.ends ? " 至 " + (window.closes || window.ends) : "")
      : window.label || window.closes || window.ends || window.value || (Array.isArray(window.values) ? window.values.join("；") : "日期未提供");
    const state = window.runtime_label || "时间状态待核验";
    return (WINDOW_LABELS[window.kind] || window.kind || "时间节点") + "：" + range + " · " + state;
  }

  function comparisonRoutes(competition, ranked) {
    const facts = competition.admitted_public_participation || {};
    const routes = Array.isArray(facts.routes) && facts.routes.length ? facts.routes : [facts.route].filter(Boolean);
    if (!routes.length) return "报名路径需按赛道核对官方来源。";
    return routes.map((route) => {
      const scope = route.scope || {};
      const match = ranked.time.temporal.windows.find((entry) => {
        const windowScope = entry.window.scope || {};
        return scope.track_scope && scope.track_scope === windowScope.track_scope &&
          (!scope.stage || !windowScope.stage || scope.stage === windowScope.stage) &&
          (scope.institution_id || null) === (windowScope.institution_id || null) &&
          (scope.institution_scope || "unspecified") === (windowScope.institution_scope || "unspecified");
      });
      const range = scope.track_scope || "范围未注明";
      const status = match ? match.label : "适用时间待核验";
      const source = route.url ? " · " + route.url : "";
      if (match && match.state === "ended") return range + "：" + status + "；已过公布期限，仅供已报名者或查阅来源" + source;
      if (match && match.state === "within") return range + "：" + status + "；" + (route.steps || "按官方说明核对") + source;
      return range + "：" + status + "；先核对适用范围和官方来源" + source;
    }).join("；");
  }

  function collectProfile() {
    const fields = {};
    $$("[data-profile]").forEach((input) => {
      const key = input.dataset.profile;
      const value = input.value.trim();
      if (!value) return;
      if (["directions", "languages", "technologies"].includes(key)) fields[key] = engine.splitInput(value);
      else if (key === "weekly_hours") fields[key] = Number(value);
      else if (key === "team_available") fields[key] = value === "true";
      else fields[key] = value;
    });
    fields.goals = $$("[data-goal]:checked").map((input) => input.value);
    fields.skills = [...(fields.languages || []), ...(fields.technologies || [])];
    fields.qualifications = {};
    $$("[data-qualification]").forEach((input) => {
      const value = input.value.trim();
      if (!value) return;
      fields.qualifications[input.dataset.qualification] = ["age", "team_size", "academic_year", "team_adviser_count", "csp_best_score"].includes(input.dataset.qualification)
        ? Number(value) : value === "true" ? true : value === "false" ? false : value;
    });
    fields.school_identity = engine.resolveInstitution(fields.school_name, institutionContext);
    if (fields.school_identity.status === "MATCHED") fields.institution_id = fields.school_identity.institution_id;
    if (Object.prototype.hasOwnProperty.call(fields, "team_available")) {
      fields.qualifications.team_available = fields.team_available;
    }
    return fields;
  }

  function renderSourceLinks(parent, items) {
    const safeItems = (Array.isArray(items) ? items : []).map((source) => ({ source, url: sourceUrl(source) })).filter((item) => item.url);
    if (!safeItems.length) return;
    const list = add(parent, "div", "decision-official-links");
    safeItems.slice(0, 4).forEach(({ source, url }) => {
      const link = add(list, "a", "", text(source.label, "打开赛事资料"));
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });
  }

  function makeCard(item) {
    const competition = competitions.find((candidate) => candidate.id === item.id);
    const presentation = item.student_presentation || (competition && competition.student_presentation) || {};
    const title = text(presentation.title, item.title);
    const task = neutralTask(text(presentation.task, text(item.task, item.bucket === "insufficient" ? "公开任务信息不足；先打开来源核对当届规则。" : "当前目录没有足够的任务细节。")));
    const card = add(document.createDocumentFragment(), "article", "decision-card");
    card.dataset.competitionId = item.id;
    const top = add(card, "div", "decision-card-top");
    add(top, "span", "decision-tag", item.bucket_label);

    add(card, "h3", "", title);

    const meta = add(card, "div", "decision-card-meta");
    if (["MATCH", "MISMATCH"].includes(item.eligibility.status)) add(meta, "span", "", item.eligibility.label);
    add(meta, "span", "", item.time.label);

    const fullTask = task;
    const compactTask = taskPreview(fullTask);
    add(card, "p", "decision-task", compactTask);
    const blocking = item.eligibility.status === "MISMATCH" || item.registration_status === "closed";
    if (blocking) add(card, "p", "decision-card-risk", item.bucket_reason);
    (presentation.critical_restrictions || []).forEach((restriction) => add(card, "p", "decision-card-risk", restriction));
    const fitReason = item.reasons.find((reason) => reason.startsWith("目标") || reason.startsWith("你关注") || reason.startsWith("你已填写"));
    if (fitReason) add(card, "p", "decision-card-reasons", fitReason);
    if (item.matched_skills.length) add(card, "p", "decision-fit", "可用技能 · " + item.matched_skills.join("、") + (item.reuse_possible ? "。先核对已有项目的复用限制。" : ""));
    if (item.project_overlap.length) add(card, "p", "decision-fit", "已有经验 · " + item.project_overlap.slice(0, 3).join("、"));
    if (item.team_gap) add(card, "p", "decision-card-risk", "团队赛 · 你目前没有队友，先核对组队方式。");
    if (item.skill_gaps.length) add(card, "p", "decision-fit", (item.skill_assessed ? "可补充" : "涉及方向") + " · " + item.skill_gaps.slice(0, 3).join("、"));
    if (item.eligibility.status === "UNKNOWN") add(meta, "span", "", "个人资格待核对");
    if (profile.weekly_hours === 0) add(card, "p", "decision-card-risk", "每周可用时间为零，先保留方向。");
    const nextStep = item.registration_status === "open" && item.time.temporal.windows.length === 1 && item.time.temporal.windows[0].state === "within"
      ? text(presentation.next_step, item.next_step) : item.next_step;
    if (nextStep) add(card, "p", "decision-card-next", "下一步：" + nextStep);
    const details = add(card, "details", "");
    add(details, "summary", "", "查看完整要求、匹配依据与待核对事项");
    const studentActions = Array.isArray(presentation.official_actions) ? presentation.official_actions : [];
    if (studentActions.length) {
      const official = add(details, "div", "decision-official-links");
      studentActions.slice(0, 2).forEach((action) => {
        const url = sourceUrl({ url: action.url });
        if (!url) return;
        const link = add(official, "a", "", action.label);
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      });
    }

    if (!item.format_fit.startsWith("UNKNOWN")) add(details, "p", "", item.format_fit);
    if (fullTask !== compactTask) add(details, "p", "", "完整任务：" + fullTask);
    if (item.summary && item.summary !== item.task) add(details, "p", "", neutralTask(item.summary));
    const detailList = add(details, "ul", "", "");
    const shown = new Set([...sharedExplanations, fitReason, blocking ? item.bucket_reason : null]);
    const reasonRow = (reason) => {
      if (!reason || shown.has(reason)) return;
      shown.add(reason);
      add(detailList, "li", "", reason);
    };
    [item.bucket_reason, ...item.reasons].forEach(reasonRow);
    reasonRow("已有技能重合：" + listText(item.matched_skills, item.skill_assessed ? "尚无明确重合" : "未填写技能"));
    reasonRow("建议补充：" + listText(item.skill_gaps, "当前目录未列出具体技能缺口"));
    item.time.reasons.forEach(reasonRow);
    // Engine unknowns may include eligibility.reason verbatim. Render it once.
    reasonRow(item.eligibility.reason);
    item.unknowns.forEach(reasonRow);
    add(details, "p", "", "证据状态：" + item.evidence.reason);
    add(details, "p", "", "报名状态：" + text(item.registration_label, "UNKNOWN") + "；" + text(item.portal_acceptance_label, "平台受理未知"));
    if (item.participation) {
      const participation = item.participation;
      add(details, "p", "", "正式资格：" + text(participation.formal_eligibility.status, "UNKNOWN") + " · " + text(participation.formal_eligibility.reason, "未核实"));
      add(details, "p", "", "官方资格研究（Research-only）：" + text(participation.eligibility_research.summary, "未提供"));
      if (participation.eligibility_research.checks.length) {
        const checks = add(details, "ul", "", "");
        participation.eligibility_research.checks.forEach((check) => {
          const label = check.status === "MATCHES_RESEARCH" ? "按自述符合研究条件（非正式）"
            : check.status === "POTENTIAL_MISMATCH_RESEARCH" ? "与研究条件可能冲突（非正式）"
              : check.status === "TRACK_NOT_SELECTED" ? "需先选择适用赛道；此条件不能用于其他赛道"
                : check.status === "NOT_APPLICABLE_TO_SELECTED_TRACK" ? "不适用于当前选择的赛道"
              : "缺少个人信息或本届字段（UNKNOWN）";
          add(checks, "li", "", check.fact_id + " · " + label + " · " + check.scope);
        });
      }
      const routeList = add(details, "ul", "", "");
      participation.routes.forEach((route) => {
        const scope = route.school_applicability === "NOT_APPLICABLE_TO_SCHOOL" ? "此校内路线不适用于已识别学校，不代表全国赛事不适用"
          : route.school_applicability === "SCHOOL_SCOPE_UNKNOWN" ? "需先精确确认学校身份"
            : route.school_applicability === "TRACK_NOT_SELECTED" ? "需先选择适用赛道；不能把路线用于其他赛道"
              : route.school_applicability === "NOT_APPLICABLE_TO_SELECTED_TRACK" ? "这条路线属于其他赛道，不适用于当前选择"
            : route.school_applicability === "REGION_NOT_PROVIDED" ? "尚未填写地区，需按学籍或居住地选择赛区"
              : route.school_applicability === "REGION_AND_PORTAL_SELECTION_REQUIRED" ? "已填写地区；仍需在官方入口确认适用赛区和赛点"
            : route.scope;
        const itemNode = add(routeList, "li", "", text(route.type, "参赛路线") + " · " + scope + " · Research-only");
        const url = sourceUrl({ url: route.url });
        if (url) {
          const link = add(itemNode, "a", "", " 打开官方入口 ↗");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
        if (route.next_step && item.registration_status === "open" && item.time.temporal.windows.length === 1 && item.time.temporal.windows[0].state === "within") {
          add(itemNode, "span", "", "。来源记录的步骤（请核对当前日期）：" + route.next_step);
        }
      });
      add(details, "p", "", "报名窗口：" + windowLabel(participation.registration_window) + "；平台受理：" + text(participation.platform_acceptance.status, "UNKNOWN") + " · " + text(participation.platform_acceptance.reason, "未核实"));
      participation.windows.forEach((window) => add(details, "p", "", windowLabel(window) + (window.note ? " · " + window.note : "")));
      participation.track_conditions.forEach((track) => {
        add(details, "p", "", "赛道范围（" + text(track.scope, track.track_id || "未命名赛道") + "）：" + [track.eligibility, track.team, track.route].filter(Boolean).join("；") + "。各赛道规则分别适用。");
      });
      participation.conflicts.forEach((conflict) => add(details, "p", "", "未解决冲突：" + text(conflict.conflict_id, "来源冲突") + " · " + text(conflict.resolution, JSON.stringify(conflict.values || []))));
      if (participation.claims.length) {
        const evidenceList = add(details, "ul", "", "");
        participation.claims.forEach((claim) => {
          const source = claim.source || {};
          const evidence = add(evidenceList, "li", "", claim.field + " · " + text(claim.verification_status, "UNKNOWN") + " · " + text(claim.scope && claim.scope.stage, "范围未注明") + " · " + text(source.locator, "来源定位未提供") + (source.excerpt ? " · “" + source.excerpt + "”" : ""));
          const url = sourceUrl({ url: source.url });
          if (url) {
            const link = add(evidence, "a", "", " 打开字段来源 ↗");
            link.href = url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
          }
        });
      }
      if (item.registration_status === "open" && item.time.temporal.windows.length === 1 && item.time.temporal.windows[0].state === "within") {
        participation.next_steps.forEach((step) => add(details, "p", "", "来源记录的步骤（请核对当前日期）：" + step));
      }
    }

    if (item.admitted_public_participation) {
      const admitted = item.admitted_public_participation;
      const publicDetails = add(details, "details", "");
      publicDetails.setAttribute("data-testid", "g1510-decision-public-facts");
      add(publicDetails, "summary", "", "已核对的公开规则与任务");
      add(publicDetails, "p", "", "个人正式资格 UNKNOWN；平台受理 NOT_VERIFIED；字段按各自赛道适用。");
      item.time.temporal.windows.forEach((result) => add(publicDetails, "p", "", "公告报名截止（" + ((result.window.scope || {}).track_scope || "范围未注明") + "）：" + result.window.label + " · " + result.label));
      if ((admitted.routes || [admitted.route].filter(Boolean)).length) add(publicDetails, "p", "", comparisonRoutes(competition || {}, item));
      const semantic = item.semantic_facts || engine.semanticFacts(competition || {});
      [["报名费用", semantic.registration_fees], ["赛区选择", semantic.region_selection], ["晋级阶段要求", semantic.stage_advancement]].forEach(([label, value]) => {
        if (value) add(publicDetails, "p", "", label + "：" + value);
      });
      semantic.information_pages.forEach((info) => {
        const row = add(publicDetails, "p", "", "官方信息页（" + info.scope.track_scope + "；报名操作未验证）：");
        const url = sourceUrl(info);
        if (url) { const link = add(row, "a", "", "阅读对应赛道信息 ↗"); link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer"; }
      });
      if (semantic.stage_advancement) add(publicDetails, "p", "", "晋级要求按所列阶段适用；初始报名资格另行核对。");
      const fields = add(publicDetails, "ul", "");
      (admitted.fields || []).forEach((field) => {
        const line = add(fields, "li", "", field.scope.track_scope + " / " + field.scope.stage + " · " + field.semantic + "：" + (field.text || field.value.text) + (field.active_for_decision === false ? " · " + (field.review_status || "SOURCE_REVIEW") + "（不用于当前条件判断）" : ""));
        const url = sourceUrl(field.source);
        if (url) { const link = add(line, "a", "", " 官方依据 ↗"); link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer"; }
      });
    }
    const actions = add(card, "div", "decision-card-actions");
    const compareLabel = add(actions, "label", "decision-pick");
    const compareInput = document.createElement("input");
    compareInput.type = "checkbox";
    compareInput.checked = compareIds.has(item.id);
    compareInput.setAttribute("data-compare-pick", item.id);
    compareLabel.append(compareInput, document.createTextNode("加入比较"));
    const planLabel = add(actions, "label", "decision-pick");
    const planInput = document.createElement("input");
    planInput.type = "checkbox";
    planInput.checked = planIds.has(item.id);
    planInput.setAttribute("data-plan-pick", item.id);
    planLabel.append(planInput, document.createTextNode("加入计划"));
    const internal = localHref(competition || {});
    if (internal) {
      const link = add(actions, "a", "", "查看比赛详情");
      link.href = internal;
    }
    renderSourceLinks(details, item.sources);
    return card;
  }

  function renderRecommendations() {
    const list = $("[data-recommendation-list]");
    const empty = $("[data-recommendation-empty]");
    const count = $("[data-recommendation-count]");
    list.replaceChildren();
    const more = $("[data-show-more]");
    more.hidden = true;
    $(".decision-results").hidden = !recommendation;
    if (!recommendation || !recommendation.personalized) {
      count.textContent = "等待填写";
      $("[data-choice-summary]").hidden = true;
      empty.textContent = "选择目标或填写技能后再查看推荐。";
      empty.hidden = false;
      return;
    }
    const items = engine.shortlist(recommendation, profile);
    const summary = $("[data-choice-summary]");
    const open = items.filter(item => item.registration_status === "open").length;
    summary.hidden = !items.length;
    summary.textContent = "匹配 " + items.length + " 场 · 公布报名期内 " + open + " 场 · 时间待核对 " + (items.length - open) + " 场。个人资格和平台受理另行核对。";
    sharedExplanations.clear();
    const grouped = new Map();
    items.forEach((item) => {
      [item.eligibility.reason, item.bucket_reason].forEach((reason) => {
        if (!grouped.has(reason)) grouped.set(reason, []);
        grouped.get(reason).push(item.title);
      });
    });
    const explanations = $("[data-global-eligibility-reasons]");
    explanations.replaceChildren();
    grouped.forEach((titles, reason) => {
      // Generic formal status prose is generated once for the result set.
      // Distinct competition-specific blockers stay on their own cards.
      if (titles.length > 1 || items.some((item) => item.eligibility.reason === reason)) {
        sharedExplanations.add(reason);
        add(explanations, "li", "", reason + " 适用：" + Array.from(new Set(titles)).join("、"));
      }
    });
    count.textContent = "候选 " + Math.min(items.length, showAll ? items.length : 5) + " / " + items.length;
    empty.hidden = items.length > 0;
    if (!items.length) empty.textContent = recommendation.items.some(item => item.time.temporal.state === "clock_error")
      ? "设备日期偏离资料范围。请先校时，再重新查看推荐。"
      : profile.goals?.includes("award")
      ? "当前没有同时符合所选条件、奖项信息可核验的赛事。取消奖项目标后可按任务或技能重新筛选。"
      : "当前没有符合所选条件的赛事。可调整目标，或在发现页查看待核验和往届资料。";
    const visible = showAll ? items : items.slice(0, 5);
    visible.forEach((item) => list.appendChild(makeCard(item)));
    renderSelection();
    more.hidden = items.length <= 5;
    more.textContent = showAll ? "收起其他赛事" : "显示更多赛事（" + (items.length - 5) + "）";
  }

  function renderSelection() {
    $(".decision-comparison").hidden = compareIds.size === 0;
    $(".decision-planning").hidden = planIds.size === 0;
    $("[data-run-compare]").disabled = compareIds.size < 2;
    $("[data-compare-count]").textContent = "已选 " + compareIds.size + " 场";
    const directSelect = $("[data-direct-compare-event]");
    const previousDirect = directSelect.value;
    directSelect.replaceChildren();
    const directPlaceholder = add(directSelect, "option", "", "从公开目录选择");
    directPlaceholder.value = "";
    competitions.filter((item) => !compareIds.has(item.id)).forEach((item) => {
      const option = add(directSelect, "option", "", item.title);
      option.value = item.id;
    });
    if (Array.from(directSelect.options).some((option) => option.value === previousDirect)) directSelect.value = previousDirect;
    $("[data-direct-compare-add]").disabled = compareIds.size >= 4;
    const selected = Array.from(compareIds).map((id) => competitions.find((item) => item.id === id)).filter(Boolean);
    $("[data-comparison-empty]").textContent = selected.length < 2
      ? "已选“" + (selected[0] ? selected[0].title : "") + "”；再选择一场即可比较。"
      : "已选：" + selected.map((item) => item.title).join("、") + "。选择比较目标后开始。";
    const primary = $("[data-primary-event]");
    const previous = primary.value;
    primary.replaceChildren();
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "先从计划选择中指定主攻赛事";
    primary.appendChild(empty);
    planIds.forEach((id) => {
      const item = competitions.find((competition) => competition.id === id);
      if (!item) return;
      const option = document.createElement("option");
      option.value = id;
      const temporal = engine.temporalFor(item, profile, intelligence);
      option.textContent = (item.student_presentation?.title || item.title) + (temporal.current_opportunity ? "" : temporal.lifecycle === "preparation-active" ? " · 已报名备赛" : " · 仅供复查");
      primary.appendChild(option);
    });
    if (planIds.has(previous)) primary.value = previous;
    else if (planIds.size > 0) primary.value = Array.from(planIds)[0];
    empty.disabled = planIds.size > 0;
    if (!planIds.has(primary.value)) plan = null;
    $("[data-plan-count]").textContent = plan ? "已生成 " + plan.plans.length + " 项" : "尚未生成";
    $("[data-export-plan]").disabled = !plan || !plan.valid;
    $$(".decision-card-actions").forEach((actions) => {
      actions.querySelectorAll("[data-selection-jump]").forEach((link) => link.remove());
      const id = actions.querySelector("[data-compare-pick]").dataset.comparePick;
      if (compareIds.has(id)) {
        const link = add(actions, "a", "decision-selection-jump", "比较已选 " + compareIds.size + " 场");
        link.href = "#comparison";
        link.dataset.selectionJump = "compare";
      }
      if (planIds.has(id)) {
        const link = add(actions, "a", "decision-selection-jump", "安排备赛计划");
        link.href = "#planning";
        link.dataset.selectionJump = "plan";
      }
    });
  }

  function renderComparison(result) {
    comparison = result && result.valid ? result : null;
    const empty = $("[data-comparison-empty]");
    const conclusion = $("[data-compare-conclusion]");
    const output = $("[data-comparison-output]");
    if (!result || !result.valid) {
      output.hidden = true;
      output.replaceChildren();
      conclusion.hidden = true;
      empty.hidden = false;
      if (result && result.message) empty.textContent = result.message;
      return;
    }
    empty.hidden = true;
    conclusion.hidden = false;
    conclusion.textContent = result.conclusion;
    output.hidden = false;
    output.replaceChildren();
    const fields = [
      ["赛期", (item) => item.cycle_status === "historical" ? "历史届次" : item.cycle_status === "current" ? "当前届次（以本页数据日期为准）" : "待核实"],
      ["参赛形式", (item) => item.format === "team" ? "团队" : item.format === "individual" ? "个人" : "未知"],
      ["任务", (item) => neutralTask(engine.admittedFields(item, ["participation.official_task"]).map((field) => field.scope.track_scope + "：" + field.text).join("；") || item.task || item.summary || "任务未知")],
      ["交付成果", (item) => listText(item.deliverables, "未核实")],
      ["技术要求", (item) => listText((item.skills || []).map((skill) => typeof skill === "string" ? skill : skill.label), listText(item.technical_tags, "未核实"))],
      ["团队条件", (item) => engine.admittedFields(item, ["participation.team_size"]).map((field) => field.scope.track_scope + "：" + field.text).join("；") || (item.format === "team" ? "团队参赛；队伍人数、导师和跨校限制须按当届官方规则核对。" : item.format === "individual" ? "个人参赛；当届具体规则仍以官网为准。" : "参赛形式或组队细节 UNKNOWN。")],
      ["报名费用", (item, ranked) => ranked.semantic_facts.registration_fees || "UNKNOWN · 费用未核实"],
      ["赛区选择", (item, ranked) => ranked.semantic_facts.region_selection || "UNKNOWN · 适用赛区未核实"],
      ["后续阶段晋级要求", (item, ranked) => ranked.semantic_facts.stage_advancement ? ranked.semantic_facts.stage_advancement + "（仅适用所列后续阶段，初始报名资格另行核对）" : "UNKNOWN · 后续阶段要求未核实"],
      ["官方信息页", (item, ranked) => ranked.semantic_facts.information_pages.map((info) => info.scope.track_scope + "：" + info.url + "（信息发布页；报名操作未验证）").join("；") || "未接纳独立信息页"],
      ["正式资格", (item, ranked) => ranked.eligibility.label],
      ["官方资格研究", (item, ranked) => ranked.participation ? ranked.participation.eligibility_research.summary + "（Research-only；正式资格 " + ranked.participation.formal_eligibility.status + "）" : "没有附加字段级研究"],
      ["报名路径与适用范围", (item, ranked) => comparisonRoutes(item, ranked)],
      ["公布窗口", (item, ranked) => ranked.time.temporal.label + (ranked.time.temporal.windows.length ? "；" + ranked.time.temporal.windows.map((result) => ((result.window.scope || {}).track_scope || "范围未注明") + "：" + (result.window.label || result.window.closes) + " · " + result.label).join("；") : "")],
      ["时间风险", (item, ranked) => ranked.time.reasons.join(" ")],
      ["平台实际受理", (item, ranked) => ranked.participation ? ranked.participation.platform_acceptance.status : item.portal_acceptance_label || "UNKNOWN"],
      ["重要节点", (item) => item.student_presentation && item.student_presentation.date_review_pending === true ? text(item.student_presentation.next_step, "官方时间正在复核；请阅读最新公告核对报名节点。") : listText((item.important_dates || []).map((date) => date.label + " " + date.date + (date.provenance_label ? " · " + date.provenance_label : "")), "没有精确官方节点")],
      ["个人目标适配", (item, ranked) => ranked.reason],
      ["主要未知", (item) => listText(item.unknowns, "没有列出关键未知")],
      ["证据", (item, ranked) => ranked.evidence.label + " · " + ranked.evidence.reason],
      ["下一步", (item, ranked) => ranked.time.temporal.registration === "closed" ? "已报名者核对后续安排；未报名者关注下一届或核实官方是否延期。" : "按适用赛道核对最新官方公告、报名时间和平台受理。"],
    ];
    const primaryLabels = new Set(["赛期", "任务", "交付成果", "公布窗口", "时间风险", "个人目标适配", "下一步"]);
    if (result.items.some((item) => ["MATCH", "MISMATCH"].includes(item.eligibility.status))) primaryLabels.add("正式资格");
    const renderTable = (parent, rows, compact) => {
      const table = add(parent, "table", "");
      const header = add(add(table, "thead", ""), "tr", "");
      add(header, "th", "", "比较维度");
      result.items.forEach((item) => add(header, "th", "", item.title));
      const body = add(table, "tbody", "");
      rows.forEach(([label, getter]) => {
        const row = add(body, "tr", "");
        add(row, "th", "", label);
        result.items.forEach((ranked) => {
          const competition = competitions.find((candidate) => candidate.id === ranked.id) || {};
          const value = getter(competition, ranked);
          const td = add(row, "td", "", compact ? label === "任务" ? taskPreview(value) : displayScope(value) : value);
          if (label === "正式资格") td.setAttribute("data-eligibility", ranked.eligibility.status);
        });
      });
    };
    renderTable(output, fields.filter(([label]) => primaryLabels.has(label)), true);
    const details = add(output, "details", "decision-comparison-details");
    add(details, "summary", "", "展开完整任务与全部比较维度");
    const extra = fields.filter(([label]) => !primaryLabels.has(label));
    const taskField = fields.find(([label]) => label === "任务");
    renderTable(details, [["完整任务", taskField[1]], ...extra], false);
  }

  function renderPlan(result) {
    const output = $("[data-plan-output]");
    output.replaceChildren();
    const empty = $("[data-plan-empty]");
    const calendar = $("[data-export-calendar]");
    calendar.hidden = !engine.calendarReminder(result);
    if (!result || !result.valid) {
      empty.hidden = false;
      $("[data-plan-count]").textContent = "尚未生成";
      $("[data-export-plan]").disabled = true;
      return;
    }
    empty.hidden = true;
    $("[data-plan-count]").textContent = result.plans.length + " 场 · " + result.conflicts.length + " 条提醒";
    const progress = add(output, "p", "choice-summary");
    progress.setAttribute("role", "status");
    const keys = result.plans.flatMap(item => item.steps.map(step => engine.stepKey(item, step)));
    const updateProgress = () => {
      progress.textContent = "已完成 " + keys.filter(key => completed.has(key)).length + " / " + keys.length + " 步。离开页面前下载清单可保留进度。";
    };
    updateProgress();
    add(output, "p", "quiet-note", result.capacity_note);
    if (!calendar.hidden) add(output, "p", "quiet-note", "日历仅包含单一、明确且未到的报名节点，按公告日期全天提醒核对。");
    if (result.conflicts.length) {
      const box = add(output, "div", "unknown-callout");
      result.conflicts.forEach((conflict) => add(box, "p", "", conflict.title + "：" + conflict.text));
    }
    result.plans.forEach((item) => {
      const card = add(output, "article", "decision-plan-card");
      add(card, "h3", "", item.role + " · " + (item.display_title || item.title));
      const task = neutralTask(text(item.task, "UNKNOWN · 先查官方任务"));
      add(card, "p", "", "任务：" + taskPreview(task));
      if (taskPreview(task) !== task) {
        const details = add(card, "details", "");
        add(details, "summary", "", "查看完整官方任务");
        add(details, "p", "", task);
      }
      if (item.deadline) add(card, "p", "", item.deadline.label + "：" + engine.deadlineText(item.deadline) + "（以官方页面复核）");
      if (item.time) {
        add(card, "p", "", "报名时间：" + item.time.temporal.label + "（按设备时间与已公布资料计算，平台受理另行核对）");
        item.time.temporal.windows.forEach((result) => add(card, "p", "", ((result.window.scope || {}).track_scope || "范围未注明") + "：" + (result.window.label || result.window.closes) + " · " + result.label));
      }
      const steps = add(card, "ol", "");
      item.steps.forEach((step) => {
        const li = add(steps, "li", "");
        const label = add(li, "label", "plan-tick");
        const box = add(label, "input");
        box.type = "checkbox";
        const key = engine.stepKey(item, step);
        box.checked = completed.has(key);
        box.addEventListener("change", () => {
          if (box.checked) completed.add(key); else completed.delete(key);
          updateProgress();
        });
        add(label, "strong", "", step.title);
        add(li, "span", "", displayScope(step.text));
        if (displayScope(step.text) !== step.text) {
          const details = add(li, "details", "");
          add(details, "summary", "", "查看原始范围标注");
          add(details, "p", "", step.text);
        }
      });
      if (item.unknowns.length) {
        const details = add(card, "details", "");
        add(details, "summary", "", "仍需核对的信息");
        const ul = add(details, "ul", "");
        item.unknowns.forEach((value) => add(ul, "li", "", value));
      }
      renderSourceLinks(card, item.sources);
    });
  }

  function runRecommendations() {
    const invalid = $$("[data-decision-app] input").find((input) => !input.checkValidity());
    if (invalid) {
      const disclosure = invalid.closest("details");
      if (disclosure) disclosure.open = true;
      $("[data-decision-status]").textContent = "请检查数值范围与步长，再查看推荐。";
      invalid.reportValidity();
      invalid.focus();
      return;
    }
    completed.clear();
    profile = collectProfile();
    recommendation = engine.recommend(competitions, profile, window.RadarEligibility, intelligence, institutionContext);
    lastTimeSignature = timeSignature();
    showAll = false;
    plan = null;
    compareIds.clear();
    planIds.clear();
    renderRecommendations();
    renderSelection();
    renderComparison(null);
    renderPlan(null);
    $("[data-decision-status]").textContent = recommendation.message;
    if (recommendation.personalized) {
      const section = $(".decision-results");
      section.focus({ preventScroll: true });
      if (section.getBoundingClientRect().top > window.innerHeight * .66) section.scrollIntoView({block:"start", behavior:"instant"});
    }
  }

  $("[data-run-recommendations]").addEventListener("click", runRecommendations);
  $("[data-show-more]").addEventListener("click", () => { showAll = !showAll; renderRecommendations(); });
  $("[data-recommendation-list]").addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.hasAttribute("data-compare-pick")) {
      if (input.checked && compareIds.size >= 4) { input.checked = false; $("[data-decision-status]").textContent = "一次最多比较 4 场赛事。"; return; }
      input.checked ? compareIds.add(input.dataset.comparePick) : compareIds.delete(input.dataset.comparePick);
      renderSelection();
      renderComparison(null);
    }
    if (input.hasAttribute("data-plan-pick")) {
      if (input.checked && planIds.size >= 4) { input.checked = false; $("[data-decision-status]").textContent = "一次最多安排 4 场赛事。"; return; }
      input.checked ? planIds.add(input.dataset.planPick) : planIds.delete(input.dataset.planPick);
      plan = null;
      renderSelection();
      renderPlan(null);
    }
  });
  $("[data-direct-compare-add]").addEventListener("click", () => {
    const id = $("[data-direct-compare-event]").value;
    if (compareIds.size >= 4 || !competitions.some((item) => item.id === id)) return;
    compareIds.add(id);
    $$("[data-compare-pick]").forEach((input) => { input.checked = compareIds.has(input.dataset.comparePick); });
    renderSelection();
    renderComparison(null);
  });
  $("[data-compare-objective]").addEventListener("change", () => {
    if (comparison && compareIds.size >= 2) $("[data-run-compare]").click();
  });
  $("[data-primary-event]").addEventListener("change", () => {
    if (plan?.valid) $("[data-build-plan]").click();
  });
  $("[data-run-compare]").addEventListener("click", () => {
    const result = engine.compare(competitions, Array.from(compareIds), $("[data-compare-objective]").value, profile, window.RadarEligibility, intelligence, institutionContext);
    renderComparison(result);
  });
  $("[data-clear-compare]").addEventListener("click", () => {
    compareIds.clear();
    $$("[data-compare-pick]").forEach((input) => { input.checked = false; });
    renderSelection();
    renderComparison(null);
  });
  $("[data-build-plan]").addEventListener("click", () => {
    const primaryId = $("[data-primary-event]").value;
    if (!planIds.size) {
      $("[data-plan-empty]").textContent = "先在候选中勾选 1–4 场赛事加入计划。";
      $("[data-plan-empty]").hidden = false;
      return;
    }
    plan = engine.buildPlan(competitions, Array.from(planIds), primaryId || Array.from(planIds)[0], profile, intelligence, institutionContext);
    renderPlan(plan);
    renderSelection();
  });
  $("[data-export-plan]").addEventListener("click", () => {
    refreshTemporal();
    if (!plan || !plan.valid) return;
    download(engine.planMarkdown(plan, profile, completed), "md", "text/markdown");
  });
  $("[data-export-calendar]").addEventListener("click", () => {
    refreshTemporal();
    const reminder = engine.calendarReminder(plan);
    if (reminder) download(reminder, "ics", "text/calendar");
  });
  function download(content, extension, type) {
    const blob = new Blob([content], { type: type + ";charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "competition-radar-plan." + extension;
    link.click();
    URL.revokeObjectURL(url);
  }
  function resetResults() {
    completed.clear();
    compareIds.clear();
    planIds.clear();
    profile = {};
    recommendation = null;
    plan = null;
    showAll = false;
    renderRecommendations();
    renderSelection();
    renderComparison(null);
    renderPlan(null);
  }
  function clearDecision() {
    root.querySelectorAll("input, select").forEach((input) => {
      if (input.type === "checkbox") input.checked = false;
      else input.value = "";
    });
    $("[data-profile='participation_preference']").value = "any";
    $("[data-profile='preparation_intensity']").value = "balanced";
    $("[data-compare-objective]").value = "software";
    root.querySelectorAll("details").forEach((detail) => { detail.open = false; });
    resetResults();
    if (/^#(?:plan|compare)=/.test(window.location.hash)) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    $("[data-decision-status]").textContent = "已清空。所有个人输入都只存在于当前页面内存。";
  }
  $("[data-clear-decision]").addEventListener("click", clearDecision);
  root.addEventListener("input", event => {
    if (event.target.closest(".plan-tick")) return;
    if (!recommendation && !compareIds.size && !planIds.size) return;
    resetResults();
    $("[data-decision-status]").textContent = "条件已更改。再次点击“查看推荐”更新结果。";
  });
  // Explicitly clear restored forms and JS state, including the back-forward cache.
  window.addEventListener("pagehide", clearDecision);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) clearDecision();
    refreshTemporal();
  });
  window.RadarTemporalState?.onClockChange(refreshTemporal);

  function timeSignature() {
    return JSON.stringify(competitions.map((item) => {
      const time = engine.timeFeasibility(item, profile, intelligence);
      const result = time.temporal;
      return [item.id, result.lifecycle, result.state, result.registration, result.preparation.map(p => p.state), result.windows.map((window) => [window.window.claim_id, window.state]), time.submission_time && time.submission_time.state];
    }));
  }

  function refreshTemporal() {
    if (!recommendation && !comparison && !plan) return;
    const signature = timeSignature();
    if (signature === lastTimeSignature) return;
    lastTimeSignature = signature;
    const hadComparison = Boolean(comparison);
    const hadPlan = Boolean(plan && plan.valid);
    const primaryId = $("[data-primary-event]").value;
    if (recommendation && recommendation.personalized) {
      recommendation = engine.recommend(competitions, profile, window.RadarEligibility, intelligence, institutionContext);
      renderRecommendations();
    }
    if (hadComparison && compareIds.size >= 2) renderComparison(engine.compare(competitions, Array.from(compareIds), $("[data-compare-objective]").value, profile, window.RadarEligibility, intelligence, institutionContext));
    if (hadPlan && planIds.size) {
      plan = engine.buildPlan(competitions, Array.from(planIds), primaryId || Array.from(planIds)[0], profile, intelligence, institutionContext);
      renderPlan(plan);
      renderSelection();
    }
    if (recommendation || hadComparison || hadPlan) $("[data-decision-status]").textContent = "已按设备当前时间更新报名节点；请核对最新官方公告及平台受理。";
  }

  function loadPublicComparison() {
    const match = /^#(compare|plan)=(.*)$/.exec(window.location.hash);
    if (!match) return;
    let ids;
    try { ids = decodeURIComponent(match[2]).split(","); }
    catch (_error) { return; }
    const validIds = ids.map(id => id.startsWith("g6-") ? id.slice(3) : id).filter((id) => competitions.some((item) => item.id === id));
    if (!validIds.length) return;
    if (match[1] === "plan") {
      planIds.clear();
      validIds.slice(0,4).forEach(id => planIds.add(id));
      renderSelection();
      const primaryId = validIds[0];
      $("[data-primary-event]").value = primaryId;
      plan = engine.buildPlan(competitions, Array.from(planIds), primaryId, profile, intelligence, institutionContext);
      renderPlan(plan);
      renderSelection();
      $(".decision-planning").scrollIntoView({ block:"start" });
      return;
    }
    compareIds.clear();
    validIds.slice(0, 4).forEach((id) => compareIds.add(id));
    renderSelection();
    renderComparison(compareIds.size >= 2 ? engine.compare(competitions, Array.from(compareIds), $("[data-compare-objective]").value, profile, window.RadarEligibility, intelligence, institutionContext) : null);
    $(".decision-comparison").scrollIntoView({ block: "start" });
  }
  window.addEventListener("hashchange", loadPublicComparison);
  renderRecommendations();
  renderSelection();
  loadPublicComparison();
  lastTimeSignature = timeSignature();

  function renderSourceReport() {
    const report = window.RadarDecisionSourceReport;
    const list = $("[data-source-checks]");
    if (!report || typeof report !== "object") return;
    const checks = Array.isArray(report.source_checks) ? report.source_checks : [];
    const queue = Array.isArray(report.research_queue) ? report.research_queue : [];
    const changes = report.changes || {};
    $("[data-source-status]").textContent = text(report.status, "已附加刷新报告");
    $("[data-source-summary]").textContent = "来源观察：" + text(report.as_of, "UNKNOWN") + "；完成检查 " + checks.filter((item) => item.source_health_result === "HEALTHY").length + " / " + checks.length + "。新增 " + (changes.added || 0) + "、更新 " + (changes.updated || 0) + "、未变化 " + (changes.unchanged || 0) + "、暂未重见但保留 " + (changes.preserved_missing || 0) + " 条。自动发现只进入 Research Queue。";
    list.replaceChildren();
    checks.forEach((check) => add(list, "li", "", text(check.source_id, "source") + " · " + text(check.fetch_status, "UNKNOWN") + " · " + text(check.source_health_result, "UNKNOWN")));
    $("[data-source-lead-count]").textContent = String(queue.length);
    const leadList = $("[data-source-leads]");
    leadList.replaceChildren();
    queue.forEach((lead) => {
      const li = add(leadList, "li", "");
      const url = sourceUrl({ url: lead.source_url });
      if (url) {
        const link = add(li, "a", "", text(lead.title, "无标题来源线索"));
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      } else {
        add(li, "span", "", text(lead.title, "无标题来源线索"));
      }
      add(li, "span", "source-lead-meta", " · " + text(lead.source_name, "官方来源") + (lead.observed_this_run === false ? " · 本轮未再次观察到" : " · 本轮观察"));
    });
  }
  renderSourceReport();
})();
