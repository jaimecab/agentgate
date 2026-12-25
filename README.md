# AgentGate

**Verifiable 3-Tier Multi-Agent Orchestrator with Deterministic Pre-Filtering, a 2-Failure Escalation Circuit Breaker, an Adversarial Anti-Slop Gate, and SHA-256 Audit Receipts.**

- **Live Interactive Deployment:** https://jaimecab.github.io/agentgate/
- **Source Code:** https://github.com/jaimecab/agentgate
- **Zero External Dependencies:** Pure ES Modules running identically in Node.js (`>=20`) and modern browsers.

```mermaid
flowchart TD
    A["Raw Issues / Event Stream"] --> B["Tier 1: Deterministic Pre-Filter (-99.58% bytes)"]
    B --> C["Tier 2: EV Planner & File-Budgeted Plan"]
    C --> D["Tier 3: Bounded Executor (max 2 attempts)"]
    D -->|"Fail #1"| D
    D -->|"Fail #2 (Circuit Breaker)"| E["ESCALATE_TO_PLANNER"]
    D -->|"Pass"| F["Adversarial Anti-Slop Gate (7 rules)"]
    F -->|"All 7 Pass"| G["APPROVE_PR + SHA-256 Receipt"]
    F -->|"Any Fail"| H["BLOCK_PARK_DRAFT + SHA-256 Receipt"]
```

## What You Can Test in the Live Console

1. **Deterministic Pre-Filter:** Run 250 or 500 synthetic GitHub issues (Mulberry32 fixed seed `20261225`) — or paste your own JSON array — and inspect exact byte, token, cost, and millisecond runtime savings.
2. **Fault-Injected Circuit Breaker:** Toggle `1 failure` to watch local self-recovery on attempt 2, or `2 failures` to watch the breaker trip and escalate cleanly instead of burning quota in hallucination loops.
3. **Adversarial Anti-Slop Gate:** Inject a leaked GitHub PAT, CRLF line endings, a duplicate symbol already on `main`, or a host filesystem path and watch the 7-rule gate block publication.
4. **Verifiable Receipt:** Download the complete trace + metrics JSON signed with a deterministic WebCrypto `SHA-256` digest.

## Local Quick Start & Tests

```bash
npm test      # 12/12 unit & integration tests (node --test)
npm run demo  # Prints full JSON pipeline trace + SHA-256 receipt
```

## License

MIT
