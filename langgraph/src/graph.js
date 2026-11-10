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
  cTutorPrompt,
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
  checkMode: z.enum(["stage", "end"]).optional(), // when the checker may block: every stage (default) or only at the end
  history: z
    .array(z.object({ role: z.enum(["tutor", "student"]), text: z.string() }))
    .optional(),
  tutorMessage: z.string().optional(),
  pVerdict: z.enum(["hint", "next"]).optional(),
  pData: z.any().optional(), // JSON of P, validate by the schema
  pHints: z.number().int().optional(),
  pExit: z.enum(["next", "limit"]).optional(), // how P ended: complete answer or hint limit
  pConfirmed: z.boolean().optional(),

  cHistory: z
    .array(z.object({ role: z.enum(["tutor", "student"]), text: z.string() }))
    .optional(),
  cVerdict: z.enum(["hint", "next"]).optional(),
  cData: z.any().optional(), // JSON of C, validated by the schema
  cHints: z.number().int().optional(),
  cExit: z.enum(["next", "limit"]).optional(), // same for C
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
const cSchema = JSON.parse(
  readFileSync(
    new URL("../../shared/schemas/c-output.schema.json", import.meta.url),
    "utf8",
  ),
);
const ajv = new Ajv2020({ allErrors: true });
const validateP = ajv.compile(pSchema);
const validateC = ajv.compile(cSchema);
// Counters for the run file (same metric as invalidJson in the CrewAI flow)
export const runStats = { invalidJson: 0 };

function parseJSON(text) {
  return JSON.parse(text.replace(/^\s*```(json)?\s*|\s*```\s*$/g, ""));
}

// Keep what the student already said: an empty field from the LLM never erases a filled one.
function pick(oldValue, newValue) {
  return typeof newValue === "string" && newValue.trim()
    ? newValue
    : (oldValue ?? "");
}
function mergeP(previous = {}, next = {}) {
  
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
// Same idea as mergeP. Steps are replaced as a whole only when the LLM sends non-empty ones,
// because the student may rewrite the whole sequence.
function mergeC(previous = {}, next = {}) {
  const newSteps = Array.isArray(next.steps)
    ? next.steps.filter((s) => typeof s === "string" && s.trim())
    : [];
  return {
    example: {
      input: pick(previous.example?.input, next.example?.input),
      expectedOutput: pick(previous.example?.expectedOutput, next.example?.expectedOutput),
    },
    steps: newSteps.length ? newSteps : (previous.steps ?? []),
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
    runStats.invalidJson += 1;
    return { tutorMessage: "", pVerdict: "hint" }; // unreadable JSON: P_GUARD will reject it
  }
}

function problemGuardrailNode(state) {
  console.log("\n[guard] No-code guardrail");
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
      "Let's take it one small step at a time. Can you say a bit more about your last answer?";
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

  if (state.pVerdict === "next" && schemaOk)
    return { pHints: hints, pExit: "next" };
  if (firstTurn) return { pVerdict: "hint", pHints: hints };
  if (hints + 1 >= 4)
    return { pVerdict: "hint", pHints: hints, pExit: "limit" }; // 4th message is never sent
  return { pVerdict: "hint", pHints: hints + 1 };
}

function routeAfterPCheck(state) {
  if (state.pVerdict === "next" || state.pExit === "limit") return "confirm";
  return "student";
}

function pStudentNode(state) {
    const answer = interrupt({
      type: "student-turn",
      stage: "P",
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
  const answer = interrupt({
    type: "confirm",
    stage: "P",
    summary: state.pData,
  });  if (/^\s*y(es)?\b/i.test(answer)) return { pConfirmed: true };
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

async function cTutorNode(state) {
  console.log("\n[C] Tutor");
  const raw = await callLLM(cTutorPrompt(state));
  try {
    const out = parseJSON(raw);
    return {
      tutorMessage: out.message ?? "",
      cVerdict: out.verdict === "next" ? "next" : "hint",
      cData: mergeC(state.cData, out.c),
    };
  } catch {
    runStats.invalidJson += 1;
    return { tutorMessage: "", cVerdict: "hint" }; // unreadable JSON: the guard will reject it
  }
}

function cCheckNode(state) {
  const schemaOk = validateC(state.cData);
  if (!schemaOk) {
    console.log(
      "[C] Missing or empty:",
      validateC.errors.map((e) => e.instancePath || e.message).join(", "),
    );
  }
  const hints = state.cHints ?? 0;
  const firstTurn = !state.cHistory?.length; // the opening question is not a hint

  if (state.cVerdict === "next" && schemaOk)
    return { cHints: hints, cExit: "next" };
  if (firstTurn) return { cVerdict: "hint", cHints: hints };
  if (hints + 1 >= 4)
    return { cVerdict: "hint", cHints: hints, cExit: "limit" }; // 4th message is never sent
  return { cVerdict: "hint", cHints: hints + 1 };
}

function routeAfterCCheck(state) {
  if (state.cVerdict === "next" || state.cExit === "limit") return "done";
  return "student";
}

function cStudentNode(state) {
  const answer = interrupt({
    type: "student-turn",
    stage: "C",
    message: state.tutorMessage,
  });
  return {
    cHistory: [
      ...(state.cHistory ?? []),
      { role: "tutor", text: state.tutorMessage },
      { role: "student", text: answer },
    ],
    problemGuardrailAttempts: 0,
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

const cGraph = new StateGraph(State)
  .addNode("C_TUTOR", cTutorNode)
  .addNode("C_GUARD", problemGuardrailNode)
  .addNode("C_CHECK", cCheckNode)
  .addNode("C_STUDENT", cStudentNode)
  .addEdge(START, "C_TUTOR")
  .addEdge("C_TUTOR", "C_GUARD")
  .addConditionalEdges("C_GUARD", routeAfterProblemGuardrail, {
    accepted: "C_CHECK",
    retry: "C_TUTOR",
    rejected: "C_CHECK",
  })
  .addConditionalEdges("C_CHECK", routeAfterCCheck, {
    done: END,
    student: "C_STUDENT",
  })
  .addEdge("C_STUDENT", "C_TUTOR")
  .compile();
const checkpointer = new MemorySaver();

export const graph = new StateGraph(State)
  .addNode("P", pGraph)
  .addNode("C", cGraph)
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
