//choose what to send to the tutor, pure logic with no vscode import so it can be unit tested

import type { Stage } from "../agent/types";
import { commentPrefixFor, findCommentBlock, stripCommentLines } from "./commentLines";

export interface LineSelection {
  startLine: number;
  endLine: number;
  text: string;
}

export interface TextChoice {
  text: string;
  startLine: number;
  endLine: number;
  kind: "selection" | "file" | "comment" | "line";
}



//the selection, or else the whole file at stages I and T, or else the comment block, or else the current line
export function chooseTextToSend(
  lines: string[],
  cursorLine: number,
  selection: LineSelection | null,
  languageId: string,
  stage: Stage
): TextChoice {
  if (selection !== null) {
    return {
      text: selection.text,
      startLine: selection.startLine,
      endLine: selection.endLine,
      kind: "selection",
    };
  }

  const prefix=commentPrefixFor(languageId);

  //while coding and testing the whole file is sent, without the pseudocode comment lines
  if (stage === "I" || stage === "T") {
    //blank lines at the start and the end are dropped, the indentation of the first line is kept
    let text=lines.join("\n").replace(/^(\s*\n)+/, "").trimEnd();
    if (prefix!== null) {
      text=stripCommentLines(lines, prefix);
    }
    return { text: text, startLine: 0, endLine: Math.max(lines.length - 1, 0), kind: "file" };
  }

  if (prefix !== null) {
    const block=findCommentBlock(lines, cursorLine, prefix);
    if (block !== null) {
      //send the lines as they are in the editor, with their prefix
      return {
        text: joinLines(lines, block.startLine, block.endLine, block.indent),
        startLine: block.startLine,
        endLine: block.endLine,
        kind: "comment",
      };
    }
  }

  let lineText="";
  if (cursorLine >= 0 && cursorLine < lines.length) {
    lineText=lines[cursorLine];
  }
  return { text: lineText, startLine: cursorLine, endLine: cursorLine, kind: "line" };
}


//the lines from start to end, without the indentation of the block so the code block is not shifted
function joinLines(lines: string[], start: number, end: number, indent: string): string {
  const texts: string[]=[];
  for (let i=start; i <= end; i++) {
    let line=lines[i];
    if (line.startsWith(indent)) {
      line=line.slice(indent.length);
    }
    texts.push(line.trimEnd());
  }
  return texts.join("\n");
}




//a label like "largest.py:2-6", lines start at 1 for the student
export function sourceLabel(file: string, startLine: number, endLine: number): string {
  const first=startLine + 1;
  const last=endLine + 1;
  if (first === last) {
    return file + ":" + first;
  }
  return file + ":" + first + "-" + last;
}
