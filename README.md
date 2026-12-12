# العنابي للعطور — el3nabbe-store

React + Vite + Tailwind، منشور على Vercel ومربوط بـ Supabase.

- بيانات العطور والأسعار والعروض: `src/data.js` (غيّر `OFFER_ENDS` لتاريخ نهاية العرض؛ القسم بيختفي لوحده بعده).
- الصور: `public/img/` (الزجاجات في `public/img/bottles/<slug>.webp`).
- متغيرات Vercel المطلوبة: `VITE_SUPABASE_URL` و `VITE_SUPABASE_ANON_KEY`.
- جداول Supabase المستخدمة: `profiles`, `orders`, `points_ledger`, `site_visits`.
- `npm run build` بيعمل `public/sitemap.xml` تلقائيًا.
- حماية النقاط والأسعار: شغّل `supabase/secure-orders.sql` مرة واحدة من Supabase SQL Editor.
- التتبع (اختياري): ضيف `VITE_META_PIXEL_ID` و/أو `VITE_GA_ID` في متغيرات Vercel وأعد النشر.
