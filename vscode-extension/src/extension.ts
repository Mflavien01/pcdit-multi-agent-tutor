import * as path from "path";
import * as vscode from "vscode";
import { TutorViewProvider } from "./panel/TutorViewProvider";
import { readCommentBlock, readCurrentLine, readSelection } from "./editor/readEditor";
import { replaceCommentBlock } from "./editor/writeEditor";



//example D summary used to try the replace command
const exampleDesign=[
  "1. Set biggest to the first number",
  "2. For every other number in the list",
  "2.1 If number > biggest",
  "2.1.1 Set biggest to number",
  "3. Return biggest",
];


//called when the extension is activated (when the panel view is opened)
export function activate(context: vscode.ExtensionContext) {
  const provider=new TutorViewProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(TutorViewProvider.viewType, provider)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.openPanel", () => {
      //reveal the panel view in the activity bar
      vscode.commands.executeCommand("pcditTutor.panel.focus");
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.showCommentBlock", () => {
      showCommentBlock(provider);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.replaceWithExample", () => {
      replaceWithExample(provider);
    })
  );

  //button in the view title bar, the real new session needs the agent
  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.newSession", () => {
      vscode.window.showInformationMessage("New session comes later");
    })
  );
}

export function deactivate() {}




//send the selection, or else the comment block, or else the current line to the panel
async function showCommentBlock(provider: TutorViewProvider) {
  const editor=vscode.window.activeTextEditor;
  if (editor === undefined) {
    vscode.window.showInformationMessage("Open a file first.");
    return;
  }

  let text="";
  let range: vscode.Range;
  const selection=readSelection(editor);
  const block=readCommentBlock(editor);
  if (selection !== null) {
    text=selection.text;
    range=selection.range;
  }
  else if (block !== null) {
    text=block.text;
    range=block.range;
  }
  else {
    const line=readCurrentLine(editor);
    text=line.text;
    range=line.range;
  }

  await vscode.commands.executeCommand("pcditTutor.panel.focus");
  provider.addStudentMessage(text, sourceLabel(editor.document, range));
}


//rewrite the comment block under the cursor with the example D summary
async function replaceWithExample(provider: TutorViewProvider) {
  const editor=vscode.window.activeTextEditor;
  if (editor === undefined) {
    vscode.window.showInformationMessage("Open a file first.");
    return;
  }
  const block=readCommentBlock(editor);
  if (block === null) {
    vscode.window.showInformationMessage("Put the cursor on a comment block first.");
    return;
  }
  const done=await replaceCommentBlock(editor, block.range, exampleDesign);
  if (done) {
    await vscode.commands.executeCommand("pcditTutor.panel.focus");
    provider.setReplaced(path.basename(editor.document.fileName));
  }
}


//a label like "largest.py:2-6", lines start at 1 for the student
function sourceLabel(document: vscode.TextDocument, range: vscode.Range): string {
  const file=path.basename(document.fileName);
  const first=range.start.line + 1;
  const last=range.end.line + 1;
  if (first === last) {
    return file + ":" + first;
  }
  return file + ":" + first + "-" + last;
}
