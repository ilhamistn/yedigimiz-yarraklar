# Yediğimiz Yarraklar + Escape from EPSA

Tarayıcıda oynanan iki oyun. Frontend GitHub Pages, backend Cloudflare Workers + D1.

- Ana oyun: `https://ilhamistn.github.io/yedigimiz-yarraklar/`
- Escape from EPSA: `https://ilhamistn.github.io/yedigimiz-yarraklar/epsa.html`

## Kurulum (yeni bir D1 veritabanı için)

```bash
cd worker
wrangler d1 create yedigimiz-yarraklar-db
# çıkan database_id değerini wrangler.jsonc içine yazın
wrangler d1 execute yedigimiz-yarraklar-db --remote --file=schema.sql
wrangler deploy
```

`schema.sql` tüm tabloları (users, sessions) ve varsayılanları oluşturur. Migration'lar elle uygulanır; `wrangler.jsonc` dosyası otomatik şema oluşturmaz.

İlk admin için SQL:

```sql
UPDATE users SET is_admin = 1, approved = 1 WHERE username = 'admin';
```

## Sürüm güncelleme

`version.json` içindeki numarayı artırın; istemciler sayfayı otomatik yeniler.
