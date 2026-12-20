# Pakar Dashboard

The original V4 dashboard is published at the existing GitHub Pages address.

## Weekly bank reporting
Open «به‌روزرسانی هفتگی», select the report date, and enter only verified bank figures in «گزارش بانک‌های ویزیت». Leave unavailable values blank. Bank progress is calculated from confirmed unique organizations divided by the total, rather than automatically adding CRM calls to the baseline. The shared editor password is required for server-side updates; it is not included in this repository. Bank details can be changed using the existing «ویرایش بانک» form.

The bank records and weekly bank reports are stored in the existing Supabase project. All direct anonymous database writes remain blocked; the server function validates the shared editor password and input. Earlier bank values and edited weekly rows are archived. The other V4 reports retain their existing local/shared-folder storage and import logic; raw CRM spreadsheets are not made public. CRM keyword matching is not yet activated.

## Build
The root index.html is the deployable version. Source is under src/. To rebuild, run `npm ci` and `python3 build.py` in src/ with the licensed Anjoman font files supplied locally in the sibling font/ directory. The supplied font is embedded in the published dashboard; raw font files are not separately committed. Server source is a template, without the deployed password verifier; do not commit secrets. The non-destructive schema migration is in database/.

No new repository, URL, or Supabase project was created.
