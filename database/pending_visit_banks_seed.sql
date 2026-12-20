-- PENDING REVIEW, NOT APPLIED TO SUPABASE.
-- Inspect existing schema and any previously saved bank data before executing.
-- No CRM data or past history will be overwritten.
BEGIN;
CREATE TABLE IF NOT EXISTS public.pakar_visit_banks (
 bank_id text PRIMARY KEY CHECK(bank_id ~ '^BNK-[0-9]{2,}$'),
 bank_name text NOT NULL,
 total_organizations integer NOT NULL CHECK(total_organizations >= 0),
 baseline_visited integer NOT NULL CHECK(baseline_visited >= 0 AND baseline_visited <= total_organizations),
 crm_keyword text NOT NULL UNIQUE,
 bank_status text NOT NULL,
 responsible_expert text,
 notes text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pakar_visit_banks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pakar_visit_banks FROM anon, authenticated;
INSERT INTO public.pakar_visit_banks
(bank_id,bank_name,total_organizations,baseline_visited,crm_keyword,bank_status,responsible_expert,notes)
VALUES
('BNK-01','اعتیاد',200,130,'اعتیاد/','فعال','خانم آشتیانی',NULL),
('BNK-02','شبکه ملی حامیان ایتام',71,44,'ایتام/','متوقف‌شده','خانم آشتیانی',NULL),
('BNK-03','تشکل‌های وزارت بهداشت',2571,0,'بهداشت/','شروع‌نشده',NULL,'تماس با ۱۰۰۰ مجموعه از مجموع ۲۵۷۱ مجموعه به رعد الغدیر برون‌سپاری شده؛ این مقدار به کل بانک اضافه نمی‌شود.'),
('BNK-04','گروه‌های جهادی',7060,394,'جهادی/','متوقف‌شده',NULL,NULL),
('BNK-05','خیر ایران ـ تهران',2272,750,'خیرایران/','فعال','خانم قربانی','اطلاعات سایت خیر ایران فقط مربوط به تهران است.'),
('BNK-06','سازمان‌های مردم‌نهاد (NGO)',2881,0,'ngo/','نیازمند اصلاح بانک',NULL,'شماره‌های تماس نیازمند اصلاح‌اند؛ هنوز ویزیت آغاز نشده است.')
ON CONFLICT(bank_id) DO NOTHING;
COMMIT;
-- DO NOT infer weekly progress from baseline_visited.
-- Verify: SELECT count(*),sum(total_organizations),sum(baseline_visited) FROM public.pakar_visit_banks;
