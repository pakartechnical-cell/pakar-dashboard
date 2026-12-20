import { match, bankReport } from "./logic.js";
const approvedDays = null;
import read from "read-excel-file";
import J from "jalaali-js";
import { gzipSync, gunzipSync, strToU8, strFromU8 } from "fflate";
const $ = (s) => document.querySelector(s),
  form = $("form"),
  modal = $("dialog"),
  err = $("#error");
const clean = (x) =>
    String(x ?? "")
      .trim()
      .replace(/[ي]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[\s‌]+/g, " "),
  en = (x) => clean(x).replace(/[۰-۹٠-٩]/g, (c) => c.charCodeAt(0) & 15),
  esc = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
const num = (x) =>
  /^\d+$/.test(en(x)) && Number.isSafeInteger(+en(x)) ? +en(x) : null;
const check = (x, msg) => {
  if (!x) throw Error(msg);
};
function date(x) {
  const m = en(x).match(/(1\d{3})[/-](\d{1,2})[/-](\d{1,2})/);
  check(
    m && J.isValidJalaaliDate(...m.slice(1).map(Number)),
    "تاریخ شمسی معتبر وارد کنید (۱۴۰۵/۰۹/۲۱).",
  );
  return J.j2d(...m.slice(1).map(Number));
}
const fmt = (d) => {
    let { jy, jm, jd } = J.d2j(d);
    return [jy, jm, jd].map((n) => String(n).padStart(2, "0")).join("/");
  },
  week = (d) => d - ((d + 2) % 7);
const today = date(
  new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran" }).format(
    new Date(),
  ),
);
let day = today,
  end = day,
  mode = 0,
  page = 0,
  folder = null,
  rev = 0,
  history = [],
  db;
const users = ["قربانی", "آشتیانی"],
  phone = (p) => {
    let v = en(p)
      .replace(/[\s()+-]/g, "")
      .replace(/^(0098|98|0)(?=\d{10}$)/, "");
    return /^\d{10}$/.test(v) ? v : "";
  };
const active = ["منتشر شده", "اتمام ظرفیت", "در انتظار بررسی داوطلبان"],
  stages = [
    "ویزیت اولیه",
    "پیگیری اول",
    "پیگیری دوم",
    "پیگیری سوم",
    "پیگیری چهارم",
  ];
const unique = (a) => new Set(a.filter(Boolean)).size,
  count = (a, f) => a.filter(f).length;
const sum = (a, f) =>
  a.some((x) => f(x) == null) ? null : a.reduce((n, x) => n + f(x), 0);
function live(a, m) {
  let b = a.filter((x) => active.includes(x.s)),
    n = b.length;
  return [
    n,
    ...active.map((s) => count(b, (x) => x.s === s)),
    m,
    m == null ? null : n - m,
    ...[(x) => x.v === 0, (x) => x.v > 0, (x) => x.a === 0].map((f, i) =>
      b.some((x) => (i === 2 ? x.a : x.v) == null) ? null : count(b, f),
    ),
    sum(b, (x) => x.n),
    sum(b, (x) => x.a),
    sum(b, (x) => (x.n == null || x.a == null ? null : Math.max(0, x.n - x.a))),
  ];
}
const sessionSalt = crypto.randomUUID();
async function load(file) {
  let rows;
  try {
    rows = await read(file, { sheet: "پیامک" });
  } catch {
    rows = await read(file);
  }
  const h = rows.shift().map(clean),
    has = (k) => h.includes(k);
  const kind = has("callSubject")
    ? "crm"
    : has("created_at_jalali")
      ? "opp"
      : has("utm_source")
        ? "utm"
        : "sms";
  const fields = {
    crm: "id adminName callType callStatus visit1Id createdAtJalali userPhone",
    opp: "status userNeedCount countUserEvents countUserAccepted userPhone",
    utm: "id createdAtJalali userId",
    sms: "لیست تاریخ تعداد مرحله مخاطب هزینه وضعیت",
  };
  check(
    fields[kind].split(" ").every(has),
    "ستون‌های فایل با الگوی ورودی یکسان نیست.",
  );
  let out = [],
    seen = new Set();
  for (const row of rows) {
    const g = (k) => clean(row[h.indexOf(k)]),
      s = g("status")
        .replace("تکمیل ظرفیت", "اتمام ظرفیت")
        .replace("منتشرشده", "منتشر شده");
    if (kind === "sms") {
      if (!["true", "1", "TRUE", "انجام شده", "ارسال شده"].includes(g("وضعیت")))
        continue;
      let link = row.find((x) => String(x).includes("utm_source=")),
        code = link?.match(/[?&]utm_source=([^&# ]+)/)?.[1];
      out.push({
        d: date(g("تاریخ")),
        code: code || "",
        name: g("لیست"),
        goal: g("رویکرد پیامک"),
        target: g("مخاطب"),
        stage: g("مرحله"),
        cost: num(g("هزینه")),
        sent: num(g("تعداد")),
      });
      continue;
    }
    const id = g("id"),
      p = phone(g("userPhone")),
      dt = g(kind === "opp" ? "created_at_jalali" : "createdAtJalali"),
      d = date(dt),
      t = en(dt).match(/\d\d?:\d\d/)?.[0];
    if (kind !== "opp") check(id, "شناسه در فایل ناقص است.");
    if (id && seen.has(id)) continue;
    seen.add(id);
    if (kind === "crm")
      out.push({
        id,
        d,
        t,
        p,
        u: users.find((u) => g("adminName").endsWith(u)),
        ok: g("callType") === "تماس" && g("callSubject") === "ویزیت",
        s: g("callStatus"),
        v: g("visit1Id"),
      });
    if (kind === "opp")
      out.push({
        id,
        d,
        t,
        p,
        s,
        n: num(g("userNeedCount")),
        a: num(g("countUserAccepted")),
        v: num(g("countUserEvents")),
        reason: g("disagree"),
      });
    if (kind === "utm")
      out.push({ id, d, code: g("utm_source"), user: g("userId") });
  }
  check(out.length, "فایل خالی است یا ارسال تأییدشده ندارد.");
  if (kind === "opp" || kind === "crm") {
    const salt = history.find((x) => x.salt)?.salt || sessionSalt;
    let cache = new Map();
    for (let x of out)
      if (x.p && !cache.has(x.p))
        cache.set(
          x.p,
          crypto.subtle
            .digest("SHA-256", strToU8(salt + x.p))
            .then((buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))),
        );
    await Promise.all(
      out.map(async (x) => {
        if (x.p) x.p = await cache.get(x.p);
      }),
    );
  }
  return [kind, out];
}
const pack = (x) => {
  let a = gzipSync(strToU8(JSON.stringify(x))),
    b = "";
  for (let i = 0; i < a.length; i += 16000)
    b += String.fromCharCode(...a.slice(i, i + 16000));
  return btoa(b);
};
const unpack = (s) =>
  JSON.parse(
    strFromU8(gunzipSync(Uint8Array.from(atob(s), (x) => x.charCodeAt(0)))),
  );
function chart(title, labels, values) {
  if (labels.length === 3) {
    const total = values.reduce((a, b) => a + b, 0),
      colors = ["#00c586", "#243852", "#ff8340"];
    let pos = 0;
    const stops = values
      .map((v, i) => {
        let from = pos;
        pos += (100 * v) / (total || 1);
        return colors[i] + " " + from + "% " + pos + "%";
      })
      .join(",");
    return (
      "<figure><figcaption>" +
      title +
      '</figcaption><div class="ring" style="background:' +
      (total ? "conic-gradient(" + stops + ")" : "#e5e9ec") +
      '"><div><strong>' +
      fa(total) +
      "</strong>فرصت فعال</div></div>" +
      labels
        .map(
          (l, i) =>
            '<div class="key"><i style="background:' +
            colors[i] +
            '"></i>' +
            l +
            "<b>" +
            fa(values[i]) +
            "</b></div>",
        )
        .join("") +
      "</figure>"
    );
  }
  let max = Math.max(1, ...values);
  return (
    "<figure><figcaption>" +
    title +
    "</figcaption><div class=bars>" +
    labels
      .map(
        (l, i) =>
          "<div><span>" +
          l +
          "<b>" +
          fa(values[i]) +
          '</b></span><i><em style="width:' +
          (100 * values[i]) / max +
          '%"></em></i></div>',
      )
      .join("") +
    "</div></figure>"
  );
}
let fingerprint = "",
  cache = new Map(),
  busy = false;
async function sync(dir, opening = false) {
  const files = [];
  for await (let [name, h] of dir.entries())
    if (/^pakar-\d{13}-[\da-f-]+\.pkt$/.test(name)) files.push(name);
  files.sort();
  if (!opening && fingerprint === files.join()) return false;
  if (!opening && [...cache.keys()].some((n) => !files.includes(n)))
    throw Error("بخشی از سوابق در دسترس نیست. اتصال پوشه را بررسی کنید.");
  let next = new Map();
  for (let n of files) {
    let v = !opening && cache.get(n);
    if (!v) {
      const h = await dir.getFileHandle(n);
      v = unpack(await (await h.getFile()).text());
    }
    next.set(n, v);
  }
  cache = next;
  folder = dir;
  history = [...next.values()];
  fingerprint = files.join();
  rev = history.length;
  $("#state").textContent = "مشترک · " + dir.name;
  render();
  return true;
}
async function writeShared(payload) {
  busy = true;
  try {
    check(
      !(await sync(folder)),
      "سوابق تغییر کرده است. فرم را دوباره باز کنید.",
    );
    const last = Number([...cache.keys()].at(-1)?.split("-")[1] || 0);
    const n =
      "pakar-" +
      Math.max(last + 1, Date.now()) +
      "-" +
      crypto.randomUUID() +
      ".pkt";
    const h = await folder.getFileHandle(n, { create: true });
    try {
      const stream = await h.createWritable();
      await stream.write(payload);
      await stream.close();
    } catch (e) {
      await folder.removeEntry(n);
      throw e;
    }
    day = unpack(payload).day || day;
    end = day;
    await sync(folder);
  } finally {
    busy = false;
  }
}
$("#folder").onclick = async () => {
  if (!window.showDirectoryPicker)
    return alert("در Chrome یا Edge دسکتاپ باز کنید.");
  try {
    let dir = await window.showDirectoryPicker({
      id: "pakar",
      mode: "readwrite",
    });
    await sync(dir, true);
  } catch (e) {
    if (e.name !== "AbortError")
      alert("پوشه خوانده نشد. مجوز و فایل‌های پوشه را بررسی کنید.");
  }
};
setInterval(async () => {
  if (
    folder &&
    !busy &&
    !modal.open &&
    !document.hidden &&
    !document.activeElement.matches("input,select")
  ) {
    busy = true;
    try {
      await sync(folder);
      $("#state").textContent = "مشترک · " + folder.name;
    } catch {
      $("#state").textContent = "خطا در خواندن پوشه";
    } finally {
      busy = false;
    }
  }
}, 8000);
function local(payload) {
  return new Promise((ok, no) => {
    let tx = db.transaction("log", payload ? "readwrite" : "readonly"),
      s = tx.objectStore("log"),
      q = payload ? s.add(payload, rev + 1) : s.getAll();
    tx.oncomplete = () => ok(q.result);
    tx.onabort = () => no(Error("ذخیره انجام نشد. صفحه را دوباره باز کنید."));
  });
}
async function save(x) {
  let payload = pack(x);
  if (folder) {
    await writeShared(payload);
    return;
  }
  await local(payload);
  history.push(x);
  rev++;
  day = x.day || day;
  end = day;
  render();
}
function dialog(title, html, fn) {
  form.innerHTML = "<h2>" + title + "</h2>" + html + "<button>ثبت</button>";
  err.textContent = "";
  modal.showModal();
  form.onsubmit = async (e) => {
    e.preventDefault();
    let b = $("form button");
    b.disabled = true;
    err.textContent = "در حال پردازش…";
    try {
      await fn(Object.fromEntries(new FormData(form)));
      modal.close();
    } catch (e) {
      err.textContent = e.message;
    } finally {
      b.disabled = false;
    }
  };
}
$("#close").onclick = () => modal.close();
const input = (title, name, value = "", attr = "") =>
  "<label>" +
  title +
  '<input name="' +
  name +
  '" value="' +
  esc(value) +
  '" ' +
  attr +
  "></label>";
const latest = (k, d = Infinity) =>
  history
    .filter((x) => x[k] != null && x.day <= d)
    .sort((a, b) => a.day - b.day)
    .at(-1);
const bankEndpoint = "https://vjzrfcmeuyljeoopknqb.supabase.co/functions/v1/pakar-banks";
const bankStatuses = ["فعال", "متوقف‌شده", "شروع‌نشده", "نیازمند اصلاح بانک"];
let cloudBanks = [], cloudReports = [], bankState = "loading";
async function bankRequest(body) {
  const response = await fetch(bankEndpoint, {
    method: body ? "POST" : "GET",
    ...(body ? {headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)} : {}),
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "ارتباط با بانک اطلاعاتی برقرار نشد.");
  return result;
}
async function refreshBanks() {
  try {
    const data = await bankRequest();
    check(Array.isArray(data.banks) && Array.isArray(data.reports), "پاسخ بانک معتبر نیست.");
    cloudBanks = data.banks;
    cloudReports = data.reports;
    bankState = "ready";
  } catch {
    bankState = "error";
  }
  if (!modal.open) render();
}
const legacyBanks = () => history.filter(x => x.bank).map((x,i) => {
  const key = x.bank.key || "legacy-" + i;
  return history.findLast(y => y.edit === key)?.value || {...x.bank,key};
});
const banks = () => [
  ...legacyBanks().filter(b => !cloudBanks.some(c => c.bank_id === b.key || clean(c.bank_name) === clean(b.name))).map(b => ({...b, legacy: true})),
  ...cloudBanks.map(b => ({name:b.bank_name,total:b.total_organizations,key:b.bank_id,...b}))
];
const weeklyReport = (id, w) => cloudReports.find(x => x.bank_id === id && x.week_start_jdn === w);
const latestBankMetric = (id, w, field) => cloudReports
  .filter(x => x.bank_id === id && x.week_start_jdn <= w && x[field] != null)
  .sort((a,b) => b.week_start_jdn - a.week_start_jdn)[0]?.[field] ?? null;
const reportFields = [
  ["weekly_unique","مجموعه یکتای ویزیت‌شده در هفته"],
  ["confirmed_cumulative","کل ویزیت‌شده تا پایان هفته (تأییدشده)"],
  ["weekly_success","نرخ موفقیت تماس هفتگی (٪)"],
  ["cumulative_success","نرخ موفقیت تماس تجمعی (٪)"]
];
const reportInput = (bank,w) => {
  const r = weeklyReport(bank.bank_id,w);
  return '<details class="weekly-bank"><summary>' + esc(bank.bank_name) + '</summary>' +
    reportFields.map(([k,label]) => input(label, "report_"+bank.bank_id+"_"+k, r?.[k] ?? "", "inputmode=decimal dir=ltr")).join("") +
    '</details>';
};
const percentNumber = v => {
  const n = en(v).replace("٫",".");
  check(/^\d+(?:\.\d{1,2})?$/.test(n) && Number(n) <= 100, "نرخ باید بین صفر و صد باشد.");
  return Number(n);
};
const passwordInput = (required=false) => input("رمز مشترک تیم (برای ثبت در بانک اطلاعاتی)","editorPassword","","type=password autocomplete=current-password "+(required?"required":""));
$("#update").onclick = () => {
  let w = week(today),
    prev = latest("assign", w + 6),
    a = prev && prev.day >= w ? prev.assign : [];
  dialog(
    "به‌روزرسانی هفتگی",
    input("تاریخ گزارش", "day", fmt(today), "required dir=ltr") +
      '<label>فایل‌های اکسل هفته را با هم انتخاب کنید<small>CRM، فهرست کامل فرصت‌ها و UTM · شیت پیامک در صورت تغییر</small><input type=file multiple accept=".xlsx" id=files></label>' +
      input("تعداد فرصت‌های مالی فعال", "money") +
      input("جلسات حاصل از ویزیت", "meet") +
      banks()
        .map(
          (b, i) =>
            "<div>" +
            esc(b.name) +
            " " +
            users
              .map(
                (u) =>
                  '<input type=checkbox name="' +
                  i +
                  u +
                  '" ' +
                  (a.includes(i + u) ? "checked" : "") +
                  ">" +
                  u,
              )
              .join(" ") +
            "</div>",
        )
        .join("") +
      (bankState === "ready" && cloudBanks.length
        ? '<h3>گزارش بانک‌های ویزیت</h3><p class="form-note">فقط آمار تأییدشده را وارد کنید. تعداد تجمعی را مستقل از پیشرفت اولیه ثبت کنید؛ فیلد نامشخص را خالی بگذارید.</p><div id="weekly-banks">' +
          cloudBanks.map(b => reportInput(b,w)).join("") + '</div>' + passwordInput()
        : ""),
    async (f) => {
      let x = { day: date(f.day) },
        files = [...$("#files").files];
      for (let file of files) {
        let [k, v] = await load(file);
        check(!x[k], "از هر نوع فقط یک فایل انتخاب کنید.");
        x[k] = v;
      }
      for (let k of ["money", "meet"])
        if (f[k].trim()) {
          x[k] = num(f[k]);
          check(x[k] != null, "عدد صحیح و نامنفی وارد کنید.");
        }
      if (x.money != null) {
        let o = x.opp || latest("opp", x.day)?.opp;
        check(
          o && x.money <= live(o)[0],
          "تعداد مالی را با فهرست فعال تطبیق دهید.",
        );
      }
      if ((x.crm || x.opp) && !history.some((y) => y.salt))
        x.salt = sessionSalt;
      if (banks().length) {
        x.assign = Object.keys(f).filter((k) => /^\d/.test(k));
        x.bankCount = banks().length;
      }
      const reports = [];
      if (bankState === "ready") {
        for (const b of cloudBanks) {
          const previous = weeklyReport(b.bank_id, week(x.day));
          const row = {bank_id:b.bank_id,week_start_jdn:week(x.day)};
          for (const [k] of reportFields) {
            const v = f["report_"+b.bank_id+"_"+k];
            row[k] = !v?.trim() ? null : k.includes("success") ? percentNumber(v) : num(v);
            check(!v?.trim() || row[k] != null, "عدد صحیح معتبر وارد کنید.");
            check(k.includes("success") || row[k] == null || row[k] <= b.total_organizations, "تعداد گزارش از تعداد کل بانک بیشتر است.");
          }
          if (reportFields.some(([k]) => (previous?.[k] ?? null) !== row[k])) reports.push(row);
        }
      }
      if (reports.length) {
        check(f.editorPassword, "رمز مشترک تیم را وارد کنید.");
        await bankRequest({action:"save-reports", password:f.editorPassword,rows:reports});
        await refreshBanks();
        day = x.day; end = day;
      }
      if (Object.keys(x).some(k => !["day","assign","bankCount"].includes(k)) || x.assign?.length) await save(x);
      else if (!reports.length) check(false, "فایل یا اطلاعات هفته را وارد کنید.");
      render();
    },
  );
  const refresh = () => {
    let d;
    try {
      d = date(form.elements.day.value);
    } catch {
      return;
    }
    const a = history.findLast((x) => x.assign && week(x.day) === week(d));
    for (let box of form.querySelectorAll("[type=checkbox]"))
      box.checked = !!a?.assign.includes(box.name);
    for (let k of ["meet", "money"])
      form.elements[k].value =
        history.findLast((x) => x.day === d && x[k] != null)?.[k] ?? "";
    if ($("#weekly-banks")) $("#weekly-banks").innerHTML =
      cloudBanks.map(b => reportInput(b,week(d))).join("");
  };
  form.elements.day.onchange = refresh;
  refresh();
};
function merged(k, d = Infinity) {
  let a = new Map();
  for (let x of history
    .filter((x) => x[k] && x.day <= d)
    .sort((a, b) => a.day - b.day))
    for (let r of x[k]) a.set(r.id, r);
  return [...a.values()];
}
const fa = (x) =>
  x == null
    ? "—"
    : typeof x === "number"
      ? x.toLocaleString("fa-IR")
      : esc(x).replace(/\d/g, (c) => "۰۱۲۳۴۵۶۷۸۹"[c]);
const table = (heads, rows, cls = "") =>
  '<article><table class="' +
  cls +
  '"><thead><tr>' +
  heads.map((h) => "<th>" + esc(h) + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (r) => "<tr>" + r.map((v) => "<td>" + fa(v) + "</td>").join("") + "</tr>",
    )
    .join("") +
  "</tbody></table></article>";
const metrics = (labels, cols, heads = ["تعداد"]) =>
  table(
    ["شاخص", ...heads],
    labels.map((l, i) => [l, ...cols.map((c) => c?.[i])]),
    heads.length === 3 ? "team" : "",
  );
const titles = [
  "ویزیت کارشناسان",
  "بانک‌های ویزیت",
  "فرصت‌های فعال",
  "بررسی فرصت‌ها",
  "کمپین‌های پیامکی",
  "داوطلب و وندور",
];
const calls = [
  "کل تماس‌های ویزیت",
  ...stages,
  "تماس موفق",
  "تماس ناموفق",
  "خروج از چرخه",
  "ثبت فرصت موفق",
];
function stats(a) {
  let exits = a.filter((x) => x.v === "خروج از چرخه");
  return [
    a.length,
    ...stages.map((s) => count(a, (x) => x.v === s)),
    ...["تماس موفق", "تماس ناموفق"].map((s) => count(a, (x) => x.s === s)),
    exits.some((x) => !x.p) ? null : unique(exits.map((x) => x.p)),
    null,
  ];
}
const pct = (n, d) =>
  d && n != null ? ((100 * n) / d).toFixed(1) + "٪" : null;
function render() {
  const openBanks = [...document.querySelectorAll(".visit-bank[open]")].map(e=>e.dataset.id);
  $("h1").textContent = titles[page];
  const paths = [
    "M5 4L9 3L12 9L9 12Q10 15 14 16L17 13L22 16L20 21Q4 21 3 6Z",
    "M3 8L12 3L21 8ZM5 11V17M12 11V17M19 11V17M3 21H21",
    "M3 7H21V20H3ZM9 7V4H15V7M3 12Q12 16 21 12M12 12V15",
    "M6 4H18V21H6ZM9 3H15V6H9ZM9 13L11 15L15 10",
    "M3 4H21V17H10L5 21V17H3ZM7 9H17M7 13H13",
    "M3 20Q3 14 9 14T15 20M9 4A4 4 0 1 1 8.99 4M16 5Q22 9 16 12M17 15Q21 16 21 20",
  ];
  $("nav").innerHTML = titles
    .map(
      (t, i) =>
        '<button class="' +
        (page === i ? "on" : "") +
        '"><svg viewBox="0 0 24 24"><path d="' +
        paths[i] +
        '"/></svg>' +
        t +
        "</button>",
    )
    .join("");
  document.querySelectorAll("nav button").forEach(
    (b, i) =>
      (b.onclick = () => {
        page = i;
        mode = i >= 4 ? 1 : 0;
        render();
      }),
  );
  let { jy, jm, jd } = J.d2j(day),
    start = [week(day), day - jd + 1, day][mode],
    stop = [week(day) + 6, day - jd + J.jalaaliMonthLength(jy, jm), end][mode],
    within = (x) => x.d >= start && x.d <= stop;
  let html =
    "<div class=row>" +
    ([0, 3, 4].includes(page)
      ? "<select id=mode>" +
        ["هفته", "ماه", "بازه دلخواه"]
          .map(
            (m, i) =>
              "<option " +
              (i === mode ? "selected" : "") +
              ">" +
              m +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    input(
      page === 2
        ? "تا تاریخ"
        : mode === 2
          ? "از"
          : mode === 1
            ? "ماه شامل تاریخ"
            : "تاریخ در هفته",
      "from",
      fa(fmt(day)),
      "dir=ltr",
    ) +
    (mode === 2 ? input("تا", "to", fa(fmt(end)), "dir=ltr") : "") +
    "</div>";
  const note = (s) => "<p>" + s + "</p>",
    opp = latest("opp")?.opp;
  if (page === 0) {
    let all = merged("crm"),
      matches = match(all, opp, approvedDays),
      a = all.filter((x) => x.ok && x.u && within(x));
    if (a.length)
      html += chart("مراحل ویزیت تیم", stages, stats(a).slice(1, 6));
    html += metrics(
      calls,
      [...users, null].map((u) =>
        latest("crm") && start <= latest("crm").day
          ? [
              ...stats(a.filter((x) => !u || x.u === u)).slice(0, 9),
              matches
                ? count(matches, (x) => within(x) && (!u || x.u === u))
                : null,
            ]
          : null,
      ),
      [...users, "کل تیم"],
    );
    html += note(
      latest("crm")
        ? "انتساب فرصت به کارشناس در انتظار تأیید قاعده است."
        : "برای شروع، فایل CRM را از «به‌روزرسانی» وارد کنید.",
    );
  }
  if (page === 1) {
    html += '<button id=newbank '+(bankState!=="ready"?"disabled":"")+'>ثبت بانک</button>';
    if (bankState !== "ready") html += note(bankState === "loading" ? "در حال دریافت بانک‌ها از پایگاه داده…" : "اتصال به پایگاه داده برقرار نشد. صفحه را دوباره باز کنید.");
    if (cloudBanks.length) {
      const total = cloudBanks.reduce((n,b)=>n+b.total_organizations,0);
      const done = cloudBanks.reduce((n,b)=>n+(latestBankMetric(b.bank_id,week(day),"confirmed_cumulative")??b.baseline_visited),0);
      html += '<article class="bank-overview"><div class="bank-summary"><span>بانک‌ها<strong>'+fa(cloudBanks.length)+'</strong></span><span>کل مجموعه‌ها<strong>'+fa(total)+'</strong></span><span>ویزیت‌شده<strong>'+fa(done)+'</strong></span><span>باقی‌مانده<strong>'+fa(total-done)+'</strong></span></div><div class="bank-overview-progress"><b>'+fa(pct(done,total))+'</b><div class="bank-progress"><i style="width:'+(100*done/total)+'%"></i></div></div><small>جمع اسمی؛ بدون حذف هم‌پوشانی احتمالی بانک‌ها</small></article>';
    }
    for (let [i,b] of banks().entries()) {
      if (b.legacy) {
        html += '<details><summary>'+esc(b.name)+'<small>'+fa(b.total)+' مجموعه · بانک ثبت‌شده قبلی</small></summary><button data-bank="'+i+'">ویرایش بانک</button>'+
          metrics([...calls,"مجموعه‌های یکتای ویزیت‌شده","اولین ویزیت مجموعه","باقی‌مانده","پیشرفت بانک","نرخ موفقیت تماس","نرخ موفقیت ثبت فرصت"],
            bankReport(b.members,b.total,merged("crm"),match(merged("crm"),opp,approvedDays),start,stop,stats),["هفتگی","تجمعی"])+"</details>";
        continue;
      }
      const w = weeklyReport(b.bank_id, week(day));
      const confirmed = latestBankMetric(b.bank_id, week(day), "confirmed_cumulative");
      const cumulative = confirmed ?? b.baseline_visited;
      const progress = 100 * cumulative / b.total;
      const rate = x => x == null ? null : Number(x).toFixed(1)+"٪";
      const cls = b.bank_status==="فعال"?"active":b.bank_status==="نیازمند اصلاح بانک"?"bank-warn":b.bank_status==="متوقف‌شده"?"bank-stop":"";
      const columnW = [...Array(calls.length).fill(null),w?.weekly_unique??null,null,pct(w?.weekly_unique,b.total),rate(w?.weekly_success),null];
      const columnC = [...Array(calls.length).fill(null),cumulative,b.total-cumulative,pct(cumulative,b.total),rate(w?.cumulative_success),null];
      html += '<details class="visit-bank" data-id="'+esc(b.bank_id)+'" '+(openBanks.includes(b.bank_id)?"open":"")+'><summary><b class="'+cls+'">'+esc(b.bank_status)+'</b>'+esc(b.name)+
        '<small>'+esc(b.responsible_expert||"تعیین نشده")+' · <span dir=ltr>'+esc(b.crm_keyword)+'</span></small>'+
        '<div class="bank-summary"><span>کل <strong>'+fa(b.total)+'</strong></span><span>ویزیت‌شده <strong>'+fa(cumulative)+'</strong></span><span>باقی‌مانده <strong>'+fa(b.total-cumulative)+'</strong></span><span><strong>'+fa(pct(cumulative,b.total))+'</strong></span></div>'+
        '<div class="bank-progress" role="progressbar" aria-valuenow="'+progress+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+Math.min(100,Math.max(0,progress))+'%"></i></div></summary>'+
        '<div class="bank-meta"><span>'+esc(b.bank_id)+'</span><span>پیشرفت اولیه: '+fa(b.baseline_visited)+'</span></div>'+
        (b.notes?'<p>'+esc(b.notes)+'</p>':"")+
        '<button data-bank="'+i+'">ویرایش بانک</button>'+
        metrics([...calls,"مجموعه‌های یکتای ویزیت‌شده","باقی‌مانده","درصد پیشرفت بانک","نرخ موفقیت تماس","نرخ موفقیت ثبت فرصت"],[columnW,columnC],["هفتگی","تجمعی"])+"</details>";
    }
    if (cloudBanks.length) html += note("پیشرفت اولیه مبنای مستقل است؛ داده جدید CRM به آن اضافه نمی‌شود. گزارش تجمعی فقط با تعداد تأییدشده به‌روزرسانی می‌شود.");
  }
  if (page === 2) {
    let x = latest("opp", day),
      m = latest("money", day);
    if (
      x &&
      history.lastIndexOf(m) < history.lastIndexOf(x) &&
      m?.day === x.day
    )
      m = null;
    if (x)
      html += chart(
        "توزیع فرصت‌های فعال",
        ["منتشرشده", "تکمیل ظرفیت", "بررسی داوطلبان"],
        live(x.opp).slice(1, 4),
      );
    html += metrics(
      [
        "کل فرصت‌های فعال",
        "منتشرشده",
        "تکمیل ظرفیت",
        "در انتظار بررسی داوطلبان",
        "مالی",
        "عادی",
        "بدون داوطلب",
        "دارای داوطلب",
        "بدون داوطلب پذیرفته‌شده",
        "ظرفیت موردنیاز",
        "ظرفیت تأمین‌شده",
        "ظرفیت باقی‌مانده",
      ],
      [x && live(x.opp, m && m.day === x.day ? m.money : null)],
      [x ? fa(fmt(x.day)) : "تعداد"],
    );
    if (x && x.opp.some((r) => active.includes(r.s) && r.n == null))
      html += note(
        "ظرفیت بعضی فرصت‌ها خالی است. مجموع موردنیاز و باقی‌مانده قابل محاسبه نیست.",
      );
    if (!x) html += note("تا این تاریخ فهرست کاملی ثبت نشده است.");
  }
  if (page === 3) {
    let a = latest("opp")?.day >= start ? opp.filter(within) : null;
    html += metrics(
      [
        "جدید ثبت‌شده",
        "بررسی‌شده",
        "تأییدشده",
        "ردشده",
        "در انتظار بررسی از ثبت‌های بازه",
        "نرخ تأیید",
        "نرخ رد",
        "دلایل رد",
      ],
      [
        [
          a?.length,
          null,
          null,
          null,
          a ? count(a, (x) => x.s === "در انتظار بررسی") : null,
        ],
      ],
    );
    html += note(
      "برای گزارش تصمیم‌ها و دلایل رد در این بازه، تاریخ بررسی و نتیجه لازم است.",
    );
  }
  if (page === 4) {
    let sms = latest("sms")?.sms,
      utm = merged("utm"),
      month = fmt(day).slice(0, 7),
      budget = history.findLast((x) => x.month === month);
    let spent = sms
      ? sum(
          sms.filter((x) => fmt(x.d).startsWith(month)),
          (x) => x.cost,
        )
      : null;
    html +=
      "<div class=row>بودجه اولیه " +
      fa(month) +
      "‌ (تومان) <b>" +
      fa(budget?.initial) +
      "</b> استفاده‌شده <b>" +
      fa(spent ?? budget?.spent) +
      "</b><button id=budget>ثبت بودجه</button></div>";
    if (!sms)
      html += note(
        "خروجی اکسل دارای برگه «پیامک» را همراه فایل UTM وارد کنید.",
      );
    else
      html += table(
        [
          "کمپین",
          "هدف",
          "مخاطب",
          "تاریخ",
          "مرحله",
          "کد",
          "ارسال",
          "هزینه",
          "ورود UTM",
          "کاربر یکتا با شناسه",
          "نتیجه",
          "نرخ تبدیل",
          "هزینه هر نتیجه",
        ],
        sms.filter(within).map((x) => {
          let r =
            x.code &&
            latest("utm")?.day >= x.d &&
            count(sms, (y) => y.code === x.code) === 1
              ? utm.filter(
                  (y) => y.code === x.code && y.d >= x.d && y.d <= stop,
                )
              : null;
          return [
            x.name,
            x.goal,
            x.target,
            fmt(x.d),
            x.stage,
            x.code || null,
            x.sent,
            x.cost,
            r?.length,
            r ? unique(r.map((y) => y.user)) : null,
            null,
            null,
            null,
          ];
        }),
      );
    html += note(
      "نتیجه و نرخ تبدیل به رویداد هدف معتبر نیاز دارند. کد مشترک بین چند ارسال تفکیک نمی‌شود.",
    );
    setTimeout(() => {
      if ($("#budget"))
        $("#budget").onclick = () =>
          dialog(
            "بودجه ماهانه",
            input(
              "بودجه اولیه به تومان",
              "initial",
              budget?.initial,
              "required",
            ) +
              (spent == null
                ? input("استفاده‌شده به تومان", "spent", budget?.spent)
                : ""),
            async (f) => {
              check(
                num(f.initial) != null && (!f.spent || num(f.spent) != null),
                "عدد نامعتبر است.",
              );
              await save({
                month,
                initial: num(f.initial),
                spent: num(f.spent),
              });
            },
          );
    });
  }
  if (page === 5)
    html += note("گزارش ماهانه پس از دریافت ساختار نظرسنجی آماده می‌شود.");
  $("section").innerHTML = html;
  const sec = $("section"),
    fig = $("section figure"),
    art = $("section article");
  if (fig && art) {
    const grid = document.createElement("div");
    grid.className = "grid";
    fig.before(grid);
    grid.append(fig, art);
  }
  if (
    (page === 0 && !latest("crm")) ||
    (page === 2 && !latest("opp", day)) ||
    (page === 3 && !opp) ||
    (page === 1 && bankState === "ready" && !banks().length) ||
    page === 5
  ) {
    sec.querySelectorAll("p, article").forEach((e) => e.remove());
    const copy = [
      [
        "گزارش ویزیت از اینجا شروع می‌شود",
        "از «به‌روزرسانی هفتگی» فایل CRM را انتخاب کنید تا نمودار مراحل و جدول عملکرد کارشناسان نمایش داده شود.",
      ],
      [
        "هنوز بانکی ثبت نشده",
        "مشخصات هر بانک را یک‌بار ثبت کنید. هر هفته می‌توانید کارشناسان آن را در به‌روزرسانی هفتگی مشخص کنید.",
      ],
      [
        "فهرستی برای این تاریخ موجود نیست",
        "تاریخ را تغییر دهید یا فهرست کامل فرصت‌ها را در به‌روزرسانی هفتگی وارد کنید.",
      ],
      [
        "هنوز فرصتی ثبت نشده",
        "برای نمایش گزارش، فهرست فرصت‌ها را در به‌روزرسانی هفتگی وارد کنید.",
      ],
      [],
      ["گزارش ماهانهٔ ارتباط", "در انتظار ساختار نظرسنجی داوطلبان و وندورها"],
    ][page];
    sec.insertAdjacentHTML(
      "beforeend",
      '<div class="empty"><svg aria-hidden="true" viewBox="0 0 150 110"><circle cx="76" cy="55" r="52" fill="#e1faf0" stroke="none"/><rect x="28" y="23" width="91" height="66" rx="9" fill="#fff" stroke="#243852" stroke-width="2.5"/><path d="M29 38H118" stroke="#243852"/><circle cx="39" cy="31" r="2" fill="#ff8340" stroke="none"/><path stroke="#00c586" stroke-width="10" d="M49 73V64M69 73V53M89 73V59"/><circle cx="115" cy="79" r="18" stroke="white" stroke-width="3" fill="#111625"/><path d="M115 87V72M109 78L115 72L121 78" stroke="#fff" stroke-width="2.5"/></svg><h2>' +
        copy[0] +
        "</h2><p>" +
        copy[1] +
        "</p></div>",
    );
  }

  if ($("#mode"))
    $("#mode").onchange = (e) => {
      mode = e.target.selectedIndex;
      end = day;
      render();
    };
  for (let el of document.querySelectorAll("section input"))
    el.onchange = () => {
      try {
        let d = date(el.value);
        if (el.name === "from") {
          day = d;
          end = Math.max(d, end);
        } else {
          check(d >= day, "پایان بازه پیش از شروع است.");
          end = d;
        }
        render();
      } catch (e) {
        alert(e.message);
      }
    };
  if ($("#newbank"))
    document.querySelectorAll("#newbank,[data-bank]").forEach(btn => btn.onclick = () => {
      const id = btn.dataset.bank, old = banks()[id];
      if (old?.legacy) {
        dialog("ویرایش بانک", ["نام بانک","تعداد مجموعه‌ها","نوع مجموعه‌ها","تاریخ دریافت","منبع","توضیحات"].map((t,i) => {
          const key=["name","total","type","received","source","notes"][i];
          return input(t,key,old[key]??"",i===5?"":"required");
        }).join(""),async bank => {
          bank.total=num(bank.total);date(bank.received);check(bank.total,"تعداد معتبر نیست.");
          bank.key=old.key;
          await save({edit:bank.key,value:bank});
        });
        return;
      }
      check(bankState === "ready", "ارتباط با پایگاه داده برقرار نیست.");
      dialog(old?"ویرایش بانک":"ثبت بانک",
        input("نام بانک","bank_name",old?.bank_name??"","required")+
        input("تعداد کل مجموعه‌ها","total_organizations",old?.total_organizations??"","required inputmode=numeric dir=ltr")+
        input("پیشرفت اولیه","baseline_visited",old?.baseline_visited??"0","required inputmode=numeric dir=ltr")+
        '<label>وضعیت فعلی<select name="bank_status">'+bankStatuses.map(st=>'<option '+(st===old?.bank_status?"selected":"")+'>'+st+'</option>').join("")+'</select></label>'+
        input("کارشناس مسئول","responsible_expert",old?.responsible_expert??"")+
        input("کلیدواژه CRM","crm_keyword",old?.crm_keyword??"","required")+
        input("توضیحات اختصاصی","notes",old?.notes??"")+
        passwordInput(true),
        async f => {
          const total=num(f.total_organizations), baseline=num(f.baseline_visited);
          check(total>0 && baseline!=null && baseline<=total, "تعداد کل و پیشرفت اولیه معتبر نیست.");
          check(f.crm_keyword.trim().endsWith("/"), "کلیدواژه باید به / ختم شود.");
          const bank={bank_id:old?.bank_id??null,bank_name:f.bank_name.trim(),total_organizations:total,baseline_visited:baseline,bank_status:f.bank_status,responsible_expert:f.responsible_expert.trim()||null,crm_keyword:f.crm_keyword.trim(),notes:f.notes.trim()||null};
          await bankRequest({action:"save-bank",bank,password:f.editorPassword});
          await refreshBanks();
          render();
        }
      );
    });

}
let req = indexedDB.open("pakar-weekly", 1);
req.onupgradeneeded = () => req.result.createObjectStore("log");
req.onsuccess = async () => {
  db = req.result;
  history = (await local()).map(unpack);
  rev = history.length;
  render();
  await refreshBanks();
};
req.onerror = () => { refreshBanks(); alert("ذخیره محلی در این مرورگر در دسترس نیست."); };
render();
