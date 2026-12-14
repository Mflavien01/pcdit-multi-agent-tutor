//webview script for the PCDIT Tutor side panel
//it only renders the state sent by the host and sends user actions back the host owns the state

import type { ChatMessage, PanelState } from "../src/panel/state";
import type { FromWebview, ToWebview } from "../src/panel/messages";
import {
  DesignStep,
  parseDesignSummary,
  parseProblemSummary,
  ProblemSummary,
} from "../src/panel/summaryParsers";



//the api VS Code injects into the webview
declare function acquireVsCodeApi(): {
  postMessage(message: FromWebview): void;
};

const vscode=acquireVsCodeApi();



//the stages shown in the stepper, in order
const stageOrder=["P", "C", "D", "I", "T"];
const stageNames: Record<string, string>={
  P: "Problem",
  C: "Cases",
  D: "Design",
  I: "Implement",
  T: "Test",
};




//small UI state kept only in the webview
let currentState: PanelState | undefined;
let menuOpen=false;
let cardOpen=false;

//scroll memory of the conversation, because each render rebuilds it
let stickToBottom=true;
let savedScrollTop=0;
let lastItemCount=0;
let hasNewMessage=false;

//set when the student just sent something, so the chat goes down to it
let scrollToEnd=false;

//text typed in the reply box, kept because each render rebuilds the box
let replyDraft="";

//how close to the bottom still counts as "at the bottom", in px
const bottomMargin=40;


//small helpers to create the html elements
function el(tag: string, className?: string, text?: string): HTMLElement {
  const node=document.createElement(tag);
  if (className !== undefined) {
    node.className=className;
  }
  if (text !== undefined) {
    node.textContent=text;
  }
  return node;
}

function icon(name: string): HTMLElement {
  return el("span", "codicon codicon-" + name);
}

function append(parent: HTMLElement, children: HTMLElement[]) {
  for (const child of children) {
    parent.appendChild(child);
  }
}

function send(message: FromWebview) {
  vscode.postMessage(message);
}



//problem line on one row: bold title, then the function name, cut with an ellipsis if too long
function renderProblem(state: PanelState): HTMLElement {
  const line=el("div", "problem-line");
  const title=el("span", "problem-title", state.problemTitle);
  const sig=el("span", "problem-sig", " · " + functionName(state.signature));
  append(line, [title, sig]);
  return line;
}

//keep only the function part of "largest(numbers) · Python"
function functionName(signature: string): string {
  const cut=signature.indexOf(" · ");
  if (cut === -1) {
    return signature;
  }
  return signature.substring(0, cut);
}



//stepper P - C - D <> I - T
function renderStepper(state: PanelState): HTMLElement {
  const nav=el("nav", "stepper");
  nav.setAttribute("aria-label", "PCDIT stages");
  const row=el("div", "stepper-row");

  const position=stepperPosition(state);
  const currentIdx=position.index;
  const reviewOn=currentIdx > 2;

  for (let i=0; i < stageOrder.length; i++) {
    const key=stageOrder[i];
    let stateClass="upcoming";
    if (i < currentIdx) {
      stateClass="done";
    } else if (i === currentIdx && position.hasCurrent) {
      stateClass="current";
    }

    const step=el("button", "step " + stateClass);
    if (key === state.viewStage) {
      step.classList.add("viewing");
    }
    const locked=stateClass=== "upcoming";
    if (locked) {
      (step as HTMLButtonElement).disabled=true;
    }
    step.setAttribute("aria-label", stageNames[key] + " stage, " + stateClass);
    if (stateClass=== "current") {
      step.setAttribute("aria-current", "step");
    }
    const dot=el("span", "dot", key);
    const label=el("span", "lbl", stageNames[key]);
    append(step, [dot, label]);

    if (locked === false) {
      step.addEventListener("click", () => {
        //the student wants to read this summary, so open the card
        cardOpen=true;
        render();
        send({ type: "showStage", stage: key as "P" | "C" | "D" | "I" | "T" });
      });
    }
    row.appendChild(step);


    //the line between two steps, with the review diamond after D
    if (i < stageOrder.length - 1) {
      let linkClass="link";
      if (i < currentIdx) {
        linkClass="link on";
      }
      const link=el("div", linkClass);
      if (i === 2) {
        let reviewClass="review";
        if (reviewOn) {
          reviewClass="review on";
        }
        const review=el("span", reviewClass);
        review.setAttribute("title", "Checker review");
        link.appendChild(review);
      }
      row.appendChild(link);
    }
  }

  nav.appendChild(row);
  return nav;
}



//index of the current step in the stepper, a review or the end of the session has no current step
function stepperPosition(state: PanelState): {index: number; hasCurrent: boolean } {
  if (state.stage==="DONE") {
    return { index: stageOrder.length, hasCurrent:false };
  }
  if (state.stage==="REVIEW") {
    //the first review comes after D, the last one after T once I has started
    if (state.summaries.I===undefined) {
      return { index: 3,hasCurrent:false };
    }
    return { index: stageOrder.length,hasCurrent:false };
  }
  return { index: stageOrder.indexOf(state.stage),hasCurrent:true };
}



//summary card: header plus the body of the stage being viewed
function renderCard(state: PanelState): HTMLElement {
  const titles: Record<string, string>={
    P: "Problem - summary",
    C: "Problem - summary",
    D: "Design - pseudocode",
    I: "Design - pseudocode",
    T: "Design - pseudocode",
  };
  const subs: Record<string, string>={
    P: "Tutor's summary of your answers",
    C: "Your definition, to use for your cases",
    D: "Tutor's summary of your comments",
    I: "Your confirmed design, to follow while coding",
    T: "Your confirmed design, to follow while coding",
  };

  const card=el("section", "card");
  card.setAttribute("aria-label", "Current summary");
  card.appendChild(renderCardHead(state, titles, subs));

  //collapsed, the card shows only its header line
  if (cardOpen === false) {
    card.classList.add("collapsed");
    return card;
  }

  //the body scrolls inside the card when the summary is long
  const body=el("div", "card-body");
  body.id="card-body";
  body.appendChild(renderCardBody(state));
  card.appendChild(body);

  if (state.replace !== null) {
    card.appendChild(renderReplaceFooter(state.replace.file, state.replace.applied));
  }
  else if (canCopyDesign(state)) {
    card.appendChild(renderCopyFooter());
  }
  return card;
}



//the copy button is shown under the design once it is confirmed, until it was copied
function canCopyDesign(state: PanelState): boolean {
  if (state.confirmedDesign===null) {
    return false;
  }
  const view=state.viewStage;
  return view==="D"|| view==="I" ||view==="T";
}


function renderCopyFooter(): HTMLElement {
  const foot=el("div", "card-foot");
  const message=el("span", "card-foot-text", "Write this design as comments in your file");
  const button=el("button", "link-button", "Copy to editor");
  button.addEventListener("click", () => {
    send({ type: "copyToEditor" });
  });
  append(foot, [message, button]);
  return foot;
}




//after the design was copied in the editor, the student can undo or apply again
function renderReplaceFooter(file: string, applied: boolean): HTMLElement {
  const foot=el("div", "card-foot");
  let text="The design was removed from " + file;
  let label="Apply again";
  if (applied) {
    foot.appendChild(icon("check"));
    text="The design was copied to " + file;
    label="Undo";
  }
  const message=el("span", "card-foot-text", text);
  const button=el("button", "link-button", label);
  button.addEventListener("click", () => {
    send({ type: "undoReplace" });
  });
  append(foot, [message, button]);
  return foot;
}





function renderCardHead(
  state: PanelState,
  titles: Record<string, string>,
  subs: Record<string, string>
): HTMLElement {
  //the whole header is a button that opens and closes the card
  const head=el("button", "card-head");
  head.setAttribute("aria-controls", "card-body");
  let chevronName="chevron-right";
  if (cardOpen) {
    head.setAttribute("aria-expanded", "true");
    head.setAttribute("title", "Hide the summary");
    chevronName="chevron-down";
  }
  else {
    head.setAttribute("aria-expanded", "false");
    head.setAttribute("title", "Show the summary");
  }

  const chevron=icon(chevronName);
  chevron.classList.add("card-chevron");

  const textCol=el("span", "card-head-text");
  const title=el("span", "card-title");
  title.appendChild(icon("note"));
  title.appendChild(document.createTextNode(titles[state.viewStage]));
  textCol.appendChild(title);

  //the subtitle only shows when the card is open
  if (cardOpen) {
    textCol.appendChild(el("span", "card-sub", subs[state.viewStage]));
  }

  const badge=renderBadge(state);

  append(head, [chevron, textCol, badge]);
  head.addEventListener("click", () => {
    toggleCard();
  });
  return head;
}

function toggleCard() {
  if (cardOpen) {
    cardOpen=false;
  }
  else {
    cardOpen=true;
  }
  render();
}

function renderBadge(state: PanelState): HTMLElement {
  let text="Confirmed";
  let cls="ok";
  if (state.viewStage === state.stage && state.awaiting === "confirm") {
    if (state.editing) {
      text="Editing";
      cls="edit";
    } else {
      text="Awaiting your confirmation";
      cls="await";
    }
  }
  else if (isBuilding(state)) {
    text="In progress";
    cls="await";
  }
  return el("span", "badge " + cls, text);
}




//the P summary or the D pseudocode is still being written with the student
function isBuilding(state: PanelState): boolean {
  //nothing to show yet, the session is starting
  if (state.summaries[state.viewStage] === undefined) {
    return true;
  }
  if (state.viewStage !== state.stage || state.awaiting !== "answer") {
    return false;
  }
  return state.stage === "P" || state.stage === "D";
}


function renderCardBody(state: PanelState): HTMLElement {
  const summary=state.summaries[state.viewStage];
  if (summary === undefined) {
    return el("div", "plain-summary", "");
  }

  //C shows the P summary, I and T show the confirmed pseudocode
  const view=state.viewStage;
  if (view === "P" || view === "C") {
    const parsed=parseProblemSummary(summary);
    if (parsed !== null) {
      return renderProblemBody(parsed);
    }
  } else if (view === "D" || view === "I" || view === "T") {
    const parsed=parseDesignSummary(summary);
    if (parsed !== null) {
      return renderDesignBody(parsed);
    }
  }

  //the summary did not match its format, show it as plain text
  return el("pre", "plain-summary", summary);
}




function renderProblemBody(parsed: ProblemSummary): HTMLElement {
  const rows=[
    { key: "I", label: "Input", value: parsed.input },
    { key: "O", label: "Output", value: parsed.output },
    { key: "P", label: "Process", value: parsed.process },
    { key: "+", label: "Constraints", value: parsed.constraints },
  ];
  const list=el("dl", "iop");
  for (const row of rows) {
    const key=el("dt", "iop-key", row.key);
    key.setAttribute("title", row.label);
    const cell=el("dd", "iop-cell");
    const label=el("span", "iop-label", row.label);
    const value=el("span", undefined, row.value);
    append(cell, [label, value]);
    append(list, [key, cell]);
  }
  return list;
}


function renderDesignBody(steps: DesignStep[]): HTMLElement {
  const body=el("div", "pseudo");
  for (const step of steps) {
    const row=el("div", "pseudo-row");
    for (let g=0; g < step.depth; g++) {
      row.appendChild(el("span", "guide"));
    }
    row.appendChild(el("span", "pseudo-num", step.number));
    const textWrap=el("span");
    textWrap.appendChild(el("strong", "pseudo-kw", step.keyword));
    if (step.rest.length > 0) {
      textWrap.appendChild(document.createTextNode(" " + step.rest));
    }
    row.appendChild(textWrap);
    body.appendChild(row);

    for (const note of step.notes) {
      const noteRow=el("div", "pseudo-row pseudo-note");
      for (let g=0; g <= step.depth; g++) {
        noteRow.appendChild(el("span", "guide"));
      }
      noteRow.appendChild(el("span", undefined, "note: " + note));
      body.appendChild(noteRow);
    }
  }
  return body;
}





//conversation area: the scrolling messages and the "new message" button over them
function renderConversationArea(state: PanelState): HTMLElement {
  const area=el("div", "convo-area");
  const convo=renderConversation(state);
  convo.addEventListener("scroll", () => {
    onConversationScroll(convo);
  });

  const newButton=el("button", "btn btn-secondary new-msg-btn");
  newButton.appendChild(icon("arrow-down"));
  newButton.appendChild(document.createTextNode("New message"));
  newButton.hidden=true;
  newButton.addEventListener("click", () => {
    convo.scrollTop=convo.scrollHeight;
    hasNewMessage=false;
    updateNewMessageButton();
  });

  append(area, [convo, newButton]);
  return area;
}



//conversation: a collapsed line for earlier stages, then the messages
function renderConversation(state: PanelState): HTMLElement {
  const convo=el("div", "convo");
  convo.setAttribute("role", "log");
  convo.setAttribute("aria-label", "Conversation with the tutor");

  for (const message of state.messages) {
    convo.appendChild(renderMessage(message));
  }

  if (state.typing) {
    convo.appendChild(renderTyping());
  }

  return convo;
}



function renderMessage(message: ChatMessage): HTMLElement {
  if (message.role === "tutor") {
    return renderTutorMessage(message);
  }
  if (message.role === "event") {
    return renderEventMessage(message);
  }
  return renderStudentMessage(message);
}

function renderTutorMessage(message: ChatMessage): HTMLElement {
  const box=el("div", "msg-tutor");
  const head=el("div", "msg-head");
  const avatar=el("span", "av-tutor");
  avatar.appendChild(icon("sparkle"));
  head.appendChild(avatar);
  head.appendChild(document.createTextNode("Tutor"));
  const body=el("p", "msg-body", message.text);
  append(box, [head, body]);
  return box;
}

function renderStudentMessage(message: ChatMessage): HTMLElement {
  const box=el("div", "student-box");
  const head=el("div", "student-head");
  const name=el("span", "student-name");
  const avatar=el("span", "av-you");
  avatar.appendChild(icon("account"));
  name.appendChild(avatar);
  name.appendChild(document.createTextNode("You"));
  head.appendChild(name);
  if (message.source !== undefined) {
    head.appendChild(el("span", "student-source", "sent from " + message.source));
  }
  box.appendChild(head);

  if (message.isCode === true) {
    box.appendChild(el("pre", "code", message.text));
  } else {
    box.appendChild(el("div", undefined, message.text));
  }
  return box;
}

function renderEventMessage(message: ChatMessage): HTMLElement {
  const row=el("div", "event-row");
  row.appendChild(icon("check"));
  row.appendChild(document.createTextNode(message.text));
  return row;
}

function renderTyping(): HTMLElement {
  const row=el("div", "typing-row");
  const avatar=el("span", "av-tutor");
  avatar.appendChild(icon("sparkle"));
  const dots=el("span", "typing");
  dots.setAttribute("aria-label", "Tutor is typing");
  dots.appendChild(el("span"));
  dots.appendChild(el("span"));
  dots.appendChild(el("span"));
  append(row, [avatar, dots]);
  return row;
}



//action bar, only when the tutor waits for a confirmation
function renderActionBar(state: PanelState): HTMLElement | null {
  if (state.awaiting !== "confirm") {
    return null;
  }

  let title="Is this summary correct?";
  let confirmHint="The summary is kept and you move to the next stage";
  if (state.stage === "D") {
    title="Is this pseudocode correct?";
    confirmHint="Your comments get this version, then you move to Implementation";
  }

  //one row: the question on the left, the buttons on the right
  const bar=el("div", "action-bar");
  const question=el("span", "action-title", title);
  question.setAttribute("title", title);

  const edit=el("button", "btn btn-secondary", "Edit");
  (edit as HTMLButtonElement).disabled=state.typing;
  edit.addEventListener("click", () => {
    send({ type: "edit" });
  });

  const confirm=el("button", "btn btn-primary");
  confirm.appendChild(icon("check"));
  confirm.appendChild(document.createTextNode("Confirm"));
  confirm.setAttribute("title", confirmHint);
  (confirm as HTMLButtonElement).disabled=state.typing;
  confirm.addEventListener("click", () => {
    send({ type: "confirm" });
  });

  append(bar, [question, edit, confirm]);
  return bar;
}



//composer on two rows: file chip, checks menu and send button, then the reply box
function renderComposer(state: PanelState): HTMLElement {
  const footer=el("footer", "composer");
  append(footer, [renderComposerSendRow(state), renderComposerInput(state)]);
  return footer;
}

function renderComposerSendRow(state: PanelState): HTMLElement {
  const row=el("div", "composer-row");

  const chip=el("span", "file-chip");
  chip.appendChild(icon("file"));
  let chipText="";
  if (state.contextChip !== null) {
    chipText=state.contextChip;
  }
  const chipName=el("span", "chip-name", chipText);
  chip.appendChild(chipName);

  //while coding and testing the shortcut sends the whole file, without the comment lines
  let sendLabel="Send comments ";
  let sendTitle="Send the selection, or else the comments under the cursor";
  if (state.stage === "I" || state.stage === "T") {
    sendLabel="Send code ";
    sendTitle="Send the selection, or else the whole file without its comment lines";
  }
  //after the last stage there is nothing left to send
  if (state.done) {
    sendLabel="Session finished ";
    sendTitle="Start a new session to try again";
  }
  const sendButton=el("button", "btn btn-primary send-btn");
  sendButton.setAttribute("title", sendTitle);
  (sendButton as HTMLButtonElement).disabled=cannotSend(state);
  sendButton.appendChild(icon("send"));
  sendButton.appendChild(document.createTextNode(sendLabel));
  sendButton.appendChild(el("span", "kbd", "⌃⌥↵"));
  sendButton.addEventListener("click", () => {
    send({ type: "sendComments" });
  });

  //checks menu and send button stay together on the right
  const right=el("div", "composer-right");
  append(right, [renderCheckButton(state), sendButton]);

  append(row, [chip, right]);
  return row;
}




//nothing can be sent while the tutor answers or once the session is over
function cannotSend(state: PanelState): boolean {
  return state.typing || state.done;
}


function renderComposerInput(state: PanelState): HTMLElement {
  const row=el("div", "composer-input");

  const label=el("label", "sr", "Short reply to the tutor");
  label.setAttribute("for", "composer-reply");

  const textarea=document.createElement("textarea");
  textarea.id="composer-reply";
  textarea.rows=1;
  textarea.placeholder="Write in the editor, the chat is for short replies";
  if (state.editing) {
    textarea.placeholder="Say what is wrong";
  }
  //the box stays open while the tutor answers, so the student can already write
  textarea.disabled=state.done;
  textarea.value=replyDraft;
  textarea.addEventListener("input", () => {
    replyDraft=textarea.value;
  });
  //enter sends the reply, shift+enter goes to a new line
  textarea.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.shiftKey === false) {
      event.preventDefault();
      if (cannotSend(state) === false) {
        sendReply(textarea);
      }
    }
  });

  const sendButton=el("button", "icon-btn");
  sendButton.setAttribute("aria-label", "Send reply");
  sendButton.setAttribute("title", "Send reply");
  (sendButton as HTMLButtonElement).disabled=cannotSend(state);
  sendButton.appendChild(icon("send"));
  sendButton.addEventListener("click", () => {
    sendReply(textarea);
  });

  append(row, [label, textarea, sendButton]);
  return row;
}

//send the reply box text to the host, then clear the box
function sendReply(textarea: HTMLTextAreaElement) {
  const text=textarea.value.trim();
  if (text.length === 0) {
    return;
  }
  send({ type: "sendText", text: text });
  textarea.value="";
  replyDraft="";
}

function renderCheckButton(state: PanelState): HTMLElement {
  const wrap=el("div", "menu-wrap");
  let modeLabel="At the end";
  if (state.checkMode === "stage") {
    modeLabel="Each stage";
  }
  const button=el("button", "seg menu-btn");
  button.setAttribute("aria-haspopup", "menu");
  if (menuOpen) {
    button.setAttribute("aria-expanded", "true");
  } else {
    button.setAttribute("aria-expanded", "false");
  }
  //short label to fit on one row, the mode is in the tooltip and the menu
  button.setAttribute("title", "When the tutor checks your work: " + modeLabel);
  button.setAttribute("aria-label", "Checks: " + modeLabel);
  if (state.modeLocked) {
    button.appendChild(icon("lock"));
  } else {
    button.appendChild(icon("shield"));
  }
  button.appendChild(document.createTextNode(" Checks "));
  button.appendChild(icon("chevron-down"));
  button.addEventListener("click", () => {
    toggleMenu();
  });
  wrap.appendChild(button);

  if (menuOpen) {
    wrap.appendChild(renderCheckMenu(state));
  }

  return wrap;
}

function toggleMenu() {
  if (menuOpen) {
    menuOpen=false;
  }
  else {
    menuOpen=true;
  }
  render();
}

function renderCheckMenu(state: PanelState): HTMLElement {
  const menu=el("div", "check-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "When the tutor checks your work");
  menu.appendChild(el("div", "check-menu-title", "Checks"));

  menu.appendChild(
    renderCheckItem(
      state,
      "stage",
      "Each stage",
      "The tutor stops you at a stage until it is right"
    )
  );
  menu.appendChild(
    renderCheckItem(state, "end", "At the end", "You keep going, mistakes show up at I or T")
  );

  if (state.modeLocked) {
    const foot=el("div", "check-menu-foot");
    foot.appendChild(el("span", undefined, "Set when the session started"));
    const newSession=el("button", "btn btn-secondary", "New session");
    newSession.addEventListener("click", () => {
      send({ type: "newSession" });
    });
    foot.appendChild(newSession);
    menu.appendChild(foot);
  }

  return menu;
}


function renderCheckItem(
  state: PanelState,
  mode: "stage" | "end",
  title: string,
  subtitle: string
): HTMLElement {
  const item=el("button", "mi");
  item.setAttribute("role", "menuitemradio");
  const selected=state.checkMode === mode;
  if (selected) {
    item.setAttribute("aria-checked", "true");
  } else {
    item.setAttribute("aria-checked", "false");
  }
  if (state.modeLocked) {
    (item as HTMLButtonElement).disabled=true;
  }

  let checkMark="";
  if (selected) {
    checkMark="✓";
  }
  item.appendChild(el("span", "mi-check", checkMark));
  const text=el("div", "mi-text");
  text.appendChild(el("span", "mi-title", title));
  text.appendChild(el("span", "mi-sub", subtitle));
  item.appendChild(text);

  if (state.modeLocked === false) {
    item.addEventListener("click", () => {
      send({ type: "setCheckMode", mode: mode });
    });
  }
  return item;
}


//rebuild the whole panel from the current state
function render() {
  saveScroll();
  const replyFocused=isReplyFocused();

  const body=document.body;
  body.textContent="";

  if (currentState === undefined) {
    return;
  }
  const state=currentState;

  const panel=el("section", "panel");
  panel.setAttribute("aria-label", "PCDIT Tutor side panel");
  panel.appendChild(renderProblem(state));
  panel.appendChild(renderStepper(state));
  panel.appendChild(renderCard(state));
  panel.appendChild(renderConversationArea(state));

  const bar=renderActionBar(state);
  if (bar !== null) {
    panel.appendChild(bar);
  }

  panel.appendChild(renderComposer(state));
  body.appendChild(panel);

  restoreScroll(state);
  if (replyFocused) {
    focusReply();
  }
}


//the reply box is rebuilt on each render, so give the focus back to it if it had it
function isReplyFocused(): boolean {
  const active=document.activeElement;
  if (active === null) {
    return false;
  }
  return active.id === "composer-reply";
}

function focusReply() {
  const textarea=document.getElementById("composer-reply") as HTMLTextAreaElement | null;
  if (textarea === null) {
    return;
  }
  textarea.focus();
  textarea.selectionStart=textarea.value.length;
  textarea.selectionEnd=textarea.value.length;
}



//scroll helpers

function getConversation(): HTMLElement | null {
  return document.querySelector(".convo");
}

function isNearBottom(convo: HTMLElement): boolean {
  const distance=convo.scrollHeight - convo.scrollTop - convo.clientHeight;
  return distance <= bottomMargin;
}

//number of things shown in the chat, to know if something new came in
function countItems(state: PanelState): number {
  let count=state.messages.length;
  if (state.typing) {
    count=count + 1;
  }
  return count;
}

//remember where the student was before the chat is rebuilt
function saveScroll() {
  const convo=getConversation();
  if (convo === null) {
    return;
  }
  savedScrollTop=convo.scrollTop;
  stickToBottom=isNearBottom(convo);
}

//follow the new messages if the student was at the bottom, otherwise keep the place
function restoreScroll(state: PanelState) {
  const convo=getConversation();
  if (convo === null) {
    return;
  }

  const count=countItems(state);
  if (stickToBottom || scrollToEnd) {
    convo.scrollTop=convo.scrollHeight;
    hasNewMessage=false;
  }
  else {
    convo.scrollTop=savedScrollTop;
    if (count > lastItemCount) {
      hasNewMessage=true;
    }
  }
  lastItemCount=count;
  scrollToEnd=false;

  updateNewMessageButton();
}

function onConversationScroll(convo: HTMLElement) {
  if (hasNewMessage && isNearBottom(convo)) {
    hasNewMessage=false;
    updateNewMessageButton();
  }
}

function updateNewMessageButton() {
  const button=document.querySelector(".new-msg-btn") as HTMLElement | null;
  if (button === null) {
    return;
  }
  if (hasNewMessage) {
    button.hidden=false;
  }
  else {
    button.hidden=true;
  }
}



//open the card when the tutor starts waiting for a confirmation or the viewed stage changes
function openCardIfNeeded(previous: PanelState | undefined, next: PanelState) {
  const isAwaiting=next.awaiting === "confirm";

  //first state from the host: open the card if it already waits for a confirmation
  if (previous === undefined) {
    if (isAwaiting) {
      cardOpen=true;
    }
    return;
  }

  //later states: open when the waiting starts, so the student can still close it while it waits
  const wasAwaiting=previous.awaiting === "confirm";
  if (isAwaiting && wasAwaiting === false) {
    cardOpen=true;
  }

  if (previous.viewStage === next.viewStage) {
    return;
  }
  cardOpen=true;
}

//true when the new state ends with a new message from the student
function studentJustSent(previous: PanelState | undefined, next: PanelState): boolean {
  if (previous === undefined) {
    return false;
  }
  if (next.messages.length <= previous.messages.length) {
    return false;
  }
  const last=next.messages[next.messages.length - 1];
  return last.role === "student";
}

//a click outside an open menu closes it
document.addEventListener("click", (event) => {
  if (menuOpen === false) {
    return;
  }
  const target=event.target as HTMLElement;
  if (target.closest(".menu-wrap") === null) {
    menuOpen=false;
    render();
  }
});

//receive the state from the host
window.addEventListener("message", (event) => {
  const message=event.data as ToWebview;
  if (message.type === "state") {
    const previous=currentState;
    currentState=message.state;
    openCardIfNeeded(previous, message.state);
    if (studentJustSent(previous, message.state)) {
      scrollToEnd=true;
    }
    //a new session waits for the student to pick a check mode
    if (previous !== undefined && previous.modeLocked && message.state.modeLocked === false) {
      menuOpen=true;
    }
    render();
    //after Edit the student says in the reply box what is wrong
    if (message.state.editing && (previous === undefined || previous.editing === false)) {
      focusReply();
    }
  }
});



//tell the host the webview is ready to receive the state
send({ type: "ready" });
