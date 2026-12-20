// Disabled until the assignment rule and attribution interval are approved.
export function match(crm, opp, days) {
  if (!days || !opp) return null;
  const byPhone = new Map(),
    res = [];
  for (let c of crm)
    if (c.ok && c.p && c.t && c.s === "تماس موفق") {
      if (!byPhone.has(c.p)) byPhone.set(c.p, []);
      byPhone.get(c.p).push(c);
    }
  const stamp = (x) =>
    x.d * 1440 + Number(x.t.split(":")[0]) * 60 + Number(x.t.split(":")[1]);
  for (let o of opp) {
    if (
      !["منتشر شده", "اتمام ظرفیت", "تکمیل ظرفیت", "پایان یافته"].includes(
        o.s,
      ) ||
      !o.t ||
      !o.p
    )
      continue;
    let candidates = (byPhone.get(o.p) || [])
      .filter((c) => stamp(c) < stamp(o) && stamp(o) - stamp(c) <= days * 1440)
      .sort((a, b) => stamp(b) - stamp(a));
    let c = candidates[0];
    if (c?.u && !candidates.some((z) => stamp(z) === stamp(c) && z.u !== c.u))
      res.push({ ...o, u: c.u, contact: c });
  }
  return res;
}
export function bankReport(members, total, all, results, start, stop, stats) {
  if (!members?.length || !total) return [null, null];
  const contacts = all.filter(
    (x) => x.ok && x.u && members.includes(x.p) && x.d <= stop,
  );
  const first = new Map();
  for (const c of contacts)
    first.set(c.p, Math.min(first.get(c.p) ?? Infinity, c.d));
  const ratio = (n, d) => (d ? ((100 * n) / d).toFixed(1) + "٪" : null);
  return [start, -Infinity].map((lo) => {
    const group = contacts.filter((c) => c.d >= lo);
    const fresh = [...first.values()].filter((d) => d >= lo).length;
    const n = new Set(group.map((c) => c.p)).size;
    let data = stats(group);
    data[9] = results
      ? results.filter((o) => members.includes(o.p) && o.d >= lo && o.d <= stop)
          .length
      : null;
    return [
      ...data,
      n,
      fresh,
      lo === start || n > total ? null : total - n,
      n <= total ? ratio(fresh, total) : null,
      ratio(data[6], data[0]),
      null,
    ];
  });
}
