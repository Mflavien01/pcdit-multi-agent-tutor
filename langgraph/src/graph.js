import {
  StateGraph,
  StateSchema,
  START,
  END,
  interrupt,
  MemorySaver,
} from "@langchain/langgraph";
import { z } from "zod/v4";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import {
  pTutorPrompt,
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

  problemGuardrailPassed: z.boolean().optional(),
  problemGuardrailFeedback: z.string().optional(),
  problemGuardrailAttempts: z.number().int().nonnegative().optional(),

  problemId: z.string(),
  history: z
    .array(z.object({ role: z.enum(["tutor", "student"]), text: z.string() }))
    .optional(),
  tutorMessage: z.string().optional(),
  pVerdict: z.enum(["hint", "next"]).optional(),
  pData: z.any().optional(), // JSON of P, validate by the schema
  pHints: z.number().int().optional(),
  pConfirmed: z.boolean().optional(),

  cases: z.string().optional(),

  design: z.string().optional(),

  implementation: z.string().optional(),

  testing: z.string().optional(),
});

const pSchema = JSON.parse(
  readFileSync(
    new URL("../../shared/schemas/p-output.schema.json", import.meta.url),
    "utf8",
  ),
);
const validateP = new Ajv2020({ allErrors: true }).compile(pSchema);

function parseJSON(text) {
  return JSON.parse(text.replace(/^\s*```(json)?\s*|\s*```\s*$/g, ""));
}

// Keep what the student already said: an empty field from the LLM never erases a filled one.
function mergeP(previous = {}, next = {}) {
  const pick = (oldValue, newValue) =>
    typeof newValue === "string" && newValue.trim() ? newValue : (oldValue ?? "");
  const list = (value) => (Array.isArray(value) ? value : []);
  return {
    input: {
      answer: pick(previous.input?.answer, next.input?.answer),
      type: pick(previous.input?.type, next.input?.type),
    },
    output: {
      answer: pick(previous.output?.answer, next.output?.answer),
      type: pick(previous.output?.type, next.output?.type),
    },
    problem: pick(previous.problem, next.problem),
    constraints: [...new Set([...list(previous.constraints), ...list(next.constraints)])],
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

async function pTutorNode(state) {
  console.log("\n[P] Tutor");
  const raw = await callLLM(pTutorPrompt(state));
  try {
    const out = parseJSON(raw);
    return {
      tutorMessage: out.message ?? "",
      pVerdict: out.verdict === "next" ? "next" : "hint",
      pData: mergeP(state.pData, out.p),
    };
  } catch {
    return { tutorMessage: "", pVerdict: "hint" }; // unreadable JSON: P_GUARD will reject it
  }
}

function problemGuardrailNode(state) {
  console.log("\n[P] No-code guardrail");
  const attempts = state.problemGuardrailAttempts ?? 0;
  const result = state.tutorMessage
    ? noCodeGuardrail(state.tutorMessage)
    : {
        passed: false,
        feedback:
          "Your previous reply was not valid JSON. Reply with the JSON object only.",
      };

  if (result.passed) {
    return {
      problemGuardrailPassed: true,
      problemGuardrailFeedback: undefined,
      problemGuardrailAttempts: 0,
    };
  }
  const update = {
    problemGuardrailPassed: false,
    problemGuardrailFeedback: result.feedback,
    problemGuardrailAttempts: attempts + 1,
  };
  if (attempts + 1 >= 3) {
    update.tutorMessage =
      "Let's look at the problem statement again. What does the function receive as input?";
  }
  return update;
}

function pCheckNode(state) {
  const schemaOk = validateP(state.pData);
  if (!schemaOk) {
    console.log(
      "[P] Missing or empty:",
      validateP.errors.map((e) => e.instancePath || e.message).join(", "),
    );
  }
  const hints = state.pHints ?? 0;
  const firstTurn = !state.history?.length; // the opening question is not a hint

  if (state.pVerdict === "next" && schemaOk) return { pHints: hints };
  return { pVerdict: "hint", pHints: firstTurn ? hints : hints + 1 };
}

function routeAfterPCheck(state) {
  if (state.pVerdict === "next") return "confirm";
  if ((state.pHints ?? 0) >= 4) return "confirm"; // same limit as the CrewAI flow (max_hints = 4)
  return "student";
}

function pStudentNode(state) {
  const answer = interrupt({
    type: "student-turn",
    message: state.tutorMessage,
  });
  return {
    history: [
      ...(state.history ?? []),
      { role: "tutor", text: state.tutorMessage },
      { role: "student", text: answer },
    ],
    problemGuardrailAttempts: 0,
  };
}

function pConfirmNode(state) {
  const answer = interrupt({ type: "confirm", summary: state.pData });
  if (/^\s*y(es)?\b/i.test(answer)) return { pConfirmed: true };
  return {
    pConfirmed: false,
    history: [
      ...(state.history ?? []),
      {
        role: "tutor",
        text: `Here is my summary: ${JSON.stringify(state.pData)}. Is it right?`,
      },
      { role: "student", text: answer },
    ],
  };
}

const pGraph = new StateGraph(State)
  .addNode("P_TUTOR", pTutorNode)
  .addNode("P_GUARD", problemGuardrailNode)
  .addNode("P_CHECK", pCheckNode)
  .addNode("P_STUDENT", pStudentNode)
  .addNode("P_CONFIRM", pConfirmNode)
  .addEdge(START, "P_TUTOR")
  .addEdge("P_TUTOR", "P_GUARD")
  .addConditionalEdges("P_GUARD", routeAfterProblemGuardrail, {
    accepted: "P_CHECK",
    retry: "P_TUTOR",
    rejected: "P_CHECK",
  })
  .addConditionalEdges("P_CHECK", routeAfterPCheck, {
    confirm: "P_CONFIRM",
    student: "P_STUDENT",
  })
  .addEdge("P_STUDENT", "P_TUTOR")
  .addConditionalEdges(
    "P_CONFIRM",
    (s) => (s.pConfirmed ? "confirmed" : "revise"),
    { confirmed: END, revise: "P_TUTOR" },
  )
  .compile();


const checkpointer = new MemorySaver();

export const graph = new StateGraph(State)
  .addNode("P", pGraph)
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
  .compile({ checkpointer });
