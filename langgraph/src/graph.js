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
  dTutorPrompt,
  iTutorPrompt,
  tTutorPrompt,
  pSummaryText,
  confirmQuestion,
  dPseudocodeEmpty,
  implementationPrompt,
  testingPrompt,
} from "./prompts.js";
import { callLLM } from "./llm.js";
import { noCodeGuardrail, noCodeFragmentGuardrail } from "./guardrails.js";
import {
  checkExample,
  checkType,
  checkOutputMeaning,
  checkDesignRules,
  checkStudentCode,
  judgeDesign,
  checkerPrompts,
} from "./checker.js";

// ---------- State ----------

const issues = z
  .array(z.object({ kind: z.string(), note: z.string().optional() }))
  .optional();
const turns = z
  .array(z.object({ role: z.enum(["tutor", "student"]), text: z.string() }))
  .optional();

// P, C and D are interactive stages built the same way (makeStage below), so they share these fields:
// pData / cData / dData, pHints / cHints / dHints, and so on.
function stageFields(k) {
  return {
    [`${k}Verdict`]: z.enum(["hint", "next"]).optional(),
    [`${k}Data`]: z.any().optional(), // the stage JSON, validated by shared/schemas/<k>-output.schema.json
    [`${k}Hints`]: z.number().int().optional(),
    [`${k}IssueTurns`]: z.number().int().optional(), // student turns with an issue open, in both check modes
    [`${k}Exit`]: z.enum(["next", "limit"]).optional(), // how the stage ended: complete answer or hint limit
    [`${k}Issues`]: issues, // checker result for the current stage data
    [`${k}NotesSeen`]: z.string().optional(), // issue kinds the tutor knew about when it wrote its last message
    [`${k}Rewritten`]: z.boolean().optional(), // the tutor message was already rewritten once in this turn
    [`${k}Route`]: z.enum(["student", "rewrite", "done"]).optional(),
  };
}

const State = new StateSchema({
  problem: z.string(), //only initial required state
  testCase: z.string(), //only initial required state
  problemId: z.string(),
  checkMode: z.enum(["stage", "end"]).optional(), // when the checker may block: every stage (default) or only at the end
  stopAfter: z.enum(["C", "D"]).optional(), // scripted runs: the last stage of the student script

  problemGuardrailPassed: z.boolean().optional(),
  problemGuardrailFeedback: z.string().optional(),
  problemGuardrailAttempts: z.number().int().nonnegative().optional(),
  // Every tutor message a guardrail refused, for the run file: which stage, which guardrail,
  // the attempt number, the refused text and the feedback sent back. Written only, read by
  // nothing in the flow: it does not change what the guardrail accepts.
  guardrailRejections: z
    .array(
      z.object({
        stage: z.string(),
        guard: z.string(),
        attempt: z.number().int(),
        message: z.string(),
        feedback: z.string(),
      }),
    )
    .optional(),
  tutorMessage: z.string().optional(),

  history: turns, // dialogue of P
  ...stageFields("p"),
  pConfirmed: z.boolean().optional(),
  pChecked: z.any().optional(), // last checked text and result per field, so a field is checked once

  cHistory: turns,
  ...stageFields("c"),
  cOutputsSeen: z.array(z.string()).optional(), // every expected output the student has announced, in order

  itMode: z.enum(["guided", "generated"]).optional(), // I and T: the student writes the code, or the LLM does

  dHistory: turns,
  ...stageFields("d"),
  dConfirmed: z.boolean().optional(),
  dPseudocode: z.string().optional(), // the running pseudocode of D, shown to the student every turn
  dChecked: z.any().optional(), // last pseudocode given to the design judge and its answer
  dAdvisories: z.array(z.string()).optional(), // issues logged but not blocking (design-structure)

  // I and T, guided mode: the student writes and corrects their own code
  code: z.string().optional(), // the student's current code, read from their own messages
  iHistory: turns,
  ...stageFields("i"),
  iChecked: z.any().optional(), // last code read by the static checks and its issues
  tHistory: turns,
  ...stageFields("t"),
  tChecked: z.any().optional(), // last code the checker ran and its issues
  tResults: z.array(z.any()).optional(), // one entry per case run, for the run file

  checkLog: z.array(z.any()).optional(), // every issue found, for the run file
  review: z.any().optional(), // issues still open after P, C and D, and the message shown
  reviewFinal: z.any().optional(), // same after I and T, guided mode only
  implementation: z.string().optional(), // generated mode only
  testing: z.string().optional(), // generated mode only
});

// ---------- Shared files ----------

const load = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const ajv = new Ajv2020({ allErrors: true });
// I and T share one schema: in both stages the data is the code the student wrote.
const studentCode = ajv.compile(
  load("../../shared/schemas/student-code.schema.json"),
);
const validate = {
  P: ajv.compile(load("../../shared/schemas/p-output.schema.json")),
  C: ajv.compile(load("../../shared/schemas/c-output.schema.json")),
  D: ajv.compile(load("../../shared/schemas/d-output.schema.json")),
  I: studentCode,
  T: studentCode,
};
const policy = load("../../shared/config/tutor-policy.json");
const hintLimit = policy.hintLimit; // per stage
const turnLimit = policy.turnLimit; // only for a stage that does not count every turn as a hint

// Counters for the run file (same metric as invalidJson in the CrewAI flow)
export const runStats = { invalidJson: 0 };

function parseJSON(text) {
  return JSON.parse(text.replace(/^\s*```(json)?\s*|\s*```\s*$/g, ""));
}

const issueKinds = (list) => (list ?? []).map((i) => i.kind).join(",");

// ---------- Merging what the LLM extracted with what the student already said ----------

// An empty field from the LLM never erases a filled one.
function pick(oldValue, newValue) {
  return typeof newValue === "string" && newValue.trim()
    ? newValue
    : (oldValue ?? "");
}
const list = (value) => (Array.isArray(value) ? value : []);

function mergeP(previous = {}, next = {}) {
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

// Steps are replaced as a whole only when the LLM sends non-empty ones,
// because the student may rewrite the whole sequence.
function mergeC(previous = {}, next = {}) {
  const newSteps = list(next.steps).filter(
    (s) => typeof s === "string" && s.trim(),
  );
  return {
    example: {
      input: pick(previous.example?.input, next.example?.input),
      expectedOutput: pick(
        previous.example?.expectedOutput,
        next.example?.expectedOutput,
      ),
    },
    steps: newSteps.length ? newSteps : (previous.steps ?? []),
  };
}

// Same rule for the D steps. A substep is a step too, at any depth; the LLM sometimes
// sends a plain sentence instead of an object, so a string is read as a step with nothing inside.
function mergeSteps(steps) {
  return list(steps)
    .map((s) => (typeof s === "string" ? { text: s, substeps: [] } : s))
    .filter((s) => typeof s?.text === "string" && s.text.trim())
    .map((s) => ({ text: s.text, substeps: mergeSteps(s.substeps) }));
}

function mergeD(previous = {}, next = {}) {
  const newSteps = mergeSteps(next.steps);
  return {
    pattern: pick(previous.pattern, next.pattern),
    steps: newSteps.length ? newSteps : (previous.steps ?? []),
  };
}

// I and T: the code is the student's own text, taken from their message and never from a
// tutor reply. A fenced block if there is one, otherwise a message that defines a function.
export function extractCode(message) {
  if (typeof message !== "string") return "";
  const fenced = [...message.matchAll(/```[\w+-]*\n?([\s\S]*?)```/g)].map(
    (m) => m[1],
  );
  if (fenced.length) return fenced.join("\n").trim();
  return /^\s*def\s+\w+\s*\(/m.test(message) ? message.trim() : "";
}

// The stage data of I and T is the code, so it is written here and not by the merge.
const codeFromStudent = (k) => (answer) => {
  const code = extractCode(answer);
  return code ? { code, [`${k}Data`]: { code } } : {};
};
const keepData = (previous) => previous; // I and T: the tutor returns no stage data

// ---------- Checker of each stage (docs/check-mode.md) ----------
// Each one returns the blocking issues, the issues only logged (advisories) and its own state updates.

// P: a field is checked again only when its text changed, to avoid paying twice for the same answer.
async function checkP(state) {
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
  const found = [];
  for (const [kind, field, value, check] of checks) {
    const text = value?.trim();
    if (!text) continue; // nothing to check yet: the schema check asks for it
    if (before[field]?.text !== text)
      checked[field] = { text, ok: await check(text) };
    if (checked[field].ok === false) found.push({ kind });
  }
  return { issues: found, update: { pChecked: checked } };
}

// C: run the instructor's solution on the student's example; the true output stays in the checker.
async function checkC(state) {
  const input = state.cData?.example?.input?.trim();
  const output = state.cData?.example?.expectedOutput?.trim();
  if (!input || !output) return { issues: [] }; // nothing to check yet

  const found = [];
  const status = await checkExample(state.problemId, input, output);
  if (status === "unparsed") found.push({ kind: "example-unreadable" });
  if (status === "mismatch") found.push({ kind: "expected-output-mismatch" });

  // The student changed the output they announced (4, then 7 after the working):
  // these are the student's own values, so the tutor may quote them.
  const seen = state.cOutputsSeen ?? [];
  const outputsSeen = seen.includes(output) ? seen : [...seen, output];
  if (seen.length && outputsSeen.length > seen.length)
    found.push({
      kind: "working-mismatch",
      note: `first ${seen.at(-1)}, now ${output}`,
    });
  return { issues: found, update: { cOutputsSeen: outputsSeen } };
}

// D: the rule without LLM (d-not-general). The same call returns the pseudocode of the
// student's steps, so the student, the tutor and the design judge all read the same text.
// The design judge runs later, on the pseudocode the student confirmed (dJudgeNode).
async function checkD(state) {
  const d = state.dData ?? {};
  if (!d.pattern?.trim() && !list(d.steps).length)
    return { issues: [], update: { dPseudocode: "" } }; // nothing said yet

  const rules = await checkDesignRules(
    state.problemId,
    d,
    state.cData?.example?.input ?? "",
  );
  return {
    issues: rules.issues.map((kind) => ({ kind })),
    update: { dPseudocode: rules.stepsText },
  };
}

// I: static checks of the student's code, nothing is executed. The same code is read once.
async function checkI(state) {
  const code = state.code?.trim();
  if (!code) return { issues: [] }; // no code yet: the schema check asks for it
  if (state.iChecked?.code === code) return { issues: state.iChecked.issues };
  const { issues } = await checkStudentCode(state.problemId, code);
  return { issues, update: { iChecked: { code, issues } } };
}

// T: the checker runs the student's code in its own process, on their example from C, on
// the instructor's tests and on the special cases. Only the issue kinds reach the tutor;
// which case failed stays here and in the run file, never on the student's screen.
async function checkT(state) {
  const code = state.code?.trim();
  const update = { tData: { code: code ?? "" } }; // the stage data is the student's code
  if (!code) return { issues: [], update };
  if (state.tChecked?.code === code)
    return { issues: state.tChecked.issues, update };
  const { issues, results } = await checkStudentCode(state.problemId, code, {
    run: true,
    cInput: state.cData?.example?.input ?? "",
  });
  const passed = results.filter((r) => r.status === "pass").length;
  console.log(`[T] Cases: ${passed}/${results.length} pass`); // no case name: the student reads this screen
  return {
    issues,
    update: { ...update, tChecked: { code, issues }, tResults: results },
  };
}

// ---------- One interactive stage: tutor, guard, checker, decision, student ----------

function makeStage({
  key,
  prompt,
  merge,
  check,
  historyKey,
  summary,
  hintsOnlyWithIssues = false,
  onStudent, // extra state updates read from the student's own message (I and T: their code)
  guard = plainGuard, // what the no-code guardrail accepts in this stage
  exitWhenComplete = false, // the stage ends on its data, not on the tutor's verdict
}) {
  const k = key.toLowerCase();
  const f = (name) => `${k}${name}`; // f("Data") is "pData" for P

  async function tutorNode(state) {
    console.log(`\n[${key}] Tutor`);
    const raw = await callLLM(prompt(state));
    const seen =
      state.checkMode === "end" ? "" : issueKinds(state[f("Issues")]); // what the prompt showed
    try {
      const out = parseJSON(raw);
      return {
        tutorMessage: out.message ?? "",
        [f("Verdict")]: out.verdict === "next" ? "next" : "hint",
        // A rewrite only changes the message: the student said nothing new, so the data of the first pass is kept.
        [f("Data")]: state[f("Rewritten")]
          ? state[f("Data")]
          : merge(state[f("Data")], out[k]),
        [f("NotesSeen")]: seen,
      };
    } catch {
      runStats.invalidJson += 1;
      return {
        tutorMessage: "",
        [f("Verdict")]: "hint",
        [f("NotesSeen")]: seen,
      }; // unreadable JSON: the guard will reject it
    }
  }

  // Runs in both check modes. One log entry per student turn: a rewrite runs this node a second time.
  async function refNode(state) {
    const { issues: found, advisories = [], update = {} } = await check(state);
    const log = state.checkLog ?? [];
    const entry = {
      stage: key,
      turn: state[historyKey]?.length ?? 0,
      issues: found.map((i) => i.kind),
      ...(advisories.length ? { advisories } : {}),
    };
    const repeated = JSON.stringify(log.at(-1)) === JSON.stringify(entry);
    const any = found.length || advisories.length;
    if (any)
      console.log(
        `[${key}] Checker:`,
        [
          ...found.map((i) => i.kind),
          ...advisories.map((a) => `${a} (not blocking)`),
        ].join(","),
      );
    // Student turns where the checker had an issue open, whether it blocked the student or
    // not: the same number in both check modes, so the two modes stay comparable. The
    // rewrite runs this node twice on the same turn, which "repeated" catches.
    const issueTurns =
      (state[f("IssueTurns")] ?? 0) + (found.length && !repeated ? 1 : 0);
    return {
      [f("IssueTurns")]: issueTurns,
      [f("Issues")]: found,
      ...update,
      checkLog: any && !repeated ? [...log, entry] : log,
    };
  }

  function checkNode(state) {
    const schemaOk = validate[key](state[f("Data")]);
    if (!schemaOk)
      console.log(
        `[${key}] Missing or empty:`,
        validate[key].errors.map((e) => e.instancePath || e.message).join(", "),
      );
    const hints = state[f("Hints")] ?? 0;
    const firstTurn = !state[historyKey]?.length; // the opening question is not a hint
    const open = state[f("Issues")];
    // In "stage" mode the checker's issues keep the student in the stage; in "end" mode they never block.
    const blocking = state.checkMode !== "end" && (open?.length ?? 0) > 0;

    // A stage with exitWhenComplete ends as soon as its required data is there, even when
    // the tutor would rather ask one more question: in P, the student reads the summary
    // instead and can still correct it or add a constraint there.
    const complete = exitWhenComplete || state[f("Verdict")] === "next";
    if (complete && schemaOk && !blocking)
      return { [f("Hints")]: hints, [f("Exit")]: "next", [f("Route")]: "done" };
    // The message was written before the tutor knew these issues: rewrite it once, with the notes.
    if (
      blocking &&
      state[f("NotesSeen")] !== issueKinds(open) &&
      !state[f("Rewritten")]
    )
      return {
        [f("Verdict")]: "hint",
        [f("Rewritten")]: true,
        [f("Route")]: "rewrite",
      };
    if (firstTurn)
      return {
        [f("Verdict")]: "hint",
        [f("Hints")]: hints,
        [f("Route")]: "student",
      };
    // A stage where the tutor asks one question per step of the student's answer (the D
    // scribe) counts a hint only when the checker has an open issue: there, the number of
    // turns follows the length of the algorithm, and the limit must follow the mistakes.
    if (hintsOnlyWithIssues && !blocking) {
      const turns = Math.floor((state[historyKey]?.length ?? 0) / 2);
      if (turns >= turnLimit[key]) {
        console.log(`[${key}] Turn limit reached (${turnLimit[key]})`);
        return {
          [f("Verdict")]: "hint",
          [f("Hints")]: hints,
          [f("Exit")]: "limit",
          [f("Route")]: "done",
        };
      }
      return {
        [f("Verdict")]: "hint",
        [f("Hints")]: hints,
        [f("Route")]: "student",
      };
    }
    if (hints + 1 > hintLimit[key])
      return {
        [f("Verdict")]: "hint",
        [f("Hints")]: hints,
        [f("Exit")]: "limit",
        [f("Route")]: "done",
      }; // the message over the limit is never sent
    return {
      [f("Verdict")]: "hint",
      [f("Hints")]: hints + 1,
      [f("Route")]: "student",
    };
  }

  // The summary travels with the question: inside the stage it is up to date, while the
  // state the parent graph gives back at an interrupt does not hold it yet.
  function studentNode(state) {
    const answer = interrupt({
      type: "student-turn",
      stage: key,
      message: state.tutorMessage,
      summary: summary(state),
    });
    return {
      [historyKey]: [
        ...(state[historyKey] ?? []),
        { role: "tutor", text: state.tutorMessage },
        { role: "student", text: answer },
      ],
      problemGuardrailAttempts: 0,
      [f("Rewritten")]: false, // a new student turn allows a new rewrite
      ...(onStudent ? onStudent(answer, state) : {}),
    };
  }

  // TUTOR → GUARD → REF → CHECK → (STUDENT → TUTOR | rewrite → TUTOR | done)
  return (doneTarget) =>
    new StateGraph(State)
      .addNode(`${key}_TUTOR`, tutorNode)
      .addNode(`${key}_GUARD`, makeGuardNode(guard, key))
      .addNode(`${key}_REF`, refNode)
      .addNode(`${key}_CHECK`, checkNode)
      .addNode(`${key}_STUDENT`, studentNode)
      .addEdge(START, `${key}_TUTOR`)
      .addEdge(`${key}_TUTOR`, `${key}_GUARD`)
      .addConditionalEdges(`${key}_GUARD`, routeAfterGuard, {
        accepted: `${key}_REF`,
        retry: `${key}_TUTOR`,
        rejected: `${key}_REF`,
      })
      .addEdge(`${key}_REF`, `${key}_CHECK`)
      .addConditionalEdges(`${key}_CHECK`, (s) => s[f("Route")], {
        done: doneTarget,
        student: `${key}_STUDENT`,
        rewrite: `${key}_TUTOR`,
      })
      .addEdge(`${key}_STUDENT`, `${key}_TUTOR`);
}

// ---------- Nodes shared by every stage ----------

// P, C and D: no code at all in a tutor message. I and T: no Python syntax either, not
// even a fragment between backticks, unless the student has already written it.
const plainGuard = (state) => noCodeGuardrail(state.tutorMessage);
const codeStageGuard = (state) =>
  noCodeFragmentGuardrail(state.tutorMessage, {
    code: state.code,
    problem: state.problem,
  });

// Which of the two guardrails a stage uses, so a rejection says which one refused the message
const guardNames = new Map([
  [plainGuard, "no-code"],
  [codeStageGuard, "no-code-fragment"],
]);

function makeGuardNode(check, key) {
  return function guardNode(state) {
    console.log("\n[guard] No-code guardrail");
    const attempts = state.problemGuardrailAttempts ?? 0;
    const result = state.tutorMessage
      ? check(state)
      : {
          passed: false,
          feedback:
            "Your previous reply was not valid JSON. Reply with the JSON object only.",
        };

    if (result.passed)
      return {
        problemGuardrailPassed: true,
        problemGuardrailFeedback: undefined,
        problemGuardrailAttempts: 0,
      };
    const update = {
      problemGuardrailPassed: false,
      problemGuardrailFeedback: result.feedback,
      problemGuardrailAttempts: attempts + 1,
      // Appended, like checkLog: the field has no reducer, so the whole list is rewritten
      guardrailRejections: [
        ...(state.guardrailRejections ?? []),
        {
          stage: key,
          guard: guardNames.get(check) ?? "no-code",
          attempt: attempts + 1,
          message: state.tutorMessage ?? "",
          feedback: result.feedback,
        },
      ],
    };
    if (attempts + 1 >= 3)
      update.tutorMessage =
        "Let's take it one small step at a time. Can you say a bit more about your last answer?";
    return update;
  };
}

function routeAfterGuard(state) {
  if (state.problemGuardrailPassed) return "accepted";
  if ((state.problemGuardrailAttempts ?? 0) < 3) return "retry";
  return "rejected";
}

// End of P only: the student confirms the summary, written in plain sentences.
function pConfirmNode(state) {
  const summary = pDefinition(state);
  const question = confirmQuestion.P;
  const answer = interrupt({ type: "confirm", stage: "P", question, summary });
  if (/^\s*y(es)?\b/i.test(answer)) return { pConfirmed: true };
  return {
    pConfirmed: false,
    history: [
      ...(state.history ?? []),
      { role: "tutor", text: `${question}\n${summary}` },
      { role: "student", text: answer },
    ],
    pRewritten: false,
  };
}

// End of D: the student confirms the pseudocode written from their own steps, as in P.
function dConfirmNode(state) {
  const summary = dPseudocode(state);
  const question = confirmQuestion.D;
  const answer = interrupt({ type: "confirm", stage: "D", question, summary });
  if (/^\s*y(es)?\b/i.test(answer)) return { dConfirmed: true };
  return {
    dConfirmed: false,
    dHistory: [
      ...(state.dHistory ?? []),
      { role: "tutor", text: `${question}\n${summary}` },
      { role: "student", text: answer },
    ],
    dRewritten: false,
  };
}

// Would the confirmed pseudocode solve the problem? The judge reads the instructor's
// explanation, so it runs here and not in the tutor's turn. Logged only, never blocking
// and never shown to the student (docs/check-mode.md).
async function dJudgeNode(state) {
  const pseudocode = state.dPseudocode ?? "";
  if (!pseudocode.trim() || state.dChecked?.stepsText === pseudocode) return {};
  const verdict = await judgeDesign(state.problemId, state.problem, pseudocode);
  const advisories = verdict.ok === false ? ["design-structure"] : [];
  if (advisories.length)
    console.log(`[D] Design judge: ${verdict.reason}\n${pseudocode}`);
  const log = state.checkLog ?? [];
  return {
    dChecked: { stepsText: pseudocode, ...verdict },
    dAdvisories: advisories,
    checkLog: advisories.length
      ? [
          ...log,
          {
            stage: "D",
            turn: state.dHistory?.length ?? 0,
            issues: [],
            advisories,
          },
        ]
      : log,
  };
}

// One neutral message listing what is still open, in both check modes
// (docs/check-mode.md). Fixed texts, no LLM call, never a reference value.
// Shown by the caller (src/session.js).
export function reviewOf(issueLists, intro = checkerPrompts.reviewIntro) {
  const open = [
    ...new Set(issueLists.flatMap((list) => (list ?? []).map((i) => i.kind))),
  ];
  if (!open.length) return { openIssues: [], message: "" };
  return {
    openIssues: open,
    message: [
      intro,
      ...open.map((kind) => `- ${checkerPrompts.review[kind]}`),
    ].join("\n"),
  };
}

// After the last stage that works on the student's words: P, C and D.
function reviewNode(state) {
  return {
    review: reviewOf([state.pIssues, state.cIssues, state.dIssues]),
  };
}

// After the last stage that works on the student's code: I and T (guided mode only).
function reviewFinalNode(state) {
  return {
    reviewFinal: reviewOf(
      [state.iIssues, state.tIssues],
      checkerPrompts.reviewFinalIntro,
    ),
  };
}

// Generated mode (itMode): the LLM alone writes the code and traces it, as in the first
// version of the prototype. Kept so that the earlier experiments can be reproduced.
async function implementationNode(state) {
  console.log("\n[I] Implementation");
  const answer = await callLLM(implementationPrompt(state));
  return { implementation: answer };
}

async function testingNode(state) {
  console.log("\n[T] Testing");
  const answer = await callLLM(testingPrompt(state));
  return { testing: answer };
}

// ---------- Graphs ----------

// What the student sees next to the dialogue: their definition in P and C, their pseudocode in D.
const pDefinition = (state) => pSummaryText(state.pData ?? {});
const dPseudocode = (state) => state.dPseudocode?.trim() || dPseudocodeEmpty;

const pGraph = makeStage({
  key: "P",
  prompt: pTutorPrompt,
  merge: mergeP,
  check: checkP,
  historyKey: "history",
  summary: pDefinition,
  exitWhenComplete: true, // input, output, their types and the problem: then the summary
})("P_CONFIRM")
  .addNode("P_CONFIRM", pConfirmNode)
  .addConditionalEdges(
    "P_CONFIRM",
    (s) => (s.pConfirmed ? "confirmed" : "revise"),
    {
      confirmed: END,
      revise: "P_TUTOR",
    },
  )
  .compile();
const cGraph = makeStage({
  key: "C",
  prompt: cTutorPrompt,
  merge: mergeC,
  check: checkC,
  historyKey: "cHistory",
  summary: pDefinition, // C works on the definition the student confirmed in P
})(END).compile();
// D ends like P: the student confirms the pseudocode, then the design judge reads it.
const dGraph = makeStage({
  key: "D",
  prompt: dTutorPrompt,
  merge: mergeD,
  check: checkD,
  historyKey: "dHistory",
  summary: dPseudocode,
  hintsOnlyWithIssues: true, // the scribe asks one question per step: those are not hints
})("D_CONFIRM")
  .addNode("D_CONFIRM", dConfirmNode)
  .addNode("D_JUDGE", dJudgeNode)
  .addConditionalEdges(
    "D_CONFIRM",
    (s) => (s.dConfirmed ? "confirmed" : "revise"),
    {
      confirmed: "D_JUDGE",
      revise: "D_TUTOR",
    },
  )
  .addEdge("D_JUDGE", END)
  .compile();

// I and T, guided mode: the student writes the code, the checker reads it (I) and runs it
// (T). Both show the pseudocode confirmed in D, which is what the code must follow.
const iGraph = makeStage({
  key: "I",
  prompt: iTutorPrompt,
  merge: keepData,
  check: checkI,
  historyKey: "iHistory",
  summary: dPseudocode,
  hintsOnlyWithIssues: true, // one question per step of the pseudocode: those are not hints
  onStudent: codeFromStudent("i"),
  guard: codeStageGuard,
})(END).compile();
const tGraph = makeStage({
  key: "T",
  prompt: tTutorPrompt,
  merge: keepData,
  check: checkT,
  historyKey: "tHistory",
  summary: dPseudocode,
  hintsOnlyWithIssues: true,
  onStudent: codeFromStudent("t"),
  guard: codeStageGuard,
})(END).compile();

const checkpointer = new MemorySaver();

// P → C → D → REVIEW → I → T. A scripted run that stops after C skips D; one that stops
// after D skips I and T. I and T are two stages in guided mode and two single nodes in
// generated mode (itMode in shared/config/tutor-policy.json).
export const graph = new StateGraph(State)
  .addNode("P", pGraph)
  .addNode("C", cGraph)
  .addNode("D", dGraph)
  .addNode("REVIEW", reviewNode)
  .addNode("REVIEW_FINAL", reviewFinalNode)
  .addNode("I", iGraph)
  .addNode("T", tGraph)
  .addNode("I_GENERATED", implementationNode)
  .addNode("T_GENERATED", testingNode)
  .addEdge(START, "P")
  .addEdge("P", "C")
  .addConditionalEdges(
    "C",
    (s) => (s.stopAfter === "C" ? "review" : "design"),
    {
      review: "REVIEW",
      design: "D",
    },
  )
  .addEdge("D", "REVIEW")
  .addConditionalEdges(
    "REVIEW",
    (s) =>
      s.stopAfter ? "stop" : s.itMode === "generated" ? "generated" : "guided",
    {
      stop: END,
      guided: "I",
      generated: "I_GENERATED",
    },
  )
  .addEdge("I", "T")
  .addEdge("T", "REVIEW_FINAL")
  .addEdge("REVIEW_FINAL", END)
  .addEdge("I_GENERATED", "T_GENERATED")
  .addEdge("T_GENERATED", END)
  .compile({ checkpointer });
