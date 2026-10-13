import { llmMetrics } from "./llm.js";
import readline from "node:readline/promises";
import "dotenv/config";
import { Command } from "@langchain/langgraph";

import { stdin as input, stdout as output } from "node:process";

import { graph } from "./graph.js";

const rl = readline.createInterface({
  input,
  output,
});

function ask(question) {
  return rl.question(question);
}

async function main() {
  const problem = await ask("What is the problem? "); // wait the user input with promise

  const testCase = await ask("What is the test case? ");

  //add thread_id to the config
  const config = {
    configurable: {
      thread_id: "pcdit-session-1",
    },
  };

  // launch langraph
  let result = await graph.invoke(
    {
      problem,
      testCase,
    },
    config,
  );

  while (result.__interrupt__?.length) {
    //check if the graph is interrupted
    const reviewRequest = result.__interrupt__[0].value; //get informations give by interrupt()

    console.log("\n--- HUMAN REVIEW ---");
    console.log(reviewRequest);

    let decision = "";

    while (!["approve", "revise"].includes(decision)) {
      //deny any input that is not approve or revise
      decision = (await ask("Decision (approve/revise): "))
        .trim()
        .toLowerCase();
    }

    const feedback =
      decision === "revise" ? await ask("Feedback for revision: ") : ""; //if it is a revision, ask for feedback

    result = await graph.invoke(
      new Command({
        //transmit the decision and feedback to the graph
        resume: {
          decision,
          feedback,
        },
      }),
      config,
    );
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

main();
