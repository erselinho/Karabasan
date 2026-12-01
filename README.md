# Karabasan

Karanlık bir ormanda fenerle sekiz sayfa toplama oyunu. Tek başına ya da arkadaşlarla oynanır. Arkadaşlar QR kodu okutarak, linke tıklayarak ya da 4 harfli oda kodunu girerek katılır; üyelik gerekmez.

- **Tek başına:** Sen, fenerin ve Karabasan.
- **Birlikte:** Herkes aynı takımdadır. Sekiz sayfanın hepsi bulununca kazanırsınız; herkes yakalanırsa Karabasan kazanır.
- **2 takım (sayfa yarışı):** Kırmızı ve Mavi takım aynı sekiz sayfa için yarışır, Karabasan herkesi avlar. Sayfalar bitince çok sayfası olan takım kazanır. Sayfalar eşitse hayatta kalanı çok olan takım kazanır. Bir takımın herkesi yakalanırsa öteki takım kazanır.

Ek paket gerekmez. Sunucu yalnızca Node.js (18 ya da üstü) ile çalışır.

## Dosyalar

| Dosya | Ne işe yarar |
|---|---|
| `server.js` | Oyun sunucusu: sayfayı yayınlar, `/ws` adresinde odaları yönetir |
| `index.html` | Menü, lobi ve oyun ekranı |
| `game.js` | 3D çizim, ses, kontroller, lobi ve QR kod |
| `sim.js` | Hem tarayıcının hem sunucunun kullandığı oyun kuralları: orman, Karabasan, puanlama |
| `package.json` | Render'ın uygulamayı tanıması için |

Bütün dosyalar aynı klasörde durur, alt klasör yoktur. Bu sayede telefondan da tek seferde GitHub'a yüklenebilir.

## Kendi bilgisayarında denemek

```bash
node server.js
```

Ardından tarayıcıda `http://localhost:3000` adresini aç. Aynı Wi-Fi ağındaki arkadaşların `http://BILGISAYARININ-IP-ADRESI:3000` adresinden katılabilir.

## Render'a yüklemek (ücretsiz)

1. **GitHub'a koy.** github.com'da yeni bir depo aç (ör. `karabasan`, Public). "uploading an existing file" bağlantısına ya da "Add file → Upload files"a bas, beş dosyayı (`index.html`, `game.js`, `sim.js`, `server.js`, `package.json`) seç ve "Commit changes"e bas.
2. **Render'da servis aç.** render.com'a GitHub hesabınla gir. **New → Web Service** seç ve az önce açtığın depoyu bağla.
3. **Ayarları gir:**
   - Language: **Node**
   - Build Command: `npm install`
   - Start Command: `node server.js`
   - Instance Type: **Free**
4. **Deploy'a bas.** Birkaç dakika içinde `https://karabasan-xxxx.onrender.com` gibi bir adres alırsın.
5. **Oyna.** Adresi aç, adını yaz ve **Oda kur**'a bas. Ekrana gelen QR kodu arkadaşların telefonla okutabilir. İstersen linki gönderebilir ya da 4 harfli kodu söyleyebilirsin.

## Bilmen gerekenler

- **Kart istenebilir.** Render ücretsiz plan için genelde kart istemez; bazı hesaplarda ek doğrulama için kart bilgisi isteyebilir.
- **Ücretsiz sunucu uyur.** Render'ın ücretsiz sürümü 15 dakika boyunca hiç trafik almazsa kapanır. Adresi ilk açan kişi sunucunun uyanmasını biraz bekler. Oyunu oynamadan birkaç dakika önce adresi açman yeterli.
- **Odalar kalıcı değil.** Sunucu yeniden başlarsa açık odalar kapanır; yeni oda kurmak yeterli.
- **Oda başına en fazla 16 kişi** girebilir. Odayı kuran kişi host'tur: modu seçer ve oyunu başlatır. Host ayrılırsa sıradaki oyuncu host olur.
- **Bağlantı koparsa** oyun 5 kez yeniden bağlanmayı dener ve oyuncu aynı odaya geri döner.

## Kontroller

| Tuş | Ne yapar |
|---|---|
| W A S D / oklar | Yürü (← → ile dönebilirsin) |
| Fare | Etrafına bak. Fare kilitlenmezse basılı tutup sürükle |
| Shift | Koş (nefesin yettiği kadar) |
| F | Feneri aç ya da kapat |
| E / sol tık / boşluk | Sayfayı al |
| Esc | Duraklat (tek başına oyunda) |
| Dokunmatik | Ekranın sol yarısıyla yürürsün, sağ yarısıyla bakarsın; Fener, Al ve Koş düğmeleri sağ alttadır |

## Telif notu

Oyunun adı, Karabasan karakteri, sayfa yazıları, görseller ve sesler bu proje için özgün olarak üretildi. Başka bir oyundan dosya, görsel, ses ya da metin kullanılmadı. Karabasan, Türk halk inanışlarındaki bir figürden esinlenir.
