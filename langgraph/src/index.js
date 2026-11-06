import { llmMetrics } from "./llm.js";
import readline from "node:readline/promises";
import "dotenv/config";
import { Command } from "@langchain/langgraph";

import { stdin as input, stdout as output } from "node:process";

import { graph } from "./graph.js";

import { readFileSync } from "node:fs";

const rl = readline.createInterface({
  input,
  output,
});

function ask(question) {
  return rl.question(question);
}

async function main() {
  const problemId = process.argv[2] ?? "largest-number";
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
  

  //add thread_id to the config
  const config = {
    configurable: {
      thread_id: "pcdit-session-1",
    },
  };

  // launch langraph
  let result = await graph.invoke(
    { problemId, problem: problemFile.statement, testCase },
    config,
  );

  while (result.__interrupt__?.length) {
    const request = result.__interrupt__[0].value; // the object passed to interrupt(...)
    let answer;

    if (request.type === "student-turn") {
      console.log(`\nTUTOR: ${request.message}`);
      answer = await ask("STUDENT: ");
    } else if (request.type === "confirm") {
      console.log("\nTUTOR: Here is what I understood:");
      console.log(JSON.stringify(request.summary, null, 2));
      answer = await ask("Is this right? (yes, or say what is wrong): ");
    }

    result = await graph.invoke(new Command({ resume: answer }), config);
  }

  console.log("\n--- FINAL STATE ---");
  console.log(result);

  console.log("\n--- LLM METRICS ---");
  console.log({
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
  });

  rl.close();
}

main().catch((error) => {
  if (error.code === "ABORT_ERR") process.exit(0);
  throw error;
});
