//read the P and D summaries sent by the tutor, if the text is not in the right format we return null and the panel shows plain text
export interface ProblemSummary {
  input: string;
  output: string;
  process: string;
  constraints: string;
}

export interface DesignStep {
  number: string;
  depth: number;
  keyword: string;
  rest: string;
  notes: string[]; //"(note: ...)" lines written under the step
}


//for P: four lines like "- The function takes in (I): a list of numbers"
export function parseProblemSummary(summary: string): ProblemSummary | null {
  const lines=splitLines(summary);
  if (lines.length !== 4) {
    return null;
  }
  const input=takePrefix(withoutBullet(lines[0]), "The function takes in (I):");
  const output=takePrefix(withoutBullet(lines[1]), "It returns (O):");
  const process=takePrefix(withoutBullet(lines[2]), "Process (P):");
  const constraints=takePrefix(withoutBullet(lines[3]), "Constraints:");
  if (input === null || output === null || process === null || constraints === null) {
    return null;
  }
  return { input: input, output: output, process: process, constraints: constraints };
}





//for D: one step per line, like "2.1 If number > biggest", so the number of dots in the step number gives the indent
export function parseDesignSummary(summary: string): DesignStep[] | null {
  const lines=splitLines(summary);
  if (lines.length === 0) {
    return null;
  }
  const steps: DesignStep[]=[];
  for (const line of lines) {
    //a note belongs to the step above it
    if (line.startsWith("(note:") && line.endsWith(")")) {
      if (steps.length === 0) {
        return null;
      }
      const note=line.slice("(note:".length, line.length - 1).trim();
      steps[steps.length - 1].notes.push(note);
      continue;
    }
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
  return { number: number, depth: stepDepth(number), keyword: keyword, rest: rest, notes: [] };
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


//enleve le tiret: par ex:"- text" donne "text"
function withoutBullet(line: string): string {
  if (line.startsWith("- ")) {
    return line.slice(2);
  }
  return line;
}




function takePrefix(line: string, prefix: string): string | null {
  if (!line.startsWith(prefix)) {
    return null;
  }
  return line.slice(prefix.length).trim();
}
