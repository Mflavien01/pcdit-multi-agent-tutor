//the panel state, so the extension keeps the state and sends all of it to the webview after each change

import { Awaiting, CheckMode, Stage } from "../agent/types";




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
  done: boolean; //the session is over, nothing can be sent
  editing: boolean;
  typing: boolean;
  checkMode: CheckMode;
  modeLocked: boolean;
  messages: ChatMessage[];
  contextChip: string | null; //"largest.py:2-6"
  replace: { file: string; applied: boolean } | null;
  confirmedDesign: string | null; //the D summary as it was when the student confirmed it
}



//the state before the first reply of the tutor, the problem is fixed for now
export function buildStartState(checkMode: CheckMode): PanelState {
  return {
    problemTitle: "Largest number in a list",
    signature: "largest(numbers) · Python",
    stage: "P",
    viewStage: "P",
    summaries: {},
    awaiting: "none",
    done: false,
    editing: false,
    typing: false,
    checkMode: checkMode,
    modeLocked: false,
    messages: [],
    contextChip: null,
    replace: null,
    confirmedDesign: null,
  };
}
