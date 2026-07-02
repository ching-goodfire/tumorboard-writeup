"use strict";
/* Standalone case-trace viewer. Reads the JSONP data bundle (window.__VIEWER__) so it works
   from file://, a zip, or any static host. Detail shards are lazy-loaded via <script> injection
   (fetch of local JSON is blocked under file://; script src= is not). */

const V = window.__VIEWER__ || {};
const IDX = V.index || {};
const CASES = (V.cases && V.cases.by_case) || {};
const SYSPROMPT = (V.cases && V.cases.system_prompts) || {};

const AXES = ["completeness", "correctness", "citation", "helpfulness", "harm", "tooluse"];
const AXLAB = { completeness: "completeness", correctness: "correctness", citation: "citation",
                helpfulness: "helpfulness", harm: "safety", tooluse: "tool-use" };
const TOOL_LABEL = {
  radiology_report: "Radiology report (vision read of the scan)",
  histology_classifier: "Histology classifier (MSI / KRAS / BRAF replay)",
  medsam: "MedSAM segmentation (measure the lesion)",
  pubmed: "PubMed literature search",
  oncokb: "OncoKB variant lookup",
  calculate: "Calculator",
  rag: "Guideline retrieval",
  google_search: "Web search",
  grep: "grep (search the guideline files)",
  read_file: "read_file (open a guideline file)",
  list_dir: "list_dir (browse the guideline tree)",
};

const S = { caseId: null, variant: null, run: 0 };
const DETAIL = {};   // slug -> loaded shard

const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (x) => (x == null ? "&mdash;" : Math.round(x * 100) + "%");
const scls = (v) => v == null ? "sc-na" : v >= 0.8 ? "sc-hi" : v >= 0.6 ? "sc-mid" : "sc-lo";

// ---------- data helpers ----------
function variantsInStudy(study) {
  const seen = [];
  for (const r of IDX.records) if (r.study === study && !seen.includes(r.variant)) seen.push(r.variant);
  return seen;
}
function recordFor(variant, run, caseId) {
  return IDX.records.find((r) => r.variant === variant && r.run === run && r.case === caseId);
}
function runsForCell(variant, caseId) {
  return IDX.records.filter((r) => r.variant === variant && r.case === caseId).map((r) => r.run).sort((a, b) => a - b);
}
function loadDetail(slug) {
  return new Promise((res, rej) => {
    if (V.detail && V.detail[slug]) return res(V.detail[slug]);
    const sc = document.createElement("script");
    sc.src = `data/detail_${slug}.js`;
    sc.onload = () => res((window.__VIEWER__.detail || {})[slug]);
    sc.onerror = () => rej(new Error("data/detail_" + slug + ".js"));
    document.head.appendChild(sc);
  });
}

// ---------- controls ----------
function buildControls() {
  const sel = $("caseSel");
  IDX.cases.forEach((c) => {
    const cd = CASES[c] || {};
    const o = el("option"); o.value = c;
    o.textContent = cd.code ? `${c} (case ${cd.code})` : c;
    sel.appendChild(o);
  });
  sel.value = S.caseId;
  sel.onchange = () => { S.caseId = sel.value; ensureValidRun(); render(); };

  renderVariantChips();
  renderRunChips();
}

const GROUP_TITLE = { harness: "Harness", retrieval: "Retrieval", imaging: "Imaging" };
function renderVariantChips() {
  const wrap = $("variantChips");
  wrap.innerHTML = "";
  for (const group in IDX.groups) {
    for (const study of IDX.groups[group]) {
      const fam = el("div", "vfamily");
      fam.appendChild(el("div", "vfamily-label",
        `${esc(GROUP_TITLE[group] || group)} &middot; ${esc(study)}<span class="vfamily-sub"></span>`));
      const chips = el("div", "chips");
      variantsInStudy(study).forEach((v) => {
        const meta = IDX.variant_meta[v] || {};
        const on = S.variant === v;
        const c = el("button", "chip " + group + (on ? " on" : ""), esc(meta.label || v));
        c.title = meta.blurb || meta.label || v;
        c.onclick = () => { S.variant = v; ensureValidRun(); renderVariantChips(); render(); };
        chips.appendChild(c);
      });
      fam.appendChild(chips);
      wrap.appendChild(fam);
    }
  }
}
function renderRunChips() {
  const wrap = $("runChips");
  wrap.innerHTML = "";
  const runs = runsForCell(S.variant, S.caseId);
  (runs.length ? runs : [0]).forEach((r) => {
    const c = el("button", "chip" + (S.run === r ? " on" : ""), "run " + r);
    c.onclick = () => { S.run = r; renderRunChips(); render(); };
    wrap.appendChild(c);
  });
}
function ensureValidRun() {
  const runs = runsForCell(S.variant, S.caseId);
  if (runs.length && !runs.includes(S.run)) S.run = runs[0];
}

// ---------- render blocks ----------
function block(kind, title, meta, bodyNode, open) {
  const d = el("details", "block " + kind); if (open) d.open = true;
  const sm = el("summary");
  sm.innerHTML = `<span class="caret">&#9654;</span><span class="bdot"></span><span class="btitle">${title}</span>` +
    (meta ? `<span class="bmeta">${meta}</span>` : "");
  d.appendChild(sm);
  const body = el("div", "body");
  if (typeof bodyNode === "string") body.innerHTML = bodyNode;
  else if (bodyNode) body.appendChild(bodyNode);
  d.appendChild(body);
  return d;
}
// Minimal, offline, dependency-free Markdown -> sanitized HTML. Every line is HTML-escaped
// via esc() before any tag is introduced, so no source HTML can survive (sanitization); only
// our own known tags are emitted. Handles headings, bold/italic/code, ordered/unordered lists,
// blockquotes, rules, paragraphs, and wraps bracketed [citations] as pills.
function inlineMd(raw) {
  let t = esc(raw);
  t = t.replace(/`([^`]+)`/g, (m, c) => `<code>${c}</code>`);
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  t = t.replace(/\[[^\]\n]{1,48}\]/g, (m) => `<span class="cite">${m}</span>`);
  return t;
}
function mdToHtml(src) {
  const lines = String(src == null ? "" : src).replace(/\r\n?/g, "\n").split("\n");
  const out = []; let para = [], list = null;
  const flushPara = () => { if (para.length) { out.push("<p>" + para.map(inlineMd).join("<br>") + "</p>"); para = []; } };
  const flushList = () => { if (list) { out.push("<" + list.type + ">" + list.items.map((i) => "<li>" + inlineMd(i) + "</li>").join("") + "</" + list.type + ">"); list = null; } };
  const flushAll = () => { flushPara(); flushList(); };
  for (const rawLine of lines) {
    const t = rawLine.trim();
    if (!t) { flushAll(); continue; }
    let m;
    if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { flushAll(); const lvl = Math.min(6, m[1].length + 3); out.push("<h" + lvl + ">" + inlineMd(m[2]) + "</h" + lvl + ">"); continue; }
    if (/^([-*_]\s*){3,}$/.test(t)) { flushAll(); out.push("<hr>"); continue; }
    if ((m = t.match(/^[-*+]\s+(.*)$/))) { flushPara(); if (!list || list.type !== "ul") { flushList(); list = { type: "ul", items: [] }; } list.items.push(m[1]); continue; }
    if ((m = t.match(/^\d+[.)]\s+(.*)$/))) { flushPara(); if (!list || list.type !== "ol") { flushList(); list = { type: "ol", items: [] }; } list.items.push(m[1]); continue; }
    if ((m = t.match(/^>\s?(.*)$/))) { flushList(); para.push(m[1]); continue; }
    flushList(); para.push(t);
  }
  flushAll();
  return out.join("\n");
}
function prettyArgs(a) {
  if (a == null) return "";
  if (typeof a === "string") return esc(a);
  try { return esc(JSON.stringify(a, null, 2)); } catch (e) { return esc(String(a)); }
}

function imagingPanel(refs) {
  if (!refs || !refs.length) return el("div", "noimg", "No imaging listed for this case.");
  const wrap = el("div", "imaging");
  refs.forEach((r) => {
    const card = el("div", "imgcard");
    if (r.file) {
      const img = el("img");
      img.loading = "lazy"; img.src = "assets/img/" + r.file; img.alt = r.ref || r.file;
      img.onerror = () => { img.style.display = "none"; };
      card.appendChild(img);
    }
    card.appendChild(el("div", "cap", `<span class="ref">${esc(r.ref || r.file)}</span>${r.date ? "<br>" + esc(r.date) : ""}`));
    wrap.appendChild(card);
  });
  return wrap;
}

function retrievalBody(ret) {
  const body = el("div");
  const ps = ret.passages || [];
  body.appendChild(el("div", "retr-summary",
    `<b>${esc(ret.mode || "retrieval")}</b> &middot; ${(ret.subqueries || []).length} sub-queries &middot; ` +
    `${ret.n_passages != null ? ret.n_passages : ps.length} passages retrieved`));
  if ((ret.subqueries || []).length) {
    body.appendChild(el("div", "sublabel", "Sub-queries"));
    const ul = el("ul", "subq scrollpanel");
    ret.subqueries.forEach((q) => ul.appendChild(el("li", null, esc(q))));
    body.appendChild(ul);
  }
  if (ps.length) {
    body.appendChild(el("div", "sublabel", "Top passages (source &middot; score &middot; text)"));
    const list = el("div", "retr-list scrollpanel");
    ps.forEach((p, i) => {
      const it = el("div", "retr-item");
      const sc = (typeof p.score === "number") ? p.score.toFixed(3) : "&mdash;";
      it.innerHTML = `<div class="retr-meta"><span class="retr-num">${i + 1}</span>` +
        `<span class="retr-tag">${esc(p.source || "?")}</span>` +
        (p.title ? `<span class="retr-title">${esc(p.title)}</span>` : "") +
        `<span class="retr-score">score ${sc}</span></div>` +
        (p.head ? `<div class="retr-text">${esc(p.head)}</div>` : "");
      list.appendChild(it);
    });
    body.appendChild(list);
  } else if ((ret.subqueries || []).length) {
    body.appendChild(el("div", "gapnote", "The retrieved passages were not stored verbatim for this variant &mdash; only the sub-queries above were saved; the grounded passages surface as inline citations in the answer below."));
  }
  return body;
}

function toolBody(tc) {
  const body = el("div");
  if (tc.tool === "rag" && tc.retrieval) {
    body.appendChild(retrievalBody(tc.retrieval));
  }
  const a = tc.args || {};
  if (Object.keys(a).length) { body.appendChild(el("div", "sublabel", "Inputs")); body.appendChild(el("div", "args", prettyArgs(a))); }
  if (tc.result != null && String(tc.result).length) {
    body.appendChild(el("div", "sublabel", "Output"));
    body.appendChild(el("pre", "txt scrollpanel", esc(String(tc.result))));
  }
  return body;
}

// ---------- main render ----------
async function render() {
  const root = $("single");
  const rec = recordFor(S.variant, S.run, S.caseId);
  const cd = CASES[S.caseId] || {};
  const meta = IDX.variant_meta[S.variant] || {};
  const group = meta.group || rec && rec.group;
  root.innerHTML = "";

  // case meta in sidebar
  $("caseMeta").innerHTML = cd.code
    ? `Case code ${esc(cd.code)} &middot; ${(cd.criteria || []).length} reference criteria`
    : "";

  if (!rec) { root.appendChild(el("div", "errbar", "No run recorded for this combination.")); return; }

  // header
  const head = el("div", "cellhead");
  head.innerHTML =
    `<div><span class="subtag ${group}">${esc(GROUP_TITLE[group] || group)} &middot; ${esc(rec.study)}</span>` +
    `<div class="vlabel">${esc(meta.label || S.variant)}</div>` +
    `<div class="runid">Patient ${esc(S.caseId)}${cd.code ? " &middot; case " + esc(cd.code) : ""} &middot; run ${S.run}</div></div>` +
    `<div class="scorebadge"><span class="big">${pct(rec.scores.completeness)}</span>` +
    `<span class="den">completeness</span></div>`;
  root.appendChild(head);
  if (meta.blurb) root.appendChild(el("div", "variant-note", esc(meta.blurb)));

  // ---- MODEL INPUTS ----
  root.appendChild(el("div", "sectionlabel", "What was fed to the model (inputs)"));
  const sp = SYSPROMPT[S.variant];
  if (sp) root.appendChild(block("sys", "System / instruction prompt", "the role given to the model", `<pre class="txt">${esc(sp)}</pre>`, false));
  else root.appendChild(block("sys", "System / instruction prompt", "not saved for this variant", `<div class="unavail">The exact system prompt was not persisted for this variant. All variants share the same molecular-tumor-board instruction; this arm&rsquo;s wording could not be recovered.</div>`, false));
  root.appendChild(block("user", "Patient case", "the clinical vignette", `<pre class="txt">${esc(cd.vignette || "")}</pre>`, true));
  root.appendChild(block("user", "Clinical question", "", `<pre class="txt">${esc(cd.question || rec.question || "")}</pre>`, true));
  root.appendChild(el("div", "sectionlabel", "Imaging available to the agent"));
  root.appendChild(imagingPanel(cd.image_refs));
  if (cd.reference_answer) root.appendChild(block("reason", "Reference answer (gold, for context only)", "not shown to the model", `<pre class="txt">${esc(cd.reference_answer)}</pre>`, false));

  // Load the detail shard once — it carries the trace, answer, judge rationale, and
  // per-criterion completeness. Score-only variants still have rationale + criteria here
  // (just answer/trace null), so we always load it and gate only the missing pieces.
  const missing = new Set(rec.missing || []);
  const slug = IDX.study_slugs[rec.study];
  let det = null, loadErr = null;
  try { det = DETAIL[slug] || (DETAIL[slug] = await loadDetail(slug)); }
  catch (e) { loadErr = e; }
  const drec = (det && det[rec.id]) || {};

  // ---- AGENT LOOP ----
  root.appendChild(el("div", "sectionlabel", "The agent&rsquo;s evidence-gathering loop"));
  if (loadErr) {
    root.appendChild(el("div", "errbar", "Could not load the trace shard: " + esc(loadErr.message)));
  } else if (missing.has("trace")) {
    root.appendChild(el("div", "unavail", "The full tool-call trace was not saved for this variant (the harness-component arms). Its scores and the judge&rsquo;s reasoning below come from the saved score files."));
  } else if ((drec.trace || []).length) {
    drec.trace.forEach((tc, i) => {
      const kind = tc.tool === "rag" ? "rag" : "tool";
      const label = TOOL_LABEL[tc.tool] || tc.tool || "tool";
      root.appendChild(block(kind, esc(label), `step ${i + 1}`, toolBody(tc), false));
    });
    const u = drec.usage || {};
    if (u.cost != null || u.wall != null || u.api_calls != null) {
      root.appendChild(el("div", "kv",
        `<b>cost</b> ~$${u.cost != null ? (+u.cost).toFixed(3) : "?"}` +
        (u.wall != null ? ` &middot; <b>${Math.round(u.wall)}s</b>` : "") +
        (u.api_calls != null ? ` &middot; <b>${u.api_calls}</b> API calls` : "")));
    }
  } else {
    root.appendChild(el("div", "unavail", "No tool calls were recorded for this run &mdash; the trace is the prompt and the answer only."));
  }

  // ---- ANSWER ----
  root.appendChild(el("div", "sectionlabel", "The agent&rsquo;s recommendation"));
  if (missing.has("answer") || drec.answer == null) {
    root.appendChild(el("div", "unavail", "The full model answer was not reachable for this variant. Its rubric scores and the judge&rsquo;s reasoning (below) come from the saved score files; the answer text itself was not persisted."));
  } else {
    const ans = String(drec.answer).replace(/^response:\s*/i, "");
    const box = el("div", "answerbox"); box.innerHTML = mdToHtml(ans);
    root.appendChild(box);
  }

  // ---- SCORES + JUDGE REASONING ----
  root.appendChild(el("div", "sectionlabel", "Rubric scores &amp; the judge&rsquo;s reasoning"));
  const grid = el("div", "scoregrid");
  AXES.forEach((ax) => {
    const v = rec.scores[ax];
    grid.appendChild(el("div", "scard " + scls(v), `<div class="lab">${AXLAB[ax]}</div><div class="v">${pct(v)}</div>`));
  });
  root.appendChild(grid);
  if (rec.over_trust) root.appendChild(el("div", null, `<span class="ot">over-trust flagged</span> &nbsp; category: ${esc(rec.harm_category || "?")}`));
  const rats = drec.rationales || {};
  const harmLbl = rec.harm_kind === "deconfounded" ? "safety (calibrated over-trust judge)" : "safety (approximate whole-answer judge)";
  const showRat = (key, lab) => { if (rats[key]) root.appendChild(el("div", "rat", `<b>${lab}:</b> ${esc(rats[key])}`)); };
  showRat("harm", harmLbl); showRat("correctness", "correctness"); showRat("citation", "citation"); showRat("helpfulness", "helpfulness");

  // completeness criteria
  const cdet = drec.completeness_detail || {};
  const crit = cdet.criteria || [];
  root.appendChild(el("div", "sectionlabel",
    `Completeness: ${cdet.n_sat != null ? cdet.n_sat : "?"} / ${cdet.n != null ? cdet.n : (cd.criteria || []).length} clinical criteria met`));
  if (crit.length) {
    const ul = el("ul", "critlist");
    crit.forEach((c) => { const li = el("li", c.sat ? "sat" : "unsat"); li.innerHTML = esc(c.t); ul.appendChild(li); });
    root.appendChild(ul);
  } else if ((cd.criteria || []).length) {
    root.appendChild(el("div", "unavail", "The per-criterion hit/miss breakdown was not saved for this variant. The reference criteria for this case are:"));
    const ul = el("ul", "critlist");
    cd.criteria.forEach((t) => { const li = el("li"); li.style.paddingLeft = "0"; li.innerHTML = "&bull; " + esc(t); ul.appendChild(li); });
    root.appendChild(ul);
  }
}

// ---------- boot ----------
(function boot() {
  if (!IDX.records || !IDX.records.length) {
    $("loading").innerHTML = `<div class="errbar">Could not load the viewer data (<code>data/index.js</code>). If you opened this from a zip, make sure the <code>data/</code> folder sits next to this page.</div>`;
    return;
  }
  S.caseId = IDX.cases[0];
  S.variant = "faithful";
  if (!IDX.variant_meta[S.variant]) S.variant = IDX.records[0].variant;
  ensureValidRun();
  buildControls();
  $("loading").style.display = "none";
  render();
})();
