import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBlocked } from "./check-csp.mjs";

test("names the page, directive, what was blocked and where", () => {
  assert.deepEqual(
    formatBlocked("/a/", [
      {
        directive: "script-src-elem",
        blocked: "inline",
        source: "http://x/a/:12",
      },
      { directive: "(console)", blocked: "Refused to compile", source: "" },
    ]),
    [
      "/a/: script-src-elem blocked inline (http://x/a/:12)",
      "/a/: (console) blocked Refused to compile",
    ]
  );
});
