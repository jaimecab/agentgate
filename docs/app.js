import { generateSyntheticIssues } from './prefilter.mjs';
import { runPipeline } from './orchestrator.mjs';

const datasetSizeEl = document.getElementById('datasetSize');
const customJsonEl = document.getElementById('customJson');
const runBtn = document.getElementById('runBtn');
const downloadBtn = document.getElementById('downloadBtn');
const overallBadge = document.getElementById('overallBadge');

const kpiReduction = document.getElementById('kpiReduction');
const kpiBytes = document.getElementById('kpiBytes');
const kpiTokens = document.getElementById('kpiTokens');
const kpiRatio = document.getElementById('kpiRatio');
const kpiCost = document.getElementById('kpiCost');
const kpiRuntime = document.getElementById('kpiRuntime');
const kpiDecision = document.getElementById('kpiDecision');
const kpiChecks = document.getElementById('kpiChecks');

const barChart = document.getElementById('barChart');
const traceList = document.getElementById('traceList');
const traceCount = document.getElementById('traceCount');
const gateList = document.getElementById('gateList');
const receiptHash = document.getElementById('receiptHash');
const receiptPreview = document.getElementById('receiptPreview');

let lastResult = null;

datasetSizeEl.addEventListener('change', () => {
  customJsonEl.classList.toggle('hidden', datasetSizeEl.value !== 'custom');
});

function getInjectedFailures() {
  const checked = document.querySelector('input[name="failures"]:checked');
  return checked ? Number(checked.value) : 0;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

async function execute() {
  let issues;
  if (datasetSizeEl.value === 'custom') {
    try {
      issues = JSON.parse(customJsonEl.value || '[]');
      if (!Array.isArray(issues)) throw new Error('Expected a JSON array of issue objects.');
    } catch (err) {
      alert('Invalid custom JSON: ' + err.message);
      return;
    }
  } else {
    issues = generateSyntheticIssues(Number(datasetSizeEl.value), 20261225);
  }

  const res = await runPipeline(issues, {
    injectFailures: getInjectedFailures(),
    injectSecret: document.getElementById('injSecret').checked,
    injectCrlf: document.getElementById('injCrlf').checked,
    injectDuplicate: document.getElementById('injDup').checked,
    injectLocalPath: document.getElementById('injPath').checked,
  });

  lastResult = res;
  downloadBtn.disabled = false;

  const badgeClass = res.status === 'APPROVE_PR' ? 'ok' : res.status === 'ESCALATE_TO_PLANNER' ? 'warn' : 'bad';
  overallBadge.className = `status-pill ${badgeClass}`;
  overallBadge.textContent = res.status;

  const m = res.prefilter.metrics;
  kpiReduction.textContent = `-${m.reductionPercent}%`;
  kpiBytes.textContent = `${m.naiveBytes.toLocaleString('en-US')} B -> ${m.prefilteredBytes.toLocaleString('en-US')} B`;
  kpiTokens.textContent = `${m.prefilteredTokens.toLocaleString('en-US')}`;
  kpiRatio.textContent = `down from ${m.naiveTokens.toLocaleString('en-US')} (${m.compressionRatio}x smaller)`;
  kpiCost.textContent = `$${(m.prefilteredCostPerRunUsd * 100).toFixed(2)}`;
  kpiRuntime.textContent = `vs $${(m.naiveCostPerRunUsd * 100).toFixed(2)} naive · ${m.runtimeMs} ms`;
  kpiDecision.textContent = res.status === 'APPROVE_PR' ? 'APPROVE' : res.status === 'ESCALATE_TO_PLANNER' ? 'ESCALATE' : 'BLOCK';
  kpiChecks.textContent = res.gate ? `${res.gate.passedCount}/${res.gate.totalChecks} checks passed` : 'No target selected';

  const filteredPct = m.naiveBytes > 0 ? Math.max(2, (m.prefilteredBytes / m.naiveBytes) * 100) : 0;
  barChart.innerHTML = `
    <div class="bar-row"><span>Naive Raw Dump</span><div class="bar-track"><div class="bar-fill bar-naive" style="width:100%"></div></div><span class="mono">${m.naiveTokens.toLocaleString('en-US')} tok</span></div>
    <div class="bar-row"><span>Tier 1 Pre-Filtered</span><div class="bar-track"><div class="bar-fill bar-filtered" style="width:${filteredPct.toFixed(1)}%"></div></div><span class="mono">${m.prefilteredTokens.toLocaleString('en-US')} tok</span></div>
  `;

  traceCount.textContent = `${res.trace.length} events`;
  traceList.innerHTML = res.trace
    .map(
      (t) => `<li class="trace-item ${escapeHtml(t.status)}">
        <div class="trace-meta">#${t.seq} · ${escapeHtml(t.tier)} · ${escapeHtml(t.step)} [${escapeHtml(t.status)}]</div>
        <div>${escapeHtml(t.detail)}</div>
      </li>`
    )
    .join('');

  if (res.gate && res.gate.checks.length > 0) {
    gateList.innerHTML = res.gate.checks
      .map(
        (c) => `<div class="gate-item">
          <div><strong>${escapeHtml(c.name)}</strong><div class="mono">${escapeHtml(c.detail)}</div></div>
          <span class="${c.passed ? 'gate-pass' : 'gate-fail'}">${c.passed ? 'PASS' : 'FAIL'}</span>
        </div>`
      )
      .join('');
  } else {
    gateList.innerHTML = `<div class="gate-item"><div><strong>execution_circuit_breaker</strong><div class="mono">Stopped after 2 consecutive failures; artifact gate skipped until replanned.</div></div><span class="gate-fail">ESCALATED</span></div>`;
  }

  receiptHash.textContent = res.receipt.sha256;
  receiptPreview.textContent = JSON.stringify(
    {
      schema: res.receipt.schema,
      status: res.status,
      selected: res.selected ? `${res.selected.repo}#${res.selected.number} (EV=${res.selected.evScore})` : null,
      attempts: res.attempts,
      prefilter: res.prefilter.metrics,
      failedRules: res.gate?.failedRules ?? [],
      sha256: res.receipt.sha256,
    },
    null,
    2
  );
}

runBtn.addEventListener('click', execute);
downloadBtn.addEventListener('click', () => {
  if (!lastResult) return;
  const blob = new Blob([JSON.stringify(lastResult, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agentgate-receipt-${lastResult.receipt.sha256.slice(0, 12)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

// Auto-run once on load so judges see live verified metrics immediately.
execute();
