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
import {
  checkExample,
  checkType,
  checkOutputMeaning,
  checkerPrompts,
} from "./checker.js";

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
  pIssues: z
    .array(z.object({ kind: z.string(), note: z.string().optional() }))
    .optional(), // checker result for the current P data
  pChecked: z.any().optional(), // last checked text and result per field, so a field is checked once
  pNotesSeen: z.string().optional(), // issue kinds the tutor knew about when it wrote its last message
  pRewritten: z.boolean().optional(), // the tutor message was already rewritten once in this turn
  pRoute: z.enum(["student", "rewrite", "confirm"]).optional(),

  cHistory: z
    .array(z.object({ role: z.enum(["tutor", "student"]), text: z.string() }))
    .optional(),
  cVerdict: z.enum(["hint", "next"]).optional(),
  cData: z.any().optional(), // JSON of C, validated by the schema
  cHints: z.number().int().optional(),
  cExit: z.enum(["next", "limit"]).optional(), // same for C
  cIssues: z
    .array(z.object({ kind: z.string(), note: z.string().optional() }))
    .optional(), // checker result for the current C data
  cOutputsSeen: z.array(z.string()).optional(), // every expected output the student has announced, in order
  cNotesSeen: z.string().optional(), // issue kinds the tutor knew about when it wrote its last message
  cRewritten: z.boolean().optional(), // the tutor message was already rewritten once in this turn
  cRoute: z.enum(["student", "rewrite", "done"]).optional(),
  checkLog: z.array(z.any()).optional(), // every issue found, for the run file
  review: z.any().optional(), // issues still open after C and the message shown to the student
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
const tutorPolicy = JSON.parse(
  readFileSync(
    new URL("../../shared/config/tutor-policy.json", import.meta.url),
    "utf8",
  ),
);
const hintLimit = tutorPolicy.hintLimit; // per stage, see shared/config/tutor-policy.json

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
    // The LLM returns the full list every turn, so it can merge two wordings of the same condition.
    constraints: list(next.constraints).length
      ? [...new Set(list(next.constraints))]
      : list(previous.constraints),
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

const issueKinds = (issues) => (issues ?? []).map((i) => i.kind).join(",");

async function pTutorNode(state) {
  console.log("\n[P] Tutor");
  const raw = await callLLM(pTutorPrompt(state));
  const seen = state.checkMode === "end" ? "" : issueKinds(state.pIssues); // what the prompt showed
  try {
    const out = parseJSON(raw);
    return {
      tutorMessage: out.message ?? "",
      pVerdict: out.verdict === "next" ? "next" : "hint",
      // A rewrite only changes the message: the student said nothing new, so the data of the first pass is kept.
      pData: state.pRewritten ? state.pData : mergeP(state.pData, out.p),
      pNotesSeen: seen,
    };
  } catch {
    runStats.invalidJson += 1;
    return { tutorMessage: "", pVerdict: "hint", pNotesSeen: seen }; // unreadable JSON: P_GUARD will reject it
  }
}

// Compares the P data with the reference. Runs in both check modes (docs/check-mode.md).
// A field is checked again only when its text changed, to avoid paying twice for the same answer.
async function pRefNode(state) {
  const p = state.pData ?? {};
  const before = state.pChecked ?? {};
  const checked = { ...before };
  const checks = [
    [
      "input-type",
      "input.type",
      p.input?.type,
      (t) => checkType(state.problemId, "input", t),
    ],
    [
      "output-type",
      "output.type",
      p.output?.type,
      (t) => checkType(state.problemId, "output", t),
    ],
    [
      "output-meaning",
      "output.answer",
      p.output?.answer,
      (t) => checkOutputMeaning(state.problemId, state.problem, t),
    ],
  ];
  const issues = [];
  for (const [kind, field, value, check] of checks) {
    const text = value?.trim();
    if (!text) continue; // nothing to check yet: the schema check asks for it
    if (before[field]?.text !== text)
      checked[field] = { text, ok: await check(text) };
    if (checked[field].ok === false) issues.push({ kind });
  }

  // One log entry per student turn: a rewrite of the tutor message runs this node a second time.
  const log = state.checkLog ?? [];
  const entry = {
    stage: "P",
    turn: state.history?.length ?? 0,
    issues: issues.map((i) => i.kind),
  };
  const repeated = JSON.stringify(log.at(-1)) === JSON.stringify(entry);
  if (issues.length) console.log("[P] Checker:", issueKinds(issues));
  return {
    pIssues: issues,
    pChecked: checked,
    checkLog: issues.length && !repeated ? [...log, entry] : log,
  };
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
  // In "stage" mode the checker's issues keep the student in P; in "end" mode they never block.
  const blocking =
    state.checkMode !== "end" && (state.pIssues?.length ?? 0) > 0;

  if (state.pVerdict === "next" && schemaOk && !blocking)
    return { pHints: hints, pExit: "next", pRoute: "confirm" };
  // The message was written before the tutor knew these issues: rewrite it once, with the notes.
  if (
    blocking &&
    state.pNotesSeen !== issueKinds(state.pIssues) &&
    !state.pRewritten
  )
    return { pVerdict: "hint", pRewritten: true, pRoute: "rewrite" };
  if (firstTurn) return { pVerdict: "hint", pHints: hints, pRoute: "student" };
  if (hints + 1 > hintLimit.P)
    return {
      pVerdict: "hint",
      pHints: hints,
      pExit: "limit",
      pRoute: "confirm",
    }; // the message over the limit is never sent
  return { pVerdict: "hint", pHints: hints + 1, pRoute: "student" };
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
    pRewritten: false, // a new student turn allows a new rewrite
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
    pRewritten: false,
  };
}

async function cTutorNode(state) {
  console.log("\n[C] Tutor");
  const raw = await callLLM(cTutorPrompt(state));
  const seen = state.checkMode === "end" ? "" : issueKinds(state.cIssues); // what the prompt showed
  try {
    const out = parseJSON(raw);
    return {
      tutorMessage: out.message ?? "",
      cVerdict: out.verdict === "next" ? "next" : "hint",
      // A rewrite only changes the message: the student said nothing new, so the data of the first pass is kept.
      cData: state.cRewritten ? state.cData : mergeC(state.cData, out.c),
      cNotesSeen: seen,
    };
  } catch {
    runStats.invalidJson += 1;
    return { tutorMessage: "", cVerdict: "hint", cNotesSeen: seen }; // unreadable JSON: the guard will reject it
  }
}

// Compares the C data with the reference. Runs in both check modes (docs/check-mode.md).
async function cRefNode(state) {
  const input = state.cData?.example?.input?.trim();
  const output = state.cData?.example?.expectedOutput?.trim();
  if (!input || !output) return { cIssues: [] }; // nothing to check yet

  const issues = [];
  const status = await checkExample(state.problemId, input, output);
  if (status === "unparsed") issues.push({ kind: "example-unreadable" });
  if (status === "mismatch") issues.push({ kind: "expected-output-mismatch" });

  // The student changed the output they announced (4, then 7 after the working):
  // these are the student's own values, so the tutor may quote them.
  const seen = state.cOutputsSeen ?? [];
  const outputsSeen = seen.includes(output) ? seen : [...seen, output];
  if (seen.length && outputsSeen.length > seen.length)
    issues.push({
      kind: "working-mismatch",
      note: `first ${seen.at(-1)}, now ${output}`,
    });

  // One log entry per student turn: a rewrite of the tutor message runs this node a second time.
  const log = state.checkLog ?? [];
  const entry = {
    stage: "C",
    turn: state.cHistory?.length ?? 0,
    issues: issues.map((i) => i.kind),
  };
  const repeated = JSON.stringify(log.at(-1)) === JSON.stringify(entry);
  if (issues.length) console.log("[C] Checker:", issueKinds(issues));
  return {
    cIssues: issues,
    cOutputsSeen: outputsSeen,
    checkLog: issues.length && !repeated ? [...log, entry] : log,
  };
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
  // In "stage" mode the checker's issues keep the student in C; in "end" mode they never block.
  const blocking =
    state.checkMode !== "end" && (state.cIssues?.length ?? 0) > 0;

  if (state.cVerdict === "next" && schemaOk && !blocking)
    return { cHints: hints, cExit: "next", cRoute: "done" };
  // The message was written before the tutor knew these issues: rewrite it once, with the notes.
  if (
    blocking &&
    state.cNotesSeen !== issueKinds(state.cIssues) &&
    !state.cRewritten
  )
    return { cVerdict: "hint", cRewritten: true, cRoute: "rewrite" };
  if (firstTurn) return { cVerdict: "hint", cHints: hints, cRoute: "student" };
  if (hints + 1 > hintLimit.C)
    return { cVerdict: "hint", cHints: hints, cExit: "limit", cRoute: "done" }; // the message over the limit is never sent
  return { cVerdict: "hint", cHints: hints + 1, cRoute: "student" };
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
    cRewritten: false, // a new student turn allows a new rewrite
  };
}

const pGraph = new StateGraph(State)
  .addNode("P_TUTOR", pTutorNode)
  .addNode("P_GUARD", problemGuardrailNode)
  .addNode("P_REF", pRefNode)
  .addNode("P_CHECK", pCheckNode)
  .addNode("P_STUDENT", pStudentNode)
  .addNode("P_CONFIRM", pConfirmNode)
  .addEdge(START, "P_TUTOR")
  .addEdge("P_TUTOR", "P_GUARD")
  .addConditionalEdges("P_GUARD", routeAfterProblemGuardrail, {
    accepted: "P_REF",
    retry: "P_TUTOR",
    rejected: "P_REF",
  })
  .addEdge("P_REF", "P_CHECK")
  .addConditionalEdges("P_CHECK", (s) => s.pRoute, {
    confirm: "P_CONFIRM",
    student: "P_STUDENT",
    rewrite: "P_TUTOR",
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
  .addNode("C_REF", cRefNode)
  .addNode("C_CHECK", cCheckNode)
  .addNode("C_STUDENT", cStudentNode)
  .addEdge(START, "C_TUTOR")
  .addEdge("C_TUTOR", "C_GUARD")
  .addConditionalEdges("C_GUARD", routeAfterProblemGuardrail, {
    accepted: "C_REF",
    retry: "C_TUTOR",
    rejected: "C_REF",
  })
  .addEdge("C_REF", "C_CHECK")
  .addConditionalEdges("C_CHECK", (s) => s.cRoute, {
    done: END,
    student: "C_STUDENT",
    rewrite: "C_TUTOR",
  })
  .addEdge("C_STUDENT", "C_TUTOR")
  .compile();

// After the last checked stage (currently C): one neutral message listing what is still open,
// in both check modes (docs/check-mode.md). Fixed texts, no LLM call, never a reference value.
function reviewNode(state) {
  const open = [...new Set([...(state.pIssues ?? []), ...(state.cIssues ?? [])].map((i) => i.kind))];
  if (!open.length) return { review: { openIssues: [], message: "" } };
  const message = [checkerPrompts.reviewIntro, ...open.map((kind) => `- ${checkerPrompts.review[kind]}`)].join("\n");
  console.log(`\nTUTOR: ${message}`);
  return { review: { openIssues: open, message } };
}
const checkpointer = new MemorySaver();

export const graph = new StateGraph(State)
  .addNode("P", pGraph)
  .addNode("C", cGraph)
  .addNode("REVIEW", reviewNode)
  .addNode("D", designNode)
  .addNode("I", implementationNode)
  .addNode("T", testingNode)
  .addEdge(START, "P")
  .addEdge("P", "C")
  .addEdge("C", "REVIEW")
  .addEdge("REVIEW", "D")
  .addEdge("D", "I")
  .addEdge("I", "T")
  .addEdge("T", END)
  .compile({ checkpointer });
