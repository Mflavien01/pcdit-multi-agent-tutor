//typed messages between the extension host and the webview

import { PanelState } from "./state";

//messages the webview sends to the host
export type FromWebview =
  | { type: "ready" }
  | { type: "sendText"; text: string }
  | { type: "sendComments" }
  | { type: "confirm" }
  | { type: "edit" }
  | { type: "undoReplace" }
  | { type: "copyToEditor" }
  | { type: "showStage"; stage: "P" | "C" | "D" | "I" | "T" }
  | { type: "setCheckMode"; mode: "stage" | "end" }
  | { type: "newSession" };

//the host sends the whole panel state in one message
export type ToWebview={ type: "state"; state: PanelState };
