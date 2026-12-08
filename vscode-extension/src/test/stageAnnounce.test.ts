import * as assert from "assert";
import { announcementFor, withAnnouncement } from "../panel/stageAnnounce";




suite("stage announcements", () => {
  suite("tutor message", () => {
    test("puts the announcement on the first line of the message", () => {
      assert.strictEqual(
        withAnnouncement("moving to D: design the algorithm", "What is the first step?"),
        "moving to D: design the algorithm\nWhat is the first step?"
      );
    });


    test("keeps the message as it is when there is no announcement", () => {
      assert.strictEqual(withAnnouncement(undefined, "What is the first step?"), "What is the first step?");
    });

    test("is only the announcement when the tutor message is empty", () => {
      assert.strictEqual(withAnnouncement("session finished", ""), "session finished");
    });


    test("stays empty when there is nothing to say", () => {
      assert.strictEqual(withAnnouncement(undefined, ""), "");
    });
  });




  test("announces P on the first reply of a session", () => {
    assert.strictEqual(announcementFor(null, "P"), "starting with P: understand the problem");
  });

  test("announces the next stage when the stage changes", () => {
    assert.strictEqual(announcementFor("C", "D"), "moving to D: design the algorithm");
  });

  test("says nothing while the stage stays the same", () => {
    assert.strictEqual(announcementFor("D", "D"), undefined);
  });
  test("says nothing for a review", () => {
    assert.strictEqual(announcementFor("D", "REVIEW"), undefined);
  });
  test("announces I after the review that follows D", () => {
    assert.strictEqual(announcementFor("REVIEW", "I"), "moving to I: write the code");
  });

  test("announces the end of the session", () => {
    assert.strictEqual(announcementFor("REVIEW", "DONE"), "session finished");
    assert.strictEqual(announcementFor("T", "DONE"), "session finished");
  });
});
