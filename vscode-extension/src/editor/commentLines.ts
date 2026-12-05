import { parseDesignSummary } from "../panel/summaryParsers";

export interface CommentBlock {
  startLine: number;
  endLine: number;
  indent: string;
  text: string;
}

export interface CodeBlock {
  startLine: number;
  endLine: number;
  text: string;
}



//the comment prefix of a language, or null if we do not know it
export function commentPrefixFor(languageId: string): string | null {
  if (languageId === "python") {
    return "#";
  }
  const slashLanguages=["javascript", "typescript", "javascriptreact", "typescriptreact"];
  for (const language of slashLanguages) {
    if (language === languageId) {
      return "//";
    }
  }
  return null;
}


export function isCommentLine(line: string, prefix: string): boolean {
  return line.trimStart().startsWith(prefix);
}


//the code without the lines that are only a comment, a comment at the end of a code line is kept blank lines at the start and at the end are dropped, the other blank lines are kept
export function stripCommentLines(lines: string[], prefix: string): string {
  const kept: string[]=[];
  for (const line of lines) {
    if (isCommentLine(line, prefix)===false) {
      kept.push(line.trimEnd());
    }
  }
  while (kept.length > 0 && kept[0].length===0) {
    kept.shift();
  }
  while (kept.length >0 && kept[kept.length- 1].length===0) {
    kept.pop();
  }
  return kept.join("\n");
}


//leading spaces and tabs of a line
export function indentOf(line: string): string {
  const trimmed=line.trimStart();
  return line.slice(0, line.length - trimmed.length);
}




//the contiguous comment lines around the cursor, or null if the cursor is not on a comment
export function findCommentBlock(lines: string[], cursorLine: number, prefix: string): CommentBlock | null {
  if (cursorLine < 0 || cursorLine >= lines.length) {
    return null;
  }
  if (isCommentLine(lines[cursorLine], prefix) === false) {
    return null;
  }

  let start=cursorLine;
  while (start > 0 && isCommentLine(lines[start - 1], prefix)) {
    start=start - 1;
  }
  let end=cursorLine;
  while (end < lines.length - 1 && isCommentLine(lines[end + 1], prefix)) {
    end=end + 1;
  }

  const texts: string[]=[];
  for (let i=start; i <= end; i++) {
    texts.push(stripPrefix(lines[i], prefix));
  }
  return {
    startLine: start,
    endLine: end,
    indent: indentOf(lines[start]),
    text: texts.join("\n"),
  };
}


//remove the indentation, the prefix and one space after it, the other spaces are kept so nested steps stay visible
function stripPrefix(line: string, prefix: string): string {
  let rest=line.trimStart().slice(prefix.length);
  if (rest.startsWith(" ")) {
    rest=rest.slice(1);
  }
  return rest.trimEnd();
}





//the python function around the cursor: from the def line to the end of its indented body
export function findPythonFunction(lines: string[], cursorLine: number): CodeBlock | null {
  if (cursorLine < 0 || cursorLine >= lines.length) {
    return null;
  }
  const start=findDefLine(lines, cursorLine);
  if (start < 0) {
    return null;
  }

  const defIndent=indentOf(lines[start]).length;
  let end=start;
  let i=start + 1;
  while (i < lines.length) {
    const line=lines[i];
    if (line.trim().length > 0) {
      if (indentOf(line).length <= defIndent) {
        break;
      }
      //only non blank lines move the end, so trailing blank lines are dropped
      end=i;
    }
    i=i + 1;
  }

  const texts: string[]=[];
  for (let j=start; j <= end; j++) {
    texts.push(lines[j]);
  }
  return { startLine: start, endLine: end, text: texts.join("\n") };
}


//go up from the cursor to the closest def that contains it, -1 if there is none
function findDefLine(lines: string[], cursorLine: number): number {
  if (isDefLine(lines[cursorLine])) {
    return cursorLine;
  }
  let limit=indentOfNonBlank(lines, cursorLine);
  for (let i=cursorLine; i >= 0; i--) {
    const line=lines[i];
    if (line.trim().length === 0) {
      continue;
    }
    const indent=indentOf(line).length;
    //the def must be less indented than the code under it
    if (isDefLine(line) && indent < limit) {
      return i;
    }
    //a line with a smaller indent closes the blocks above it
    if (indent < limit) {
      limit=indent;
    }
  }
  return -1;
}


function isDefLine(line: string): boolean {
  const trimmed=line.trimStart();
  if (trimmed.startsWith("def ")) {
    return true;
  }
  if (trimmed.startsWith("async def ")) {
    return true;
  }
  return false;
}


//indent of the cursor line, or of the next non blank line above if the cursor line is blank
function indentOfNonBlank(lines: string[], cursorLine: number): number {
  for (let i=cursorLine; i >= 0; i--) {
    if (lines[i].trim().length > 0) {
      return indentOf(lines[i]).length;
    }
  }
  return 0;
}




//write plain lines as comments with the given indentation
export function formatCommentLines(lines: string[], prefix: string, indent: string): string[] {
  const result: string[]=[];
  for (const line of lines) {
    result.push(indent + prefix + " " + line);
  }
  return result;
}


//write a D summary as comments, with 4 extra spaces after the prefix per depth level
export function formatDesignComments(summary: string, prefix: string, indent: string): string[] {
  const steps=parseDesignSummary(summary);
  if (steps === null) {
    //not a D summary, write the lines as they are
    return formatCommentLines(nonBlankLines(summary), prefix, indent);
  }

  const result: string[]=[];
  for (const step of steps) {
    let line=indent + prefix + " " + "    ".repeat(step.depth) + step.number + " " + step.keyword;
    if (step.rest.length > 0) {
      line=line + " " + step.rest;
    }
    result.push(line);
  }
  return result;
}


function nonBlankLines(text: string): string[] {
  const result: string[]=[];
  const raw=text.split("\n");
  for (const line of raw) {
    if (line.trim().length > 0) {
      result.push(line.trim());
    }
  }
  return result;
}
