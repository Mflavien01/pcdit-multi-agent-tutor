//the panel state, so the extension keeps the state and sends all of it to the webview after each change

import { Awaiting, Stage } from "../agent/types";

export interface ChatMessage {
  role: "tutor" | "student" | "event";
  text: string;
  source?: string; //"largest.py:2-6" when sent from the editor
  isCode?: boolean;
}


export interface PanelState {
  problemTitle: string;
  signature: string; //"largest(numbers) · Python"
  stage: Stage; //current stage of the session
  viewStage: Stage; //stage whose summary is shown
  summaries: Partial<Record<Stage, string>>;
  awaiting: Awaiting;
  editing: boolean;
  typing: boolean;
  checkMode: "stage" | "end";
  modeLocked: boolean;
  messages: ChatMessage[];
  contextChip: string | null; //"largest.py:2-6"
  replace: { file: string; applied: boolean } | null;
}


//example summaries in the P, C and D formats read by the summary parsers
const problemSummary =
  "I: The function takes in a list of integers that is never empty.\n" +
  "O: It gives back the biggest number of the list, the value not its position.\n" +
  "P: It finds the biggest number without using max() or sorted().";

const caseSummary =
  "Example: [3, 7, 2] -> 7\n" +
  "I look at 3, it is the biggest so far\n" +
  "7 is bigger than 3, so 7 is the biggest so far\n" +
  "2 is smaller than 7, so I keep 7\n" +
  "No more numbers, the answer is 7";

const designSummary =
  "1. Set biggest to the first number\n" +
  "2. For every other number in the list\n" +
  "2.1 If number > biggest\n" +
  "2.1.1 Set biggest to number\n" +
  "3. Return biggest";



//a fixed example state used while no agent is plugged in the session is at stage D and waits for the student to confirm the pseudocode
export function buildExampleState(): PanelState {
  const messages: ChatMessage[]=[
    {
      role: "tutor",
      text:
        "Now write your algorithm as comments in largest.py, one step per line. " +
        "Send them with Ctrl+Alt+Enter when you are ready.",
    },
    {
      role: "student",
      source: "largest.py:2-6",
      isCode: true,
      text:
        "# keep the first number as the biggest\n" +
        "# for every other number in the list\n" +
        "#     if it is bigger, keep it instead\n" +
        "# give back the biggest",
    },
    {
      role: "tutor",
      text:
        "Here is your pseudocode rewritten with keywords (Set, For, If, Return) " +
        "and indented sub-steps. Is this correct?",
    },
  ];

  
  return {
    problemTitle: "Largest number in a list",
    signature: "largest(numbers) · Python",
    stage: "D",
    viewStage: "D",
    summaries: {
      P: problemSummary,
      C: caseSummary,
      D: designSummary,
    },
    awaiting: "confirm",
    editing: false,
    typing: false,
    checkMode: "stage",
    modeLocked: true,
    messages: messages,
    contextChip: "largest.py:2-6",
    replace: null,
  };
}
