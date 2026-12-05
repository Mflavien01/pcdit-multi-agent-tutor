//read what the student wrote in the active editor

import * as vscode from "vscode";
import type { Stage } from "../agent/types";
import { chooseTextToSend, LineSelection, TextChoice } from "./chooseText";
import { commentPrefixFor, findCommentBlock } from "./commentLines";

export interface EditorText {
  text: string;
  range: vscode.Range;
  kind:TextChoice["kind"];
}

export interface EditorCommentBlock {
  text: string;
  range: vscode.Range;
  indent: string;
}



export function getDocumentLines(document: vscode.TextDocument): string[] {
  const lines: string[]=[];
  for (let i=0; i < document.lineCount; i++) {
    lines.push(document.lineAt(i).text);
  }
  return lines;
}


//the text to send to the tutor: selection, whole file at I and T, comment block or current line
export function readTextToSend(editor: vscode.TextEditor, stage: Stage): EditorText {
  const document=editor.document;
  const selection=readLineSelection(editor);
  const choice=chooseTextToSend(
    getDocumentLines(document),
    editor.selection.active.line,
    selection,
    document.languageId,
    stage
  );

  if (choice.kind === "selection") {
    let end=editor.selection.end;
    if (choice.endLine !== end.line) {
      end=document.lineAt(choice.endLine).range.end;
    }
    return { text: choice.text, range: new vscode.Range(editor.selection.start, end), kind: choice.kind };
  }
  return {
    text: choice.text,
    range: wholeLinesRange(document, choice.startLine, choice.endLine),
    kind: choice.kind,
  };
}


//the selection with its first and last line, null when nothing is selected
function readLineSelection(editor: vscode.TextEditor): LineSelection | null {
  const selection=editor.selection;
  if (selection.isEmpty) {
    return null;
  }
  let endLine=selection.end.line;
  let text=editor.document.getText(selection);
  //a selection of whole lines ends at the start of the next line, that line is not sent
  if (selection.end.character === 0 && endLine > selection.start.line) {
    endLine=endLine - 1;
    text=text.replace(/\r?\n$/, "");
  }
  return {
    text: text,
    startLine: selection.start.line,
    endLine: endLine,
  };
}


//the comment block under the cursor, null if the cursor is not on a comment or the language is unknown
export function readCommentBlock(editor: vscode.TextEditor): EditorCommentBlock | null {
  const prefix=commentPrefixFor(editor.document.languageId);
  if (prefix === null) {
    return null;
  }
  const lines=getDocumentLines(editor.document);
  const block=findCommentBlock(lines, editor.selection.active.line, prefix);
  if (block === null) {
    return null;
  }
  return {
    text: block.text,
    range: wholeLinesRange(editor.document, block.startLine, block.endLine),
    indent: block.indent,
  };
}


//from the start of the first line to the end of the last line
function wholeLinesRange(document: vscode.TextDocument, startLine: number, endLine: number): vscode.Range {
  const end=document.lineAt(endLine).range.end;
  return new vscode.Range(new vscode.Position(startLine, 0), end);
}
