# دليل النشر خطوة بخطوة

نفّذ بالترتيب. لا تنتقل لخطوة قبل نجاح التي قبلها. استبدل المسارات حسب سيرفرك.

## 0) اعرف طريقة التشغيل
```
docker compose ps        # Docker
pm2 ls                   # PM2
```

## 1) نسخة احتياطية (قبل أي شيء)
Docker:
```
docker compose exec backend sh -c 'mkdir -p /tmp/bk && node scripts/backup.js --dir data --out /tmp/bk'
docker compose cp backend:/tmp/bk ./omni-backups
```
> إن لم توجد `scripts/` داخل الحاوية القديمة، انسخ الـ volume: `docker compose cp backend:/app/data ./omni-data-copy`

PM2 (من داخل `backend`):
```
node scripts/backup.js --dir data --out /srv/omni-backups
```

## 2) سجّل الإصدار الحالي (للتراجع)
```
git rev-parse HEAD   # احفظ الناتج
```

## 3) انشر آخر main
```
git checkout main && git pull
# Docker
docker compose up -d --build
# PM2
cd backend && npm ci --omit=dev && pm2 restart digitronics-backend
cd ../marketplace && npm ci && npm run build
```

## 4) تحقق
```
curl -fsS http://127.0.0.1:3001/api/v1/health
docker compose logs --tail=80 backend      # أو: pm2 logs digitronics-backend --lines 80
```
اقرأ تحذيرات الإقلاع. ثم من المتصفح (Ctrl+F5): دخول، بيع، عميل جديد، تقرير.

## 5) التراجع
```
git checkout <الإصدار المحفوظ>
# ثم أعد خطوة 3 دون git pull
```
استرجاع البيانات (الخدمة متوقفة): `node scripts/restore.js --from <backup> --dir data --force`

## 6) بعد أيام من استقرار النشر
فعّل العزل حسب `docs/security/TENANT_ISOLATION_ROLLOUT.md` و`MEMBERSHIP_REQUIRED_ROLLOUT.md`، متغيرا واحدا كل مرة.

## كلمات السر
الحسابات الافتراضية القديمة كانت منشورة: غيّر أي حساب على السيرفر ما زال يستخدم إحداها.
