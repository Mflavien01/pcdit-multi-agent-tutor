import {
  StateGraph,
  StateSchema,
  START,
  END,
  interrupt,
  MemorySaver,
} from "@langchain/langgraph";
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

  humanDecision: z.enum(["approve", "revise"]).optional(),
  humanFeedback: z.string().optional(),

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

// at the first step, interrupt() stop the graph and show object to the application
//after resuming, interrupt() return the humain answer in review : {  decision: "approve",  feedback: "" } or {decision: "revise", feedback: "Clarify the input constraints." }

function humanReviewNode(state) {
  const review = interrupt({
    type: "problem-review",
    problemDefinition: state.problemDefinition,
    guardrailPassed: state.problemGuardrailPassed,
    guardrailFeedback: state.problemGuardrailFeedback,
    instructions: "Choose approve or revise.",
  });

  return {
    humanDecision: review.decision,
    humanFeedback: review.feedback ?? "",
    problemGuardrailFeedback:
      review.decision === "revise"
        ? review.feedback || "The human requested a revision."
        : state.problemGuardrailFeedback,
  };
}

function routeAfterHumanReview(state) {
  return state.humanDecision;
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


const checkpointer = new MemorySaver();

export const graph = new StateGraph(State)

  .addNode("P", problemNode)
  .addNode("P_GUARD", problemGuardrailNode)
  .addNode("P_HUMAN", humanReviewNode)
  .addNode("C", casesNode)
  .addNode("D", designNode)
  .addNode("I", implementationNode)
  .addNode("T", testingNode)

  .addEdge(START, "P")
  .addEdge("P", "P_GUARD")
  .addConditionalEdges("P_GUARD", routeAfterProblemGuardrail, {
    accepted: "P_HUMAN",
    retry: "P",
    rejected: "P_HUMAN",
  })
  .addConditionalEdges("P_HUMAN", routeAfterHumanReview, {
    approve: "C",
    revise: "P",
  })
  .addEdge("C", "D")
  .addEdge("D", "I")
  .addEdge("I", "T")
  .addEdge("T", END)

  .compile({ checkpointer });
