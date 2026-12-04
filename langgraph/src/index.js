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
//    either one:  add --check-mode end or --it-mode generated
//                 (defaults from shared/config/tutor-policy.json)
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
//    where a scripted run stops.
//    A scripted run stops after the last stage its script answers for: after C, or after D.
//    When the script also answers in I or T there is nothing left to stop before, so the run
//    goes to the end of the session and the guided I and T stages are measured too.
function scriptStopAfter(answers) {
  if (answers.I || answers.T) return undefined;
  return answers.D ? "D" : "C";
}

let session;
try {
  session = createSession({
    problemId,
    checkMode: flag("--check-mode") ?? undefined,
    itMode: flag("--it-mode") ?? undefined,
    stopAfter: script ? scriptStopAfter(script.answers) : undefined,
  });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

// 4. Where the student's answers come from
const rl = readline.createInterface({ input, output });

class ScriptExhausted extends Error {}

// In I and T the student sends code, which has several lines, while readline reads one
// line at a time: in the terminal a line holding only END closes the message. The API
// itself takes any string, so an editor sends the whole file in one call.
const codeStage = (stage) => stage === "I" || stage === "T";

// One listener for the whole message: asking line by line would lose the lines of a
// pasted block, which all arrive together.
function readLines() {
  return new Promise((resolve) => {
    const lines = [];
    const onLine = (line) => {
      if (line.trim().toUpperCase() === "END") {
        rl.off("line", onLine);
        resolve(lines.join("\n"));
        return;
      }
      lines.push(line);
    };
    rl.on("line", onLine);
  });
}

async function typedAnswer(reply) {
  if (!codeStage(reply.stage)) return rl.question("STUDENT: ");
  console.log("STUDENT (several lines allowed, finish with a line holding only END):");
  return readLines();
}

async function studentAnswer(reply) {
  if (!script) return typedAnswer(reply);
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
  // generated mode: the whole code and the whole trace, nothing to answer
  if ((reply.stage === "I" || reply.stage === "T") && reply.awaiting === "none") {
    console.log(reply.message);
    return;
  }
  console.log(`\nTUTOR: ${reply.message}`);
  if (reply.summary) console.log(reply.summary);
}

// Tutor messages a guardrail refused in one stage (graph.js writes the log, nothing reads it)
function guardrailRejections(result, key) {
  return (result.guardrailRejections ?? []).filter((r) => r.stage === key)
    .length;
}

// The metrics of a stage the run may never have reached
function stageMetrics(k, result) {
  const reached =
    result[`${k}Exit`] != null || (result[`${k}History`]?.length ?? 0) > 0;
  if (!reached) return {};
  return {
    [`${k}Hints`]: result[`${k}Hints`] ?? 0,
    [`${k}IssueTurns`]: result[`${k}IssueTurns`] ?? 0,
    [`${k}Exit`]: result[`${k}Exit`] ?? null,
    [`${k}GuardrailRejections`]: guardrailRejections(
      result,
      k.toUpperCase(),
    ),
  };
}

async function main() {
  console.log(`Problem: ${session.problem}`);
  console.log(`Check mode: ${session.checkMode}`);
  console.log(`I and T mode: ${session.itMode}`);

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
    // I and T, guided mode only, and only when the run reached them: a scripted run stops
    // after C or D, so these keys are absent there instead of being a misleading zero.
    ...stageMetrics("i", result),
    ...stageMetrics("t", result),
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
      itMode: session.itMode,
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
      iOpenIssues: (result.iIssues ?? []).map((i) => i.kind),
      tOpenIssues: (result.tIssues ?? []).map((i) => i.kind),
      dAdvisories: result.dAdvisories ?? [],
      dDesignJudge: result.dChecked ?? null, // steps text, verdict and reason of the last design judge call
      code: result.code ?? null, // guided mode: the code the student wrote
      tResults: result.tResults ?? null, // one entry per case the checker ran
      // Every tutor message a guardrail refused, in every stage, with the refused text
      guardrailRejections: result.guardrailRejections ?? [],
      review: result.review ?? null,
      reviewFinal: result.reviewFinal ?? null, // guided mode: the review after I and T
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
