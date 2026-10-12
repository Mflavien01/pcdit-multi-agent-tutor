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


const State = new StateSchema({
  problem: z.string(), //only initial required state

  testCase: z.string(), //only initial required state

  // at the beginning, graph invokes problem, testCase don't have problemDefinition it will be created by P. Same for the following node
  problemDefinition: z.string().optional(),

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
  .addNode("C", casesNode)
  .addNode("D", designNode)
  .addNode("I", implementationNode)
  .addNode("T", testingNode)

  .addEdge(START, "P")
  .addEdge("P", "C")
  .addEdge("C", "D")
  .addEdge("D", "I")
  .addEdge("I", "T")
  .addEdge("T", END)

  .compile();
