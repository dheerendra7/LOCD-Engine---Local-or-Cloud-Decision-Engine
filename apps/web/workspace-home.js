// Tenant-scoped summaries for the workspace home. Source data is owned by app.js and its API requests.
(function initializeWorkspaceHome() {
  const activityRoot = document.querySelector("#homeActivityList");
  const targetRoot = document.querySelector("#homeTargetList");
  if (!activityRoot || !targetRoot) return;

  const setHomeText = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  };

  const formatHomeDate = value => {
    if (value == null || value === "") return "Time not reported";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "Time not reported";
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
  };

  const createNode = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  };

  function renderHomeActivity() {
    const rows = typeof recentDecisionRows !== "undefined" && Array.isArray(recentDecisionRows)
      ? recentDecisionRows.slice().sort((left, right) => {
          const leftTime = Date.parse(left.timestamp || "");
          const rightTime = Date.parse(right.timestamp || "");
          return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
        }).slice(0, 5)
      : [];
    activityRoot.replaceChildren();
    setHomeText("homeActivityMeta", rows.length
      ? "Latest records returned by the current tenant API key"
      : "Live tenant activity");

    if (!rows.length) {
      const empty = createNode("li", "wh-empty-state");
      empty.append(createNode("strong", "", "No placement activity yet"));
      empty.append(createNode("span", "", "Run your first workload evaluation to start building a decision history."));
      const link = createNode("a", "", "Open Decision Studio →");
      link.href = "#decision-lab";
      empty.append(link);
      activityRoot.append(empty);
      return;
    }

    rows.forEach(item => {
      const outcome = item.outcome === "success" || item.outcome === "failure" ? item.outcome : "pending";
      const row = createNode("li", "wh-activity-item");
      const mark = createNode("span", "wh-activity-mark", "↗");
      mark.setAttribute("aria-hidden", "true");
      const copy = createNode("div", "wh-activity-copy");
      const route = item.route ? String(item.route).replace(/[-_]/g, " ") : "Route pending";
      copy.append(createNode("div", "wh-activity-title", item.workloadType || "Unknown workload"));
      copy.append(createNode("div", "wh-activity-meta", [
        route,
        item.targetId || "No target",
        item.estimatedLatencyMs == null ? "Latency not reported" : String(item.estimatedLatencyMs) + " ms"
      ].join(" · ")));
      const side = createNode("div", "wh-activity-side");
      side.append(createNode("span", "wh-state-pill " + outcome, outcome));
      side.append(createNode("time", "wh-activity-time", formatHomeDate(item.timestamp)));
      row.append(mark, copy, side);
      activityRoot.append(row);
    });
  }

  function renderHomeTargets() {
    const rows = typeof registeredTargets !== "undefined" && Array.isArray(registeredTargets)
      ? registeredTargets.slice(0, 4)
      : [];
    targetRoot.replaceChildren();
    setHomeText("homeTargetMeta", rows.length
      ? registeredTargets.length + " registered destination" + (registeredTargets.length === 1 ? "" : "s")
      : "Tenant infrastructure");

    if (!rows.length) {
      const empty = createNode("li", "wh-empty-state");
      empty.append(createNode("strong", "", "Your registry is ready for its first target"));
      empty.append(createNode("span", "", "Add a local, private or cloud destination before running a placement."));
      const link = createNode("a", "", "Register a destination →");
      link.href = "#target-registry";
      empty.append(link);
      targetRoot.append(empty);
      return;
    }

    rows.forEach(target => {
      const row = createNode("li", "wh-target-item");
      const mark = createNode("span", "wh-target-mark", "▦");
      mark.setAttribute("aria-hidden", "true");
      const copy = createNode("div", "wh-target-copy");
      const mode = String(target.mode || "unknown").toLowerCase();
      copy.append(createNode("div", "wh-target-title", target.id || "Unnamed target"));
      const detail = [
        mode.charAt(0).toUpperCase() + mode.slice(1),
        Array.isArray(target.regions) && target.regions.length ? target.regions.join(", ") : "Region not specified",
        target.estimatedLatencyMs == null ? null : String(target.estimatedLatencyMs) + " ms"
      ].filter(Boolean).join(" · ");
      copy.append(createNode("div", "wh-target-meta", detail));
      const badge = createNode("span", "wh-target-badge " + mode, mode);
      row.append(mark, copy, badge);
      targetRoot.append(row);
    });
  }

  const activityTable = document.querySelector("#activityTableBody");
  const targetRegistry = document.querySelector("#targets");
  if (typeof MutationObserver !== "undefined") {
    if (activityTable) new MutationObserver(renderHomeActivity).observe(activityTable, { childList: true, subtree: true });
    if (targetRegistry) new MutationObserver(renderHomeTargets).observe(targetRegistry, { childList: true, subtree: true });
  }

  renderHomeActivity();
  renderHomeTargets();
})();
