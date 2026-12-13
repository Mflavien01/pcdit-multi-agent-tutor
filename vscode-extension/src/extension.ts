import * as path from "path";
import * as vscode from "vscode";
import { TutorViewProvider } from "./panel/TutorViewProvider";
import { sourceLabel } from "./editor/chooseText";
import { getDocumentLines, readTextToSend } from "./editor/readEditor";
import { commentPrefixFor, designInsertPoint, findStudentDesign } from "./editor/commentLines";
import { insertDesignComments, replaceWithDesign } from "./editor/writeEditor";


//the last text editor, because the panel takes the focus when its button is clicked
let lastEditor: vscode.TextEditor | undefined;


//called when the extension is activated (when the panel view is opened)
export function activate(context: vscode.ExtensionContext) {
  const provider=new TutorViewProvider(context.extensionUri);
  if (isStudentEditor(vscode.window.activeTextEditor)) {
    lastEditor=vscode.window.activeTextEditor;
  }

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      //the output panel and the debug console are text editors too, they must not be sent
      if (isStudentEditor(editor)) {
        lastEditor=editor;
      }
    })
  );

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
    vscode.commands.registerCommand("pcditTutor.sendComment", () => {
      sendComment(provider);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.copyToEditor", () => {
      copyToEditor(provider);
    })
  );

  //also the + button in the view title bar
  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.newSession", async () => {
      await provider.reveal();
      provider.newSession();
    })
  );
}

export function deactivate() {}




//send the selection, or else the whole file at I and T, or else the comment block, or else the current line
async function sendComment(provider: TutorViewProvider) {
  const editor=findEditor();
  if (editor === undefined) {
    vscode.window.showInformationMessage("Open a file first.");
    return;
  }

  const chosen=readTextToSend(editor, provider.getStage());
  if (chosen.text.trim().length===0) {
    vscode.window.showInformationMessage("nothing to send: write your answer in the editor first");
    return;
  }

  const file=path.basename(editor.document.fileName);
  let label=file;
  if (chosen.kind !=="file") {
    label=sourceLabel(file, chosen.range.start.line, chosen.range.end.line);
  }

  await provider.reveal();
  provider.sendFromEditor(chosen.text, label);
}


//write the confirmed design as comments in the file, over the student's D comments, else under the def or at the cursor
async function copyToEditor(provider:TutorViewProvider) {
  const design=provider.getConfirmedDesign();
  if (design===null) {
    vscode.window.showInformationMessage("Confirm the design first");
    return;
  }
  const editor=findEditor();
  if (editor===undefined) {
    vscode.window.showInformationMessage("Open a file first");
    return;
  }

  const lines=getDocumentLines(editor.document);
  const point=designInsertPoint(lines,editor.selection.active.line);
  //the student's D comments are already there: the design replaces them instead of being added above
  const prefix=commentPrefixFor(editor.document.languageId) ?? "#";
  const own=findStudentDesign(lines,point,prefix);
  let done: boolean;
  if (own !== null) {
    done=await replaceWithDesign(editor,own,design);
  }
  else {
    done=await insertDesignComments(editor,point,design);
  }
  if (done ===false) {
    vscode.window.showInformationMessage("The design could not be copied to the file");
    return;
  }
  provider.setReplaced(path.basename(editor.document.fileName));
}


//a saved or untitled file, not the output panel, the debug console or a git diff
function isStudentEditor(editor: vscode.TextEditor | undefined): editor is vscode.TextEditor {
  if (editor===undefined) {
    return false;
  }
  const scheme=editor.document.uri.scheme;
  return scheme==="file" || scheme=== "untitled";
}


//the active text editor or the last one if its file is still open or a visible one; when the panel button is clicked the panel has the focus and there is no active text editor
function findEditor(): vscode.TextEditor | undefined {
  const active=vscode.window.activeTextEditor;
  if (isStudentEditor(active)) {
    return active;
  }
  if (lastEditor !== undefined && lastEditor.document.isClosed === false) {
    //the same file may now be shown by another editor object, which has the current cursor
    for (const visible of vscode.window.visibleTextEditors) {
      if (visible.document===lastEditor.document) {
        return visible;
      }
    }
    return lastEditor;
  }
  for (const visible of vscode.window.visibleTextEditors) {
    if (isStudentEditor(visible)) {
      return visible;
    }
  }
  return undefined;
}
