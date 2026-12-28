# Security Policy / سياسة الأمان

## الإبلاغ عن ثغرة / Reporting a vulnerability
**لا تفتح Issue عاما لأي ثغرة أمنية.** استخدم الإبلاغ الخاص من GitHub:
Security tab → **Report a vulnerability** (Private vulnerability reporting).

Please do **not** open a public issue for a security problem. Use GitHub's private
vulnerability reporting (Security tab → *Report a vulnerability*).

اذكر في البلاغ: الإصدار/الـ commit، خطوات إعادة الإنتاج، الأثر المتوقع، وأي بيانات تأكد أنها لا تتضمن أسرارا حقيقية.

## ما نعتبره ثغرة
- تجاوز المصادقة أو الصلاحيات.
- تسريب بيانات بين الشركات (tenants).
- حقن (SQL/NoSQL/Command/XSS) أو SSRF أو تنفيذ كود.
- كشف أسرار أو مفاتيح.
- ثغرات في المكتبات المنفَّذة وقت التشغيل.

## خارج النطاق
- هجمات حجب الخدمة الحجمية (volumetric DoS).
- الهندسة الاجتماعية، والهجمات الفيزيائية.
- نتائج فحص آلي بلا إثبات أثر.

## ما نتوقعه من الباحث
- لا تصل إلى بيانات حقيقية لعملاء، ولا تعدلها، ولا تحذفها.
- اختبر على بيئتك أو بحسابات اختبار فقط.
- امنحنا مهلة معقولة للإصلاح قبل الإفصاح العلني.

## الإعداد الآمن للنشر
راجع `DEPLOYMENT.md` و`docs/security/TENANT_ISOLATION_ROLLOUT.md`. الحد الأدنى للإنتاج:
`NODE_ENV=production`, `AUTH_REQUIRED=true`, أسرار `JWT_SECRET` و`JWT_REFRESH_SECRET` قوية ومستقلة (32 حرفا فأكثر)، و`CORS_ORIGINS` محددة، وتفعيل flags عزل الـ tenants.

## النسخ المدعومة
يُدعم فرع `main` فقط.
