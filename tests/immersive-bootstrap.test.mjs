import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import "./helpers/register-ts-alias.mjs";
const { IMMERSIVE_INIT_SCRIPT, immersiveKind } = await import("../src/lib/politici-immersive.ts");

test("prepaint bootstrap and client navigation agree for atlas, comuni, subdomain and normal pages", () => {
  const hosts = [
    "www.dovevannoinostrisoldi.com",
    "politici.dovevannoinostrisoldi.com",
    "comuni.dovevannoinostrisoldi.com",
    "forum.dovevannoinostrisoldi.com",
    "localhost",
  ];
  const paths = [
    "/",
    "/politici",
    "/politici/",
    "/politici/europa",
    "/comuni",
    "/comuni/",
    "/comuni/mappa",
    "/comuni/pagamenti",
    "/mappe/mobilita",
    "/mappe/mobilita/",
    "/mappe/ex-ilva",
    "/mappe/ex-ilva/",
    "/studi/ex-ilva",
    "/forum",
    "/forum/d/12",
    "/osservatorio",
    "/privacy",
  ];
  for (const hostname of hosts) {
    for (const pathname of paths) {
      const document = { documentElement: { dataset: {} } };
      runInNewContext(IMMERSIVE_INIT_SCRIPT, { location: { hostname, pathname }, document });
      const expected = immersiveKind(pathname, hostname);
      if (pathname.startsWith("/mappe/ex-ilva")) assert.equal(expected, "ex-ilva");
      if (pathname.startsWith("/forum/")) assert.equal(expected, "os");
      if (pathname === "/osservatorio") assert.equal(expected, null);
      if (pathname === "/studi/ex-ilva") assert.equal(expected, null);
      assert.equal(
        document.documentElement.dataset.immersive ?? null,
        expected,
        `${hostname}${pathname}`,
      );
    }
  }
});
