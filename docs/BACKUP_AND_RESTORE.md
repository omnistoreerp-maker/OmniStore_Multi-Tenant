# النسخ الاحتياطي والاسترجاع

```
cd backend
node scripts/backup-data.js backup --out /srv/omni-backups --keep 14
node scripts/backup-data.js verify --from /srv/omni-backups/backup-<time>
node scripts/backup-data.js restore --from /srv/omni-backups/backup-<time>        # معاينة فقط
node scripts/backup-data.js restore --from ... --apply --confirm-server-stopped   # والسيرفر متوقف
```
- `--data-dir` افتراضيه `DIGITRONICS_DATA_DIR` أو `backend/data`. تأكد أن `TOKEN_STORE_PATH` داخله، وإلا انسخ قاعدة التوكنات منفصلة.
- النسخة تحوي هاشات كلمات المرور وبيانات العملاء: احفظها بمكان خاص وانسخها خارج السيرفر.
- cron يومي مثلا: `0 3 * * * cd /path/backend && node scripts/backup-data.js backup --out /srv/omni-backups --keep 14`
- مع Docker: شغّل الأمر داخل الحاوية وخزّن `--out` في volume منفصل.
- جرّب الاسترجاع على نسخة اختبار مرة على الأقل قبل الاعتماد عليه.
