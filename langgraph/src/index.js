// Terminal front end of the agent: it reads the arguments, shows every TutorReply and
// writes the run file. The dialogue itself belongs to src/session.js (docs/agent-api.md).
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import "dotenv/config";
import path from "node:path";
import { createSession } from "./session.js";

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

// 2. Benchmark mode: provider and model come from the shared policy, not from .env.
//    Set before the session loads the graph, because llm.js reads them when it is loaded.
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

// 3. The session: when the checker may block the student (docs/check-mode.md), and
//    where a scripted run stops (after C, or after D when the script has D answers).
let session;
try {
  session = createSession({
    problemId,
    checkMode: flag("--check-mode") ?? undefined,
    stopAfter: script ? (script.answers.D ? "D" : "C") : undefined,
  });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

// 4. Where the student's answers come from
const rl = readline.createInterface({ input, output });

class ScriptExhausted extends Error {}

async function studentAnswer(reply) {
  if (!script) return rl.question("STUDENT: ");
  const list = script.answers[reply.stage] ?? [];
  if (list.length === 0)
    throw new ScriptExhausted(`script exhausted at ${reply.stage}`);
  const answer = list.shift();
  console.log("STUDENT: " + answer);
  return answer;
}

// 5. Showing one reply: the message, then the summary of the stage under it. The summary is
//    never part of the message, and the student sees it at every turn (docs/agent-api.md).
function show(reply) {
  if (reply.stage === "DONE") return;
  if (reply.stage === "I" || reply.stage === "T") {
    console.log(reply.message);
    return;
  }
  console.log(`\nTUTOR: ${reply.message}`);
  if (reply.summary) console.log(reply.summary);
}

async function main() {
  console.log(`Problem: ${session.problem}`);
  console.log(`Check mode: ${session.checkMode}`);

  // 6. Dialogue loop: one turn per reply, until the session says it is done
  let reply = await session.start();
  let status = "completed";
  try {
    while (!reply.done) {
      show(reply);
      reply =
        reply.awaiting === "none"
          ? await session.send("") // nothing was asked: ask for the next message
          : await session.send(await studentAnswer(reply));
    }
  } catch (error) {
    status =
      error instanceof ScriptExhausted
        ? error.message.replaceAll(" ", "-")
        : `error: ${error.message}`;
    console.log(`\n[run] ${status}`);
  }

  const result = session.state;
  const llmMetrics = session.llmMetrics;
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
    invalidJson: session.runStats.invalidJson,
    pHints: result.pHints ?? 0,
    cHints: result.cHints ?? 0,
    dHints: result.dHints ?? 0,
    // Turns where the checker had an issue open, blocking or not: comparable between modes
    pIssueTurns: result.pIssueTurns ?? 0,
    cIssueTurns: result.cIssueTurns ?? 0,
    dIssueTurns: result.dIssueTurns ?? 0,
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

  // 7. Run file, same format for LangGraph and CrewAI
  if (script) {
    const runId = `langgraph-${problemId}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    const run = {
      runId,
      framework: "langgraph",
      provider: metrics.provider,
      model: metrics.model,
      problemId,
      checkMode: session.checkMode,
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
      transcript: session.transcript,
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
