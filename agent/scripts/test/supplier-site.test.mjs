import assert from "node:assert/strict";
import test from "node:test";
import { siteIsReady, siteUrl, startSite } from "../supplier-site.mjs";

test("starts the supplier site, reuses a running one, and stops only its own", async (t) => {
  if (await siteIsReady()) return t.skip(`${siteUrl} is already in use`);

  const stop = await startSite();
  t.after(stop);
  assert.equal(await siteIsReady(), true);

  const stopReused = await startSite();
  await stopReused();
  assert.equal(await siteIsReady(), true);

  await stop();
  assert.equal(await siteIsReady(), false);
});
