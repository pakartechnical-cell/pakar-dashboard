import { match, bankReport } from "./logic.js";
import assert from "node:assert/strict";
const c = { u: "a", p: "x", ok: true, t: "11:15", d: 1, s: "تماس موفق" };
const opp = { p: "x", t: "11:15", d: 8, s: "منتشر شده" };
const crm = [c, { ...c, u: "b", d: 4 }, { ...c, d: 9 }];
assert.equal(match(crm, [opp], null), null);
assert.equal(match(crm, [opp], 3).length, 0);
assert.deepEqual(
  match(crm, [opp], 7).map((x) => x.u),
  ["b"],
);
assert.equal(match(crm, [{ ...opp, s: "رد شده" }], 7).length, 0);
assert.equal(match([c], [{ ...opp, d: 1 }], 7).length, 0);
const [w, a] = bankReport(["x"], 2, crm, match(crm, [opp], 7), 8, 14, (x) =>
  Array(10).fill(x.length),
);
assert.equal(w[9], 1);
assert.equal(w[11], 0);
assert.equal(a[12], 1);
assert.equal(a[13], "50.0٪");
