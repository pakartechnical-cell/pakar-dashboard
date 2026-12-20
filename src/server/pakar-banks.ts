// Password verification is server-side; replace EDIT_DIGEST at deploy time.
// No secret API key or password belongs in this source or in GitHub.
const digest = "__EDIT_DIGEST__";
const origin = "https://pakartechnical-cell.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "content-type, apikey, authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });
const dbUrl = Deno.env.get("SUPABASE_URL");
const dbKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const allowedStatuses = ["فعال", "متوقف‌شده", "شروع‌نشده", "نیازمند اصلاح بانک"];
const bankFields = "bank_id,bank_name,total_organizations,baseline_visited,crm_keyword,bank_status,responsible_expert,notes";
const reportFields = "bank_id,week_start_jdn,weekly_unique,confirmed_cumulative,weekly_success,cumulative_success,updated_at";
const integer = (x: unknown, min: number, max: number) => typeof x === "number" && Number.isSafeInteger(x) && x >= min && x <= max;
const pct = (x: unknown) => x === null || (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 100);
const string = (x: unknown, max: number) => typeof x === "string" && x.trim().length > 0 && x.length <= max;
async function authorized(password: unknown) {
  if (typeof password !== "string" || password.length > 128 || password.length < 20 || !/^[0-9a-f]{64}$/.test(digest)) return false;
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password)));
  const hash = [...bytes].map(x => x.toString(16).padStart(2, "0")).join("");
  let result = 0;
  for (let i=0; i<64; i++) result |= hash.charCodeAt(i) ^ digest.charCodeAt(i);
  return result === 0;
}
async function rest(path: string, method = "GET", data?: unknown, prefer?: string) {
  if (!dbUrl || !dbKey) throw Error("Database configuration missing");
  const h: Record<string,string> = { apikey: dbKey, Authorization: "Bearer " + dbKey, "Content-Type": "application/json" };
  if (prefer) h.Prefer = prefer;
  const response = await fetch(dbUrl + "/rest/v1/" + path, { method, headers: h, ...(data === undefined ? {} : {body:JSON.stringify(data)}) });
  if (!response.ok) throw Error("Database operation failed: " + response.status);
  return response.status === 204 ? null : await response.json();
}
async function getBanks() {
  return await rest("pakar_visit_banks?select=" + bankFields + "&order=bank_id");
}
async function getReports() {
  const all = [];
  for (let offset=0;;offset+=500) {
    const page=await rest("pakar_bank_weekly?select="+reportFields+"&order=week_start_jdn.desc,bank_id.asc&limit=500&offset="+offset);
    all.push(...page);
    if (page.length<500) break;
  }
  return all;
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, {headers, status:204});
  if (req.headers.get("origin") && req.headers.get("origin") !== origin) return json({error:"Origin not allowed"},403);
  try {
    if (req.method === "GET") {
      const [banks,reports] = await Promise.all([getBanks(),getReports()]);
      return json({banks,reports});
    }
    if (req.method !== "POST") return json({error:"Method not allowed"},405);
    const length = Number(req.headers.get("content-length")||"0");
    if (length > 32000) return json({error:"Request too large"},413);
    const raw = await req.text();
    if (raw.length > 32000) return json({error:"Request too large"},413);
    let b;
    try { b=JSON.parse(raw); } catch { return json({error:"Invalid request"},400); }
    if (!b || !await authorized(b.password)) return json({error:"رمز ویرایش صحیح نیست."},401);
    if (b.action === "verify") return json({ok:true});
    const banks = await getBanks();
    if (b.action === "save-bank") {
      const d = b.bank;
      if (!d || !string(d.bank_name,150) || !integer(d.total_organizations,1,10000000) || !integer(d.baseline_visited,0,d.total_organizations) || !string(d.crm_keyword,50) || !d.crm_keyword.endsWith("/") || !allowedStatuses.includes(d.bank_status) || (d.responsible_expert!==null && !string(d.responsible_expert,100)) || (d.notes!==null && !string(d.notes,2000))) return json({error:"اطلاعات بانک معتبر نیست."},400);
      const old = banks.find((x: any)=>x.bank_id===d.bank_id);
      if (d.bank_id && !old) return json({error:"بانک پیدا نشد."},404);
      if (banks.some((x:any)=>x.bank_id!==d.bank_id && (x.bank_name===d.bank_name.trim() || x.crm_keyword.toLowerCase()===d.crm_keyword.trim().toLowerCase()))) return json({error:"نام یا کلیدواژه بانک تکراری است."},409);
      const conflicts = old ? await rest("pakar_bank_weekly?select=confirmed_cumulative,weekly_unique&bank_id=eq."+encodeURIComponent(d.bank_id)+"&or=(confirmed_cumulative.gt."+d.total_organizations+",weekly_unique.gt."+d.total_organizations+")&limit=1") : [];
      if (conflicts.length) return json({error:"تعداد کل از گزارش ثبت‌شده کمتر است."},409);
      const next = "BNK-" + String(Math.max(0,...banks.map((x:any)=>Number(x.bank_id.split("-")[1])))+1).padStart(2,"0");
      const data = {bank_name:d.bank_name.trim(),total_organizations:d.total_organizations,baseline_visited:d.baseline_visited,crm_keyword:d.crm_keyword.trim(),bank_status:d.bank_status,responsible_expert:d.responsible_expert?.trim()||null,notes:d.notes?.trim()||null};
      const saved = old ? await rest("pakar_visit_banks?bank_id=eq."+encodeURIComponent(d.bank_id),"PATCH",data,"return=representation") : await rest("pakar_visit_banks","POST",{...data,bank_id:next},"return=representation");
      return json({saved});
    }
    if (b.action === "save-reports") {
      if (!Array.isArray(b.rows) || b.rows.length<1 || b.rows.length>150) return json({error:"گزارش معتبر نیست."},400);
      const seen = new Set();
      const rows = [];
      for (const r of b.rows) {
        const bank = banks.find((x:any)=>x.bank_id===r.bank_id);
        if (!bank || !integer(r.week_start_jdn,2400000,2800000) || (r.week_start_jdn+2)%7!==0 || seen.has(r.bank_id+":"+r.week_start_jdn) || ![r.weekly_unique,r.confirmed_cumulative].every(x=>x===null||integer(x,0,bank.total_organizations)) || !pct(r.weekly_success) || !pct(r.cumulative_success)) return json({error:"تعداد یا نرخ گزارش معتبر نیست."},400);
        seen.add(r.bank_id+":"+r.week_start_jdn);
        rows.push({bank_id:r.bank_id,week_start_jdn:r.week_start_jdn,weekly_unique:r.weekly_unique,confirmed_cumulative:r.confirmed_cumulative,weekly_success:r.weekly_success,cumulative_success:r.cumulative_success,updated_at:new Date().toISOString()});
      }
      const saved=await rest("pakar_bank_weekly?on_conflict=bank_id,week_start_jdn","POST",rows,"resolution=merge-duplicates,return=representation");
      return json({saved});
    }
    return json({error:"Unknown action"},400);
  } catch {
    return json({error:"خطا در اتصال یا ثبت در پایگاه داده. دوباره تلاش کنید."},500);
  }
});
