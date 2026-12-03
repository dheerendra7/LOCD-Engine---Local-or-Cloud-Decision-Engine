(() => {
  "use strict";
  const overlay = document.querySelector("#home-demo-page");
  const content = document.querySelector("#home-demo-content");
  const navigation = document.querySelector("#home-demo-navigation");
  const publicSite = document.querySelector("#public-site");
  if (!overlay || !content || !navigation || !publicSite) return;

  const originalTitle = document.title;
  let activeDemoId = null;
  let returnFocus = null;
  const demos = [
    {
      id: "decision-engine", number: "01", label: "Decision Engine", category: "PLACEMENT / EVALUATION",
      title: "Choose a destination only after it qualifies.",
      intro: "LOCD evaluates a workload against infrastructure registered for the authenticated tenant. It removes targets that violate hard requirements first, then ranks only eligible candidates.",
      summary: "Turn workload requirements and target snapshots into a deterministic placement decision.",
      facts: [["Input","Workload, constraints, policy and registered targets"],["Evaluation","Normalize → filter → score → explain"],["Output","Selected route, alternatives, rejections and reasons"]],
      fields: [
        ["workload.type","Names the work being placed, such as llm-inference. It helps policy rules and telemetry group comparable requests."],
        ["workload.sensitivity","Declares low, medium or high data sensitivity. Policies can restrict where sensitive stages may run."],
        ["requiredCapabilities","Lists capabilities a target must declare, such as text-generation. A target without a required capability is ineligible."],
        ["constraints.latencyBudgetMs","Sets the latency reference. Use strictLatency when exceeding it must reject a candidate."],
        ["constraints.maxCostUsd","Sets the cost reference. Use strictCost when unknown or over-budget estimates must be rejected."],
        ["policy.profile","Selects a built-in or tenant-owned profile. Hard restrictions remain separate from soft scoring preferences."]
      ],
      steps: [
        ["Normalize the request","Validate fields, apply defaults and resolve the effective policy. Missing numeric signals remain unknown; they are not treated as zero."],
        ["Filter candidates","Check availability, capabilities, allowed modes, region, privacy, freshness and strict latency or cost constraints."],
        ["Rank eligible targets","Score the remaining candidates against privacy fit, latency, cost, capacity and reliability. Rejected candidates never re-enter ranking."],
        ["Explain the result","Return the selected target or NO_ROUTE, plus confidence, score, reasons, alternatives and rejected candidates."]
      ],
      outputs: [
        ["route / targetId","Selected destination mode and target, or no route when no candidate is eligible."],
        ["score","A normalized ranking value used to compare candidates in this decision. It is not a probability."],
        ["confidence","A confidence signal based on the ranked candidate set. Read it with the explanation and source-data quality."],
        ["estimated","Latency and cost estimates. A null value means unknown, not free or zero."],
        ["alternatives / rejected","Other eligible choices and candidates filtered out, with machine-readable reasons."]
      ],
      cautions: [
        "A decision uses the target snapshot and policy visible at evaluation time. Keep probes and heartbeats fresh when the workload requires current evidence.",
        "Cost and latency are estimates from configured or observed inputs. Compare them with actual provider outcomes before making savings or SLO claims.",
        "For live execution, use registered tenant targets. Request-supplied targets are for simulation and cannot authorize a live provider call."
      ],
      example: {
        method:"POST", path:"/v1/decide",
        note:"Example request only. The API key and registered targets come from the running LOCD deployment. This public walkthrough does not send a request or show live tenant data.",
        payload:{
          workload:{type:"llm-inference",sensitivity:"high",requiredCapabilities:["text-generation"]},
          constraints:{latencyBudgetMs:800,maxCostUsd:0.05,strictLatency:true,strictCost:true},
          policy:{profile:"localFirst"}
        }
      },
      consoleRoute:"decision-lab", consoleLabel:"Open Decision Studio",
      docs:[["Decision model","/docs/decision-model.md"],["HTTP API reference","/docs/api.md"]]
    },
    {
      id:"policy-control", number:"02", label:"Policy Control", category:"GOVERNANCE / GUARDRAILS",
      title:"Make non-negotiable rules stronger than preferences.",
      intro:"Policies define where a workload is allowed to run. LOCD applies hard restrictions before scoring, so a cheap or fast target cannot win when it violates privacy, residency or capability requirements.",
      summary:"Translate operating and data-handling rules into deterministic checks that can be reviewed and simulated before rollout.",
      facts:[["Hard rules","Modes, regions, sensitivity and freshness"],["Preferences","Privacy, latency, cost, capacity and reliability weights"],["Lifecycle","Profiles, tenant policies, versions and rollback"]],
      fields:[
        ["allowedModes / blockedModes","Restrict destinations to permitted modes such as local, private or cloud. Blocked modes are excluded even if their score would be high."],
        ["allowedRegions","Defines target regions allowed to process the workload. The target must carry matching region metadata."],
        ["sensitiveDataMode","Controls sensitive data handling: balanced, prefer-local, local-only or private-only."],
        ["maxHeartbeatAgeMs","Sets a freshness ceiling. Stale target state can be rejected instead of trusted indefinitely."],
        ["rules","Matches workload type, sensitivity or required capability. Higher-priority rules apply after lower-priority rules."],
        ["weights","Adjusts soft scoring only after hard eligibility. Weights cannot override residency or a strict budget failure."]
      ],
      steps:[
        ["Choose a baseline profile","Use balanced, localFirst, privacyFirst, latencyFirst, costFirst or strictLocalSensitive as a starting point."],
        ["Add hard boundaries","Set allowed modes, regions, data sensitivity and heartbeat freshness where the organisation requires them."],
        ["Tune preferences","Adjust weights only for trade-offs that are genuinely acceptable after hard requirements pass."],
        ["Simulate and version","Compare current and candidate policies against the same workload and targets. Save after review; use version history and rollback for controlled changes."]
      ],
      outputs:[
        ["policyRulesApplied","Identifies workload-aware rules that matched the request."],
        ["rejected reasons","Shows whether a candidate failed mode, privacy, residency, capability, freshness or strict budget checks."],
        ["simulation impact","Shows route changes and estimate deltas without mutating state or executing a provider."],
        ["policy history","Keeps tenant policy versions so changes can be reviewed and rolled back."]
      ],
      cautions:[
        "A profile is a starting point, not a legal or compliance certification. Map rules to actual data classifications and provider contracts.",
        "A region label is only as trustworthy as its source. Confirm what the connector reports and which processing boundary it covers.",
        "The current public API uses API-key scopes and credential-bound tenant context. Human membership and enterprise SSO are separate future capabilities."
      ],
      example:{method:"POST",path:"/v1/decide",note:"Example for a sensitive workload. The result depends on the targets registered in the authenticated tenant.",payload:{workload:{type:"legal-llm",sensitivity:"high",requiredCapabilities:["text-generation"]},policy:{profile:"strictLocalSensitive"}}},
      consoleRoute:"policy-workbench",consoleLabel:"Open Policy Workbench",
      docs:[["Policy profiles","/docs/policy-profiles.md"],["Policy rules","/docs/policy-rules.md"]]
    },
    {
      id:"explainability", number:"03", label:"Decision Explanation", category:"EXPLANATION / EVIDENCE",
      title:"Understand the decision—not just the destination name.",
      intro:"A placement result should be inspectable. LOCD reports why a target qualified, which other options remained eligible and which candidates were rejected before ranking.",
      summary:"Give engineers the evidence to review a route, diagnose an unexpected result and compare candidate trade-offs.",
      facts:[["Selected","Winning target, route, score and confidence"],["Alternatives","Eligible candidates ranked behind the winner"],["Rejected","Candidates excluded with explicit reason codes"]],
      fields:[
        ["reasons","Human-readable explanation signals for the selected route. Use them to understand which requirements supported the result."],
        ["alternatives","Eligible targets that did not win. Compare known latency, cost, health and capacity signals."],
        ["rejected","Targets that failed one or more checks. Reason codes identify which gate prevented ranking."],
        ["evaluated","Candidate-level evaluation data for deeper debugging and controlled comparisons."],
        ["decisionId","Stable identifier that links decision metadata to a later outcome report."],
        ["confidence","A comparative confidence signal, not a prediction that a provider will succeed."]
      ],
      steps:[
        ["Start with the winner","Check selected route and target ID. Confirm the result refers to the intended workspace and registered infrastructure."],
        ["Read the reasons","Verify privacy, residency, capability, cost and latency conditions that matter for this workload."],
        ["Compare alternatives","Review other eligible targets. A lower-ranked option may have a different cost or latency trade-off worth considering."],
        ["Inspect rejections","Read exact rejection reasons before changing policy. A target may be missing a capability or fresh heartbeat rather than scoring poorly."]
      ],
      outputs:[
        ["Winner","A target selected from the eligible candidate set. If no target passes hard checks, LOCD returns no route."],
        ["Alternative","A valid candidate that scored lower under the current weights and snapshots."],
        ["Rejected","A target excluded by an explicit eligibility rule; score cannot rescue it."],
        ["Decision ID","The reference used when submitting measured success/failure, latency or cost through the outcomes API."]
      ],
      cautions:[
        "The score is a ranking value, not a percentage chance of success. Do not label it as a probability.",
        "An explanation is only as complete as the target metadata and policy supplied at decision time. Unknown cost or latency stays unknown.",
        "To improve estimates, submit measured outcomes against the returned decisionId. Do not feed estimates back as actual provider measurements."
      ],
      example:{
        method:"POST",path:"/v1/decide",
        note:"Illustrative request and response shape. Target names, numeric estimates and reasons below are sample values, not a live result.",
        payload:{workload:{type:"llm-inference",sensitivity:"medium"},constraints:{latencyBudgetMs:800,strictLatency:true}},
        response:{route:"local",targetId:"local-gpu",score:0.91,confidence:0.84,estimated:{latencyMs:420,costUsd:null},reasons:["target_available","required_capabilities_present","latency_within_budget"],alternatives:["private-inference"],rejected:[{targetId:"cloud-inference",reasons:["mode_blocked"]}],decisionId:"sample_decision_id"}
      },
      consoleRoute:"decision-lab",consoleLabel:"Open Decision Studio",
      docs:[["Decision API response","/docs/api.md"],["Decision model","/docs/decision-model.md"]]
    },
    {
      id:"hybrid-planning", number:"04", label:"Hybrid Planning", category:"WORKFLOW / MULTI-STAGE",
      title:"Validate every stage before a workload crosses boundaries.",
      intro:"Some workloads need more than one destination—for example, local redaction followed by private inference. LOCD validates ordered stages, target availability, per-stage data sensitivity and plan-level cost or latency constraints.",
      summary:"Describe a sequence of stages across distinct targets and check whether the complete plan passes the configured rules.",
      facts:[["Stage fields","Purpose, target ID and data sensitivity"],["Plan checks","Policy, availability, circuit state and strict estimates"],["Current boundary","Sequential validation; durable jobs are a future extension"]],
      fields:[
        ["steps[].id","Unique identifier for each stage, used in the plan result and execution receipt."],
        ["steps[].purpose","Human-readable explanation such as redact-identifiers or generate-response."],
        ["steps[].targetId","Selects a registered target. A plan must use at least two distinct target IDs."],
        ["steps[].dataSensitivity","Declares sensitivity for that stage, allowing policy evaluation at each stage."],
        ["constraints.maxLatencyMs","Sets a plan-level latency budget. Strict mode rejects plans exceeding the known total."],
        ["constraints.maxCostUsd","Sets a plan-level cost budget. Strict mode rejects over-budget or unknown-cost plans."]
      ],
      steps:[
        ["Break the workload into stages","Give each stage a purpose and stable ID. Keep transformations such as redaction explicit so the data boundary can be reviewed."],
        ["Assign a target to each stage","Use registered targets that expose required capabilities. The current planner requires at least two distinct target IDs."],
        ["Set sensitivity and budgets","Describe data sensitivity for every stage and choose plan-level cost and latency constraints."],
        ["Validate before execution","LOCD checks availability, circuit-breaker state, policy rules and strict estimates, then returns a valid or rejected plan with reasons."]
      ],
      outputs:[
        ["valid","True only when every stage and plan-level check passes."],
        ["steps","Normalized stage list with target, mode, sensitivity and estimate fields."],
        ["estimated","Total plan latency and cost when all required values are known; otherwise null."],
        ["rejected","Stage or plan failures such as target_not_found, policy mismatch or budget exceeded."]
      ],
      cautions:[
        "The current planner validates a linear ordered sequence. It is not yet a durable DAG orchestrator with parallel branches, persisted job recovery or compensation.",
        "A validated plan is not an executed workload. Dry-run is the safe default; live execution has separate gates and requires current registered targets and signed authorization.",
        "Data classification must reflect the actual data after each transformation. Do not lower sensitivity just to make a cloud target eligible."
      ],
      example:{method:"POST",path:"/v1/hybrid-plan",note:"Example only. Target IDs must already exist in the authenticated tenant. A live authorization is issued only for a valid plan evaluated against registered targets.",payload:{workload:{type:"llm-inference",sensitivity:"high"},constraints:{maxLatencyMs:1200,maxCostUsd:0.08,strictLatency:true,strictCost:true},policy:{profile:"strictLocalSensitive"},steps:[{id:"redact",purpose:"Remove identifying fields locally",targetId:"local-redaction",dataSensitivity:"high"},{id:"infer",purpose:"Run the approved inference stage",targetId:"private-inference",dataSensitivity:"medium"}]}},
      consoleRoute:"hybrid-planner",consoleLabel:"Open Hybrid Planner",
      docs:[["Execution boundary","/docs/execution.md"],["Hybrid plan API","/docs/api.md"]]
    },
    {
      id:"operations", number:"05", label:"Operations & Reliability", category:"OPERATIONS / OBSERVABILITY",
      title:"Operate from measured state, not decorative green indicators.",
      intro:"The operations surface brings together target registration, probes, heartbeats, circuit-breaker state, decision activity, observed outcomes and calibration. Each signal answers a different operational question.",
      summary:"Distinguish configured infrastructure from reachable targets, estimates from observations and readiness from production guarantees.",
      facts:[["Infrastructure","Registered target snapshots, probes and heartbeats"],["Decision history","Metadata-only decisions and submitted outcomes"],["Reliability","Circuit breakers, reliability history and calibration"]],
      fields:[
        ["Target availability","Latest normalized availability value. Check observation time and probe result before treating it as current."],
        ["Heartbeat freshness","Shows how recently a target reported state. Policies can reject snapshots older than the configured limit."],
        ["Circuit breaker","Tracks repeated failures and admission state. Open circuits prevent new calls until a controlled trial is allowed."],
        ["Decision outcomes","Measured success/failure, latency and cost can be submitted against a decision ID."],
        ["Calibration","Uses accumulated outcomes to adjust estimates when enough samples exist. It does not replace hard policy constraints."],
        ["Readiness and capabilities","Report whether configured stores and runtime features are available. A healthy process is not automatically production-ready."]
      ],
      steps:[
        ["Register and probe destinations","A target can exist in the registry without being reachable. Use supported probes and heartbeats to refresh evidence."],
        ["Watch freshness and circuit state","Investigate stale snapshots and repeated provider failures before changing routing weights."],
        ["Report actual outcomes","Submit measured latency, cost and success/failure for a decision. Do not use estimated values as feedback."],
        ["Review deployment capability","Check storage durability, shared coordination, live-execution gates and readiness. Keep preview deployments separate from customer-critical workloads."]
      ],
      outputs:[
        ["GET /v1/targets","Lists infrastructure visible to the authenticated tenant."],
        ["GET /v1/decisions and /v1/metrics","Expose recent decision metadata and aggregates."],
        ["GET /v1/reliability and /v1/calibration","Expose reliability and calibration signals available in the configured backend."],
        ["GET /v1/status and /ready","Report runtime capabilities and dependency readiness. Neither is a certification or contractual SLO."]
      ],
      cautions:[
        "A probe proves reachability at a point in time; it does not guarantee the next workload will succeed or that capacity will remain available.",
        "A configured 99.9% target is not a published service guarantee unless the service measures and commits to it.",
        "The checked-in Render Free profile uses an ephemeral filesystem and is a preview. Do not store customer-critical state or enable live execution there."
      ],
      example:{method:"GET",path:"/v1/status",note:"Authenticated read endpoint for the current API-key tenant. It does not expose secrets or prove provider reachability unless a probe has confirmed it.",payload:null},
      consoleRoute:"telemetry",consoleLabel:"Open Observability",
      docs:[["Observability","/docs/observability.md"],["Deployment","/docs/deployment.md"]]
    }
  ];
  const byId = new Map(demos.map(demo => [demo.id, demo]));
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
  const getUrl = () => new URL(window.location.href);
  const routeFor = id => {
    const url = getUrl();
    url.searchParams.set("demo", id);
    return url.pathname + url.search + url.hash;
  };
  const routeWithoutDemo = () => {
    const url = getUrl();
    url.searchParams.delete("demo");
    return url.pathname + url.search + url.hash;
  };

  function renderNavigation(activeId) {
    navigation.innerHTML = demos.map(demo =>
      '<button class="lm-demo-nav-item' + (demo.id === activeId ? ' is-active' : '') +
      '" type="button" data-demo-nav="' + esc(demo.id) + '"' +
      (demo.id === activeId ? ' aria-current="page"' : '') + '>' +
      '<span class="lm-demo-nav-number">' + esc(demo.number) + '</span>' +
      '<span class="lm-demo-nav-copy"><strong>' + esc(demo.label) + '</strong><small>' + esc(demo.category) + '</small></span>' +
      '<span class="lm-demo-nav-arrow" aria-hidden="true">↗</span></button>'
    ).join("");
  }

  function renderDemo(demo) {
    const example = demo.example.payload ? JSON.stringify(demo.example.payload, null, 2) : demo.example.path;
    const response = demo.example.response ? JSON.stringify(demo.example.response, null, 2) : "";
    const next = demos[(demos.findIndex(item => item.id === demo.id) + 1) % demos.length];
    const facts = demo.facts.map((item, index) =>
      '<div class="lm-demo-fact"><span>' + String(index + 1).padStart(2, "0") + ' / ' + esc(item[0]) +
      '</span><strong>' + esc(item[1]) + '</strong></div>').join("");
    const fields = demo.fields.map(item =>
      '<div class="lm-demo-definition-row"><dt><code>' + esc(item[0]) + '</code></dt><dd>' + esc(item[1]) + '</dd></div>').join("");
    const steps = demo.steps.map((item, index) =>
      '<li><span class="lm-demo-step-index">' + String(index + 1).padStart(2, "0") +
      '</span><div><h3>' + esc(item[0]) + '</h3><p>' + esc(item[1]) + '</p></div></li>').join("");
    const outputs = demo.outputs.map(item =>
      '<div><strong>' + esc(item[0]) + '</strong><p>' + esc(item[1]) + '</p></div>').join("");
    const cautions = demo.cautions.map(item => '<li>' + esc(item) + '</li>').join("");
    const docs = demo.docs.map(item =>
      '<a href="https://github.com/dheerendra7/LOCD-Engine---Local-or-Cloud-Decision-Engine/blob/main' +
      esc(item[1]) + '" target="_blank" rel="noopener noreferrer">' + esc(item[0]) + ' <span aria-hidden="true">↗</span></a>').join("");

    content.innerHTML =
      '<div class="lm-demo-page-kicker"><span>PLATFORM WALKTHROUGH</span><span aria-hidden="true">/</span><span>' + esc(demo.number) + ' OF 05</span></div>' +
      '<header class="lm-demo-page-hero"><div><div class="lm-demo-eyebrow"><span></span>' + esc(demo.category) + '</div>' +
      '<h1 id="home-demo-title">' + esc(demo.title) + '</h1><p class="lm-demo-lede">' + esc(demo.intro) + '</p></div>' +
      '<aside class="lm-demo-summary"><span class="lm-demo-summary-label">THE PRACTICAL OUTCOME</span><p>' + esc(demo.summary) +
      '</p><span class="lm-demo-summary-foot">LOCD / ' + esc(demo.label.toUpperCase()) + '</span></aside></header>' +
      '<div class="lm-demo-facts">' + facts + '</div>' +
      '<div class="lm-demo-content-grid"><div class="lm-demo-main-column">' +
      '<section class="lm-demo-section"><div class="lm-demo-section-heading"><span>01</span><div><h2>What you configure</h2><p>Understand the fields before sending a request.</p></div></div>' +
      '<dl class="lm-demo-definitions">' + fields + '</dl></section>' +
      '<section class="lm-demo-section"><div class="lm-demo-section-heading"><span>02</span><div><h2>How LOCD processes it</h2><p>The sequence to expect from the current implementation.</p></div></div>' +
      '<ol class="lm-demo-steps">' + steps + '</ol></section>' +
      '<section class="lm-demo-section"><div class="lm-demo-section-heading"><span>03</span><div><h2>How to read the result</h2><p>Focus on the signal that answers your operational question.</p></div></div>' +
      '<div class="lm-demo-output-list">' + outputs + '</div></section>' +
      '<section class="lm-demo-section lm-demo-limitations"><div class="lm-demo-section-heading"><span>04</span><div><h2>Important boundaries</h2><p>What this feature does not promise.</p></div></div>' +
      '<ul class="lm-demo-list">' + cautions + '</ul></section></div>' +
      '<aside class="lm-demo-side-column"><section class="lm-demo-code-panel"><div class="lm-demo-code-top"><div>' +
      '<span class="lm-demo-code-label">' + esc(demo.example.method) + '</span><strong>' + esc(demo.example.path) + '</strong></div><span class="lm-demo-code-kind">EXAMPLE</span></div>' +
      '<p class="lm-demo-code-note">' + esc(demo.example.note) + '</p><pre class="lm-demo-code"><code>' + esc(example) + '</code></pre>' +
      (demo.example.payload ? '<button class="lm-demo-copy-button" type="button" data-demo-copy="' + esc(demo.id) + '">Copy example request <span aria-hidden="true">⧉</span></button>' : '') +
      (response ? '<div class="lm-demo-response-heading"><span>ILLUSTRATIVE RESPONSE</span><span>NOT LIVE DATA</span></div><pre class="lm-demo-code lm-demo-response-code"><code>' + esc(response) + '</code></pre>' : '') +
      '</section><section class="lm-demo-next-panel"><span class="lm-demo-panel-label">CONTINUE IN THE CONSOLE</span>' +
      '<h2>Try the workflow with your own configured environment.</h2><p>The console uses the API key and tenant context you configure there. This public walkthrough never sends a workload or connects to a provider.</p>' +
      '<button class="lm-demo-console-button" type="button" data-demo-console="' + esc(demo.consoleRoute) + '">' + esc(demo.consoleLabel) + ' <span aria-hidden="true">→</span></button></section>' +
      '<section class="lm-demo-doc-panel"><span class="lm-demo-panel-label">SOURCE DOCUMENTATION</span>' + docs + '</section></aside></div>' +
      '<footer class="lm-demo-page-footer"><span><strong>' + esc(demo.number) + ' / 05</strong> · ' + esc(demo.label) + '</span>' +
      '<button class="lm-demo-next-button" type="button" data-demo-nav="' + esc(next.id) + '">Next walkthrough: ' + esc(next.label) + ' <span aria-hidden="true">→</span></button></footer>';
  }

  function focusables() {
    return Array.from(overlay.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter(element => !element.hidden && element.getAttribute("aria-hidden") !== "true");
  }

  function setDemo(id, historyMode, focus) {
    const demo = byId.get(id);
    if (!demo) return;
    if (!activeDemoId) returnFocus = document.activeElement;
    if (historyMode === "push") window.history.pushState({locdDemoId:id}, "", routeFor(id));
    else if (historyMode === "replace") window.history.replaceState(Object.assign({}, window.history.state || {}, {locdDemoId:id}), "", routeFor(id));
    activeDemoId = id;
    overlay.hidden = false;
    document.body.classList.add("lm-demo-is-open");
    publicSite.inert = true;
    const appShell = document.querySelector(".app-shell");
    if (appShell) appShell.inert = true;
    document.title = demo.label + " — LOCD";
    renderNavigation(id);
    renderDemo(demo);
    overlay.setAttribute("aria-labelledby", "home-demo-title");
    overlay.scrollTop = 0;
    if (focus !== false) (overlay.querySelector("[data-demo-back]") || overlay).focus({preventScroll:true});
  }

  function hideDemo(restoreFocus) {
    if (!activeDemoId) return;
    activeDemoId = null;
    overlay.hidden = true;
    document.body.classList.remove("lm-demo-is-open");
    publicSite.inert = false;
    const appShell = document.querySelector(".app-shell");
    if (appShell) appShell.inert = false;
    document.title = originalTitle;
    if (restoreFocus !== false && returnFocus && typeof returnFocus.focus === "function") returnFocus.focus({preventScroll:true});
    returnFocus = null;
  }

  function leaveDemo() {
    if (!activeDemoId) return;
    if (window.history.state && window.history.state.locdDemoId) {
      window.history.back();
      return;
    }
    window.history.replaceState({}, "", routeWithoutDemo());
    hideDemo(true);
  }

  function syncFromUrl() {
    const id = getUrl().searchParams.get("demo");
    if (id && byId.has(id)) setDemo(id, "none", false);
    else hideDemo(true);
  }

  function openConsole(route) {
    window.history.replaceState({}, "", routeWithoutDemo().replace(/#.*$/, ""));
    hideDemo(false);
    window.location.hash = route;
  }

  function copyText(value) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") return navigator.clipboard.writeText(value);
    return new Promise((resolve, reject) => {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      copied ? resolve() : reject(new Error("Clipboard access is unavailable in this browser."));
    });
  }

  document.addEventListener("click", event => {
    const card = event.target.closest("[data-demo-open]");
    if (card) { event.preventDefault(); setDemo(card.dataset.demoOpen, "push", true); return; }
    const nav = event.target.closest("[data-demo-nav]");
    if (nav) { event.preventDefault(); setDemo(nav.dataset.demoNav, "replace", true); return; }
    if (event.target.closest("[data-demo-back], [data-demo-close]")) { event.preventDefault(); leaveDemo(); return; }
    const consoleButton = event.target.closest("[data-demo-console]");
    if (consoleButton) { event.preventDefault(); openConsole(consoleButton.dataset.demoConsole); return; }
    const copyButton = event.target.closest("[data-demo-copy]");
    if (copyButton) {
      const demo = byId.get(copyButton.dataset.demoCopy);
      if (!demo || !demo.example.payload) return;
      const original = copyButton.innerHTML;
      copyButton.disabled = true;
      copyText(JSON.stringify(demo.example.payload, null, 2)).then(() => {
        copyButton.textContent = "Copied request";
      }).catch(error => {
        copyButton.textContent = error instanceof Error ? error.message : "Copy failed";
      }).finally(() => {
        window.setTimeout(() => { copyButton.innerHTML = original; copyButton.disabled = false; }, 1800);
      });
    }
  });

  document.addEventListener("keydown", event => {
    if (activeDemoId && event.key === "Escape") { event.preventDefault(); leaveDemo(); return; }
    const card = event.target.closest && event.target.closest("[data-demo-open]");
    if (card && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setDemo(card.dataset.demoOpen, "push", true); return; }
    if (!activeDemoId || event.key !== "Tab") return;
    const elements = focusables();
    if (!elements.length) { event.preventDefault(); overlay.focus(); return; }
    const first = elements[0], last = elements[elements.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  function setupPreviewControls() {
    const preview = document.querySelector(".lm-product-visual");
    const reopen = document.querySelector("#lm-preview-reopen");
    if (!preview || !reopen) return;
    const controls = Array.from(preview.querySelectorAll("[data-preview-window-action]"));
    function updateControls() {
      const minimized = preview.classList.contains("is-minimized");
      const maximized = preview.classList.contains("is-maximized");
      const minimize = controls.find(item => item.dataset.previewWindowAction === "minimize");
      const maximize = controls.find(item => item.dataset.previewWindowAction === "maximize");
      if (minimize) {
        minimize.setAttribute("aria-pressed", String(minimized));
        minimize.setAttribute("aria-label", minimized ? "Restore preview window" : "Minimize preview window");
        minimize.title = minimized ? "Restore preview" : "Minimize preview";
      }
      if (maximize) {
        maximize.setAttribute("aria-pressed", String(maximized));
        maximize.setAttribute("aria-label", maximized ? "Restore preview size" : "Expand preview window");
        maximize.title = maximized ? "Restore preview size" : "Expand preview";
      }
    }
    controls.forEach(control => control.addEventListener("click", () => {
      const action = control.dataset.previewWindowAction;
      if (action === "close") {
        preview.hidden = true;
        preview.classList.remove("is-minimized", "is-maximized");
        reopen.hidden = false;
        updateControls();
        reopen.focus();
      } else if (action === "minimize") {
        preview.classList.toggle("is-minimized");
        if (preview.classList.contains("is-minimized")) preview.classList.remove("is-maximized");
        updateControls();
      } else if (action === "maximize") {
        preview.classList.toggle("is-maximized");
        if (preview.classList.contains("is-maximized")) preview.classList.remove("is-minimized");
        updateControls();
      }
    }));
    reopen.addEventListener("click", () => {
      preview.hidden = false;
      preview.classList.remove("is-minimized", "is-maximized");
      reopen.hidden = true;
      updateControls();
      preview.scrollIntoView({behavior:"smooth",block:"center"});
      preview.querySelector('[data-preview-window-action="close"]')?.focus({preventScroll:true});
    });
    updateControls();
  }

  window.addEventListener("popstate", syncFromUrl);
  window.addEventListener("pageshow", syncFromUrl);
  setupPreviewControls();
  syncFromUrl();
})();