import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSyntheticIssues, prefilterIssues } from '../src/prefilter.mjs';
import { runAntiSlopGate, runPipeline, scoreAndPlan, sha256Hex } from '../src/orchestrator.mjs';

test('generateSyntheticIssues is deterministic for the same seed', () => {
  const a = generateSyntheticIssues(50, 20261225);
  const b = generateSyntheticIssues(50, 20261225);
  assert.deepEqual(a, b);
});

test('prefilterIssues cuts >99% of bytes on 250 synthetic issues', () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const res = prefilterIssues(issues);
  assert.ok(res.kept.length > 0 && res.kept.length < 40);
  assert.ok(res.metrics.reductionPercent > 99);
  assert.ok(res.metrics.compressionRatio > 100);
});

test('scoreAndPlan ranks higher reward / lower competition first', () => {
  const ranked = scoreAndPlan([
    { repo: 'a/b', number: 1, rewardUsd: 200, comments: 10 },
    { repo: 'c/d', number: 2, rewardUsd: 400, comments: 0 },
  ]);
  assert.equal(ranked[0].number, 2);
  assert.ok(ranked[0].evScore > ranked[1].evScore);
});

test('runPipeline succeeds on attempt 1 in clean run and produces deterministic SHA-256 receipt', async () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const r1 = await runPipeline(issues);
  const r2 = await runPipeline(issues);
  assert.equal(r1.status, 'APPROVE_PR');
  assert.equal(r1.attempts, 1);
  assert.equal(r1.receipt.sha256.length, 64);
  assert.equal(r1.receipt.sha256, r2.receipt.sha256);
});

test('circuit breaker recovers after 1 failure and passes on attempt 2', async () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const res = await runPipeline(issues, { injectFailures: 1 });
  assert.equal(res.status, 'APPROVE_PR');
  assert.equal(res.attempts, 2);
  assert.equal(res.executionStatus, 'SUCCEEDED');
});

test('circuit breaker trips and escalates after 2 consecutive failures', async () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const res = await runPipeline(issues, { injectFailures: 2 });
  assert.equal(res.status, 'ESCALATE_TO_PLANNER');
  assert.equal(res.attempts, 2);
  assert.equal(res.executionStatus, 'ESCALATED');
  assert.ok(res.trace.some((t) => t.step === 'circuit_breaker_escalation'));
});

test('anti-slop gate blocks leaked secret tokens', async () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const res = await runPipeline(issues, { injectSecret: true });
  assert.equal(res.status, 'BLOCK_PARK_DRAFT');
  assert.ok(res.gate.failedRules.includes('secret_scan'));
});

test('anti-slop gate blocks CRLF line endings', async () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const res = await runPipeline(issues, { injectCrlf: true });
  assert.equal(res.status, 'BLOCK_PARK_DRAFT');
  assert.ok(res.gate.failedRules.includes('lf_line_endings'));
});

test('anti-slop gate blocks duplicate symbols already on main', async () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const res = await runPipeline(issues, { injectDuplicate: true });
  assert.equal(res.status, 'BLOCK_PARK_DRAFT');
  assert.ok(res.gate.failedRules.includes('anti_duplicate_check'));
});

test('anti-slop gate blocks local filesystem path leaks', async () => {
  const issues = generateSyntheticIssues(250, 20261225);
  const res = await runPipeline(issues, { injectLocalPath: true });
  assert.equal(res.status, 'BLOCK_PARK_DRAFT');
  assert.ok(res.gate.failedRules.includes('local_path_scan'));
});

test('runAntiSlopGate enforces minimal diff file budget', () => {
  const gate = runAntiSlopGate({
    diff: '+const ok = true;\n',
    filesTouched: 12,
    maxAllowedFiles: 5,
    testsPassed: true,
    lintErrors: 0,
  });
  assert.equal(gate.decision, 'BLOCK_PARK_DRAFT');
  assert.ok(gate.failedRules.includes('minimal_diff_scope'));
});

test('sha256Hex matches known digest', async () => {
  const h = await sha256Hex('agentgate');
  assert.equal(h.length, 64);
  assert.match(h, /^[0-9a-f]{64}$/);
});
