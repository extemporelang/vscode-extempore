import * as assert from "node:assert/strict";

import { transcript } from "../src/results";

suite("the output panel", () => {
  test("has a result's output, then its values", () => {
    assert.equal(transcript({ values: ["3"], out: "" }), "=> 3\n");
    assert.equal(transcript({ values: ["#t"], out: "hi\n" }), "hi\n=> #t\n");
    assert.equal(transcript({ values: ["1", "2"], out: "hi" }), "hi\n=> 1\n=> 2\n");
  });

  test("has a result's output, then its error", () => {
    assert.equal(transcript({ values: [], out: "hi\n", error: { message: "no" } }), "hi\nno\n");
  });
});
