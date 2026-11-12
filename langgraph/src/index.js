import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import "dotenv/config";
import { Command } from "@langchain/langgraph";
import path from "node:path";

// 1. Arguments
//    interactive: node src/index.js largest-number
//    scripted:    node src/index.js --script ../shared/evaluation/scripts/largest-number-p-c.json
//    either one:  add --check-mode end (default from shared/config/tutor-policy.json)
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
// positional arguments: not a flag and not the value right after a flag
const positional = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const scriptPath = flag("--script");
const script = scriptPath ? JSON.parse(readFileSync(scriptPath, "utf8")) : null;
const problemId = script?.problemId ?? positional[0] ?? "largest-number";

// When the checker may block the student (docs/check-mode.md)
const tutorPolicy = JSON.parse(
  readFileSync(
    new URL("../../shared/config/tutor-policy.json", import.meta.url),
    "utf8",
  ),
);
const checkMode = flag("--check-mode") ?? tutorPolicy.checkMode.default;
if (!tutorPolicy.checkMode.allowed.includes(checkMode)) {
  console.error(`--check-mode must be one of: ${tutorPolicy.checkMode.allowed.join(", ")}`);
  process.exit(1);
}

// 2. Benchmark mode: provider and model come from the shared policy, not from .env
const policy = JSON.parse(
  readFileSync(
    new URL("../../shared/config/llm-policy.json", import.meta.url),
    "utf8",
  ),
);
if (script) {
  process.env.LLM_PROVIDER = policy.benchmark.provider; // only "openrouter" is supported here
  process.env.OPENROUTER_MODEL = policy.benchmark.model;
}
// Imported after section 2 on purpose: llm.js reads the provider and model when it is loaded.
const { graph, runStats } = await import("./graph.js");
const { llmMetrics } = await import("./llm.js");

// 3. Where the student's answers come from
const rl = readline.createInterface({ input, output });
const transcript = [];

class ScriptExhausted extends Error {}

async function studentAnswer(request, question) {
  if (!script) return rl.question(question);
  const list = script.answers[request.stage] ?? [];
  if (list.length === 0)
    throw new ScriptExhausted(`script exhausted at ${request.stage}`);
  const answer = list.shift();
  console.log(question + answer);
  return answer;
}

async function main() {
  const problemFile = JSON.parse(
    readFileSync(
      new URL(
        `../../shared/datasets/problems/${problemId}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const first = problemFile.tests[0];
  const testCase = `${problemFile.functionName}(${first.args.map((a) => JSON.stringify(a)).join(", ")}) -> ${JSON.stringify(first.expected)}`;
  console.log(`Problem: ${problemFile.statement}`);
  console.log(`Check mode: ${checkMode}`);

   const config = { configurable: { thread_id: `pcdit-${Date.now()}` } };
   // A scripted run stops after the last stage of its script (C, or D when the script has D answers),
   // then the review; the graph itself skips the stages after it.
   const stopAfter = script ? (script.answers.D ? "D" : "C") : undefined;

  // 4. Dialogue loop
  let result = await graph.invoke(
    {
      problemId,
      problem: problemFile.statement,
      testCase,
      checkMode,
      stopAfter,
    },
    config,
  );
  let status = "completed";
  try {
    while (result.__interrupt__?.length) {
      const request = result.__interrupt__[0].value; // the object passed to interrupt(...)
      let answer;
      if (request.type === "student-turn") {
        console.log(`\nTUTOR: ${request.message}`);
        transcript.push({
          stage: request.stage,
          role: "tutor",
          text: request.message,
        });
        answer = await studentAnswer(request, "STUDENT: ");
      } else if (request.type === "confirm") {
        console.log("\nTUTOR: Here is what I understood:");
        console.log(JSON.stringify(request.summary, null, 2));
        transcript.push({
          stage: request.stage,
          role: "tutor",
          text: `Summary: ${JSON.stringify(request.summary)}`,
        });
        answer = await studentAnswer(
          request,
          "Is this right? (yes, or say what is wrong): ",
        );
      }
      transcript.push({ stage: request.stage, role: "student", text: answer });
      result = await graph.invoke(new Command({ resume: answer }), config);
    }
  } catch (error) {
    status =
      error instanceof ScriptExhausted
        ? error.message.replaceAll(" ", "-")
        : `error: ${error.message}`;
    console.log(`\n[run] ${status}`);
  }
  if (result.review?.message)
    transcript.push({
      stage: "review",
      role: "tutor",
      text: result.review.message,
    });

  const metrics = {
    provider: llmMetrics.provider,
    model: llmMetrics.model,
    calls: llmMetrics.calls,
    failedCalls: llmMetrics.failedCalls,
    promptTokens: llmMetrics.promptTokens,
    answerTokens: llmMetrics.answerTokens,
    totalTokens: llmMetrics.totalTokens,
    timeInLLMCallsSeconds: Number(
      (llmMetrics.timeInLLMCallsMs / 1000).toFixed(2),
    ),
    invalidJson: runStats.invalidJson,
    pHints: result.pHints ?? 0,
    cHints: result.cHints ?? 0,
    dHints: result.dHints ?? 0,
    pExit: result.pExit ?? null,
    cExit: result.cExit ?? null,
    dExit: result.dExit ?? null,
  };
  if (!script) {
    console.log("\n--- FINAL STATE ---");
    console.log(result);
  }
  console.log("\n--- LLM METRICS ---");
  console.log(metrics);

  // 5. Run file, same format for LangGraph and CrewAI
  if (script) {
    const runId = `langgraph-${problemId}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    const run = {
      runId,
      framework: "langgraph",
      provider: metrics.provider,
      model: metrics.model,
      problemId,
      checkMode,
      script: path.relative(
        path.resolve(new URL("../..", import.meta.url).pathname),
        path.resolve(scriptPath),
      ),
      status,
      metrics,
      pData: result.pData ?? null,
      cData: result.cData ?? null,
      dData: result.dData ?? null,
      checkLog: result.checkLog ?? [],
      pOpenIssues: (result.pIssues ?? []).map((i) => i.kind),
      cOpenIssues: (result.cIssues ?? []).map((i) => i.kind),
      dOpenIssues: (result.dIssues ?? []).map((i) => i.kind),
      dAdvisories: result.dAdvisories ?? [],
      dDesignJudge: result.dChecked ?? null, // steps text, verdict and reason of the last design judge call
      review: result.review ?? null,
      transcript,
    };
    const runsDir = new URL("../../shared/evaluation/runs/", import.meta.url);
    mkdirSync(runsDir, { recursive: true });
    writeFileSync(
      new URL(`${runId}.json`, runsDir),
      JSON.stringify(run, null, 2) + "\n",
    );
    console.log(`\n[run] saved shared/evaluation/runs/${runId}.json`);
  }
  rl.close();
}

main().catch((error) => {
  if (error.code === "ABORT_ERR") process.exit(0);
  throw error;
});
