//read the P, C and D summaries sent by the tutor, if the text is not in the right format we return null and the panel shows plain text
export interface ProblemSummary {
  input: string;
  output: string;
  process: string;
}

export interface CaseSummary {
  inputText: string;
  outputText: string;
  steps: string[];
}

export interface DesignStep {
  number: string;
  depth: number;
  keyword: string;
  rest: string;
}





//for P: three lines starting with "I:", "O:", "P:" , so input, output, process
export function parseProblemSummary(summary: string): ProblemSummary | null {
  const lines=splitLines(summary);
  if (lines.length !== 3) {
    return null;
  }
  const input=takePrefix(lines[0], "I:");
  const output=takePrefix(lines[1], "O:");
  const process=takePrefix(lines[2], "P:");
  if (input === null || output === null || process === null) {
    return null;
  }
  return { input: input, output: output, process: process };
}





//for C: first line "example: <input> -> <output>", then one line per human step
export function parseCaseSummary(summary: string): CaseSummary | null {
  const lines=splitLines(summary);
  if (lines.length === 0) {
    return null;
  }
  const first=lines[0];
  if (!first.startsWith("Example:")) {
    return null;
  }
  const body=first.slice("Example:".length).trim();
  const arrow=body.indexOf("->");
  if (arrow < 0) {
    return null;
  }
  const inputText=body.slice(0, arrow).trim();
  const outputText=body.slice(arrow + 2).trim();
  if (inputText.length === 0 || outputText.length === 0) {
    return null;
  }
  const steps=lines.slice(1);
  return { inputText: inputText, outputText: outputText, steps: steps };
}





//for D: one step per line, like "2.1 If number > biggest", so the number of dots in the step number gives the indent
export function parseDesignSummary(summary: string): DesignStep[] | null {
  const lines=splitLines(summary);
  if (lines.length === 0) {
    return null;
  }
  const steps: DesignStep[]=[];
  for (const line of lines) {
    const step=parseDesignLine(line);
    if (step === null) {
      return null;
    }
    steps.push(step);
  }
  return steps;
}


function parseDesignLine(line: string): DesignStep | null {
  const space=line.indexOf(" ");
  if (space < 0) {
    return null;
  }
  const number=line.slice(0, space);
  if (!isStepNumber(number)) {
    return null;
  }
  const afterNumber=line.slice(space + 1).trim();
  if (afterNumber.length === 0) {
    return null;
  }
  const nextSpace=afterNumber.indexOf(" ");
  let keyword=afterNumber;
  let rest="";
  if (nextSpace >= 0) {
    keyword=afterNumber.slice(0, nextSpace);
    rest=afterNumber.slice(nextSpace + 1).trim();
  }
  return { number: number, depth: stepDepth(number), keyword: keyword, rest: rest };
}


//a step number is like 1. or 2.1 or 2.1.1
function isStepNumber(token: string): boolean {
  const core=withoutTrailingDot(token);
  if (core.length === 0) {
    return false;
  }
  const groups=core.split(".");
  for (const group of groups) {
    if (!isDigits(group)) {
      return false;
    }
  }
  return true;
}

function stepDepth(token: string): number {
  const core=withoutTrailingDot(token);
  let dots=0;
  for (const ch of core) {
    if (ch === ".") {
      dots=dots + 1;
    }
  }
  return dots;
}

function withoutTrailingDot(token: string): string {
  if (token.endsWith(".")) {
    return token.slice(0, token.length - 1);
  }
  return token;
}


function isDigits(text: string): boolean {
  if (text.length === 0) {
    return false;
  }
  for (const ch of text) {
    if (ch < "0" || ch > "9") {
      return false;
    }
  }
  return true;
}



//split on newlines, drop blank lines, trim each line
function splitLines(text: string): string[] {
  const raw=text.split("\n");
  const lines: string[]=[];
  for (const line of raw) {
    const trimmed=line.trim();
    if (trimmed.length > 0) {
      lines.push(trimmed);
    }
  }
  return lines;
}

function takePrefix(line: string, prefix: string): string | null {
  if (!line.startsWith(prefix)) {
    return null;
  }
  return line.slice(prefix.length).trim();
}
