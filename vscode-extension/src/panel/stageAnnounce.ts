//short fixed texts shown in the chat when the session moves to another stage

import type { Stage } from "../agent/types";


//say the step of the session when moving from one step to another
const announcements: Partial<Record<Stage, string>>={
  P: "Starting with P: understand the problem",
  C: "Moving to C: work through concrete cases",
  D: "Moving to D: design the algorithm",
  I: "Moving to I: write the code",
  T: "Moving to T: test your code",
  DONE: "Session finished",
};




//the text to show when the stage goes from previous to next, or undefined if nothing changes
export function announcementFor(previous: Stage | null, next: Stage): string | undefined {
  if (previous===next) {
    return undefined;
  }
  return announcements[next];
}

//the text of the tutor message, with the announcement on its first line when there is one
export function withAnnouncement(announcement:string | undefined,message:string): string {
  if (announcement===undefined) {
    return message;
  }
  if (message.length=== 0) {
    return announcement;
  }
  return announcement+ "\n" +message;
}

