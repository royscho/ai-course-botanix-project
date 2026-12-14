import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { keepAwake } from "../keep-awake.mjs";

const onMac = process.platform === "darwin";

test("stops the Mac from sleeping until released", { skip: !onMac }, async () => {
  const release = await keepAwake();
  const held = () =>
    execFileSync("ps", ["-axo", "command"], { encoding: "utf8" }).includes(`caffeinate -i -w ${process.pid}`);
  assert.equal(held(), true);
  await release();
  assert.equal(held(), false);
});
