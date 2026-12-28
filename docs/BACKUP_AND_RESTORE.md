# النسخ الاحتياطي والاسترجاع

الأدوات المعتمدة في `backend/scripts` (المنطق في `scripts/lib/`). نفّذ من داخل `backend`.

```
# نسخة (الافتراضي: --dir data و --out backups)
node scripts/backup.js --dir data --out /srv/omni-backups

# تحقق من سلامة النسخة (SHA-256 وقواعد SQLite)
node scripts/verify.js /srv/omni-backups/<backup-dir>

# استرجاع (أوقف الخدمة أولا). --force للكتابة فوق الملفات الموجودة
node scripts/restore.js --from /srv/omni-backups/<backup-dir> --dir data --force

# تجربة استرجاع معزولة على مجلد مؤقت (لا تلمس قواعد الإنتاج)
node scripts/restore.js --from /srv/omni-backups/<backup-dir> --dir /tmp/restore-test --isolated

# المهمة المجدولة (cron): كل المسارات صريحة
node scripts/backupJob.js --data-dir <dataDir> --token-store <tokenStore.sqlite> \
  --challenge-store <challengeStore.sqlite> --out /srv/omni-backups --retain 14
```
- `--offhost-dir` و`--status-dir` متاحان في `backupJob.js` (راجع رأس الملف).
- النسخة تحتوي هاشات كلمات المرور وبيانات العملاء: احفظها في مكان خاص وانسخها خارج السيرفر.
- جرّب الاسترجاع المعزول مرة على الأقل قبل الاعتماد على النسخ.
