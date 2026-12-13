//write comments back in the editor, and keep the last change so it can be undone and applied again

import * as vscode from "vscode";
import {
  cleanDesignSummary,
  CommentBlock,
  commentPrefixFor,
  formatDesignComments,
  indentOf,
  InsertPoint,
} from "./commentLines";

interface LastReplace {
  uri: vscode.Uri;
  start: vscode.Position;
  originalText: string;
  newText: string;
  applied: boolean;
}

let lastReplace: LastReplace | null=null;



//replace the block with the lines written as comments, a D summary gets 4 extra spaces per depth level
export async function replaceCommentBlock(
  editor: vscode.TextEditor,
  range: vscode.Range,
  lines: string[]
): Promise<boolean> {
  const document=editor.document;
  let prefix=commentPrefixFor(document.languageId);
  if (prefix === null) {
    prefix="#";
  }
  const indent=indentOf(document.lineAt(range.start.line).text);
  const commentLines=formatDesignComments(lines.join("\n"), prefix, indent);

  const originalText=document.getText(range);
  const newText=commentLines.join(endOfLine(document));

  const done=await replaceText(document.uri, range, newText);
  if (done === false) {
    return false;
  }
  lastReplace={
    uri: document.uri,
    start: range.start,
    originalText: originalText,
    newText: newText,
    applied: true,
  };
  return true;
}


//insert the confirmed design as comments before the given line, nothing in the file is replaced, so undo removes the inserted lines and apply again writes them back
export async function insertDesignComments(
  editor: vscode.TextEditor,
  point: InsertPoint,
  summary: string
): Promise<boolean> {
  const document=editor.document;
  let prefix=commentPrefixFor(document.languageId);
  if (prefix ===null) {
    prefix="#";
  }
  const commentLines=formatDesignComments(cleanDesignSummary(summary), prefix, point.indent);
  if (commentLines.length===0) {
    return false;
  }
  const eol=endOfLine(document);
  const block=commentLines.join(eol);

  let start=new vscode.Position(point.line, 0);
  let newText=block + eol;
  //after the last line of the file there is no line to insert before
  if (point.line >= document.lineCount) {
    const lastLine=document.lineAt(document.lineCount - 1);
    start=lastLine.range.end;
    newText=eol + block;
  }

  const done=await replaceText(document.uri, new vscode.Range(start, start), newText);
  if (done===false) {
    return false;
  }
  lastReplace={
    uri: document.uri,
    start: start,
    originalText: "",
    newText: newText,
    applied: true,
  };
  return true;
}


//write the confirmed design over the student's own D comments, undo gives the student's comments back
export async function replaceWithDesign(
  editor: vscode.TextEditor,
  block: CommentBlock,
  summary: string
): Promise<boolean> {
  const document=editor.document;
  let prefix=commentPrefixFor(document.languageId);
  if (prefix === null) {
    prefix="#";
  }
  const commentLines=formatDesignComments(cleanDesignSummary(summary), prefix, block.indent);
  if (commentLines.length === 0) {
    return false;
  }
  const start=new vscode.Position(block.startLine, 0);
  const range=new vscode.Range(start, document.lineAt(block.endLine).range.end);
  const originalText=document.getText(range);
  const newText=commentLines.join(endOfLine(document));

  const done=await replaceText(document.uri, range, newText);
  if (done === false) {
    return false;
  }
  lastReplace={
    uri: document.uri,
    start: start,
    originalText: originalText,
    newText: newText,
    applied: true,
  };
  return true;
}


//put the original text back
export async function undoReplace(): Promise<boolean> {
  if (lastReplace === null || lastReplace.applied === false) {
    vscode.window.showInformationMessage("There is no replaced comment block to undo.");
    return false;
  }
  return swapText(lastReplace, lastReplace.newText, lastReplace.originalText, false);
}


//write the new text again after an undo
export async function applyAgain(): Promise<boolean> {
  if (lastReplace === null || lastReplace.applied) {
    vscode.window.showInformationMessage("There is no comment block to apply again.");
    return false;
  }
  return swapText(lastReplace, lastReplace.originalText, lastReplace.newText, true);
}


export function hasLastReplace(): boolean {
  return lastReplace !== null;
}




//replace expectedText by nextText, but only if the file still holds expectedText at the same place
async function swapText(
  replace: LastReplace,
  expectedText: string,
  nextText: string,
  applied: boolean
): Promise<boolean> {
  const document=await vscode.workspace.openTextDocument(replace.uri);
  const range=rangeOfText(replace.start, expectedText);
  if (document.getText(range) !== expectedText) {
    vscode.window.showInformationMessage("The file changed, the comment block cannot be changed back.");
    return false;
  }
  const done=await replaceText(replace.uri, range, nextText);
  if (done === false) {
    return false;
  }
  replace.applied=applied;
  return true;
}


async function replaceText(uri: vscode.Uri, range: vscode.Range, text: string): Promise<boolean> {
  const edit=new vscode.WorkspaceEdit();
  edit.replace(uri, range, text);
  return vscode.workspace.applyEdit(edit);
}


//the range covered by a text written from start
function rangeOfText(start: vscode.Position, text: string): vscode.Range {
  const parts=text.split("\n");
  const lastPart=parts[parts.length - 1];
  if (parts.length === 1) {
    return new vscode.Range(start, start.translate(0, lastPart.length));
  }
  const end=new vscode.Position(start.line + parts.length - 1, lastPart.length);
  return new vscode.Range(start, end);
}


function endOfLine(document: vscode.TextDocument): string {
  if (document.eol === vscode.EndOfLine.CRLF) {
    return "\r\n";
  }
  return "\n";
}
