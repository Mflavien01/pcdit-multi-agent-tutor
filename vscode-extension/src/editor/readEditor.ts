//read what the student wrote in the active editor

import * as vscode from "vscode";
import { commentPrefixFor, findCommentBlock, findPythonFunction } from "./commentLines";

export interface EditorText {
  text: string;
  range: vscode.Range;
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


export function readCurrentLine(editor: vscode.TextEditor): EditorText {
  const line=editor.document.lineAt(editor.selection.active.line);
  return { text: line.text, range: line.range };
}


//null when nothing is selected
export function readSelection(editor: vscode.TextEditor): EditorText | null {
  const selection=editor.selection;
  if (selection.isEmpty) {
    return null;
  }
  return { text: editor.document.getText(selection), range: selection };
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


//the python function under the cursor, null for other languages
export function readPythonFunction(editor: vscode.TextEditor): EditorText | null {
  if (editor.document.languageId !== "python") {
    return null;
  }
  const lines=getDocumentLines(editor.document);
  const block=findPythonFunction(lines, editor.selection.active.line);
  if (block === null) {
    return null;
  }
  return {
    text: block.text,
    range: wholeLinesRange(editor.document, block.startLine, block.endLine),
  };
}


//from the start of the first line to the end of the last line
function wholeLinesRange(document: vscode.TextDocument, startLine: number, endLine: number): vscode.Range {
  const end=document.lineAt(endLine).range.end;
  return new vscode.Range(new vscode.Position(startLine, 0), end);
}
