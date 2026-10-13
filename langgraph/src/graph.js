import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";

import { z } from "zod/v4";
import {
  problemPrompt,
  casesPrompt,
  designPrompt,
  implementationPrompt,
  testingPrompt,
} from "./prompts.js";
import { callLLM } from "./llm.js";
import { noCodeGuardrail } from "./guardrails.js";


const State = new StateSchema({
  problem: z.string(), //only initial required state

  testCase: z.string(), //only initial required state

  // at the beginning, graph invokes problem, testCase don't have problemDefinition it will be created by P. Same for the following node
  problemDefinition: z.string().optional(),

  problemGuardrailPassed: z.boolean().optional(),
  problemGuardrailFeedback: z.string().optional(),
  problemGuardrailAttempts: z.number().int().nonnegative().optional(),

  cases: z.string().optional(),

  design: z.string().optional(),

  implementation: z.string().optional(),

  testing: z.string().optional(),
});

async function problemNode(state) {
  console.log("\n[P] Problem Definition");
  const prompt = problemPrompt(state);
  const answer = await callLLM(prompt);

  return {
    problemDefinition: answer,
  };
}

function problemGuardrailNode(state) {
  console.log("\n[P] No-code guardrail");

  const result = noCodeGuardrail(state.problemDefinition);
  // prevent infinite loop
  const attempts = state.problemGuardrailAttempts ?? 0;

  return {
    problemGuardrailPassed: result.passed,
    problemGuardrailFeedback: result.passed ? undefined : result.feedback,
    problemGuardrailAttempts: result.passed ? attempts : attempts + 1,
  };
}

function routeAfterProblemGuardrail(state) {
  if (state.problemGuardrailPassed) {
    return "accepted";
  }

  if ((state.problemGuardrailAttempts ?? 0) < 3) {
    return "retry";
  }

  return "rejected";
}

async function casesNode(state) {
  const prompt = casesPrompt(state);
  const answer = await callLLM(prompt);

  console.log(`\n[C] Cases: ${answer}`);

  return {
    cases: answer,
  };
}

async function designNode(state) {
  console.log("\n[D] Design");

  const prompt = designPrompt(state);
  const answer = await callLLM(prompt);

  console.log(answer);

  return {
    design: answer,
  };
}

async function implementationNode(state) {
  console.log("\n[I] Implementation");

  const prompt = implementationPrompt(state);
  const answer = await callLLM(prompt);

  console.log(answer);

  return {
    implementation: answer,
  };
}

async function testingNode(state) {
  console.log("\n[T] Testing");

  const prompt = testingPrompt(state);
  const answer = await callLLM(prompt);

  console.log(answer);

  return {
    testing: answer,
  };
}

export const graph = new StateGraph(State)

  .addNode("P", problemNode)
  .addNode("P_GUARD", problemGuardrailNode)
  .addNode("C", casesNode)
  .addNode("D", designNode)
  .addNode("I", implementationNode)
  .addNode("T", testingNode)

  .addEdge(START, "P")
  .addEdge("P", "P_GUARD")
  .addConditionalEdges("P_GUARD", routeAfterProblemGuardrail, {
    accepted: "C",
    retry: "P",
    rejected: END,
  })
  .addEdge("C", "D")
  .addEdge("D", "I")
  .addEdge("I", "T")
  .addEdge("T", END)

  .compile();
