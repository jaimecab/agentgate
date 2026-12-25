import { generateSyntheticIssues } from './prefilter.mjs';
import { runPipeline } from './orchestrator.mjs';

const issues = generateSyntheticIssues(250, 20261225);
const result = await runPipeline(issues);
console.log(JSON.stringify(result, null, 2));
