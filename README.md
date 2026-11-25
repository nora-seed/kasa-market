# Market Kasa — Fotoğraftan Fiyat Okuyan Akıllı Kasa PWA

Market raflarındaki fiyat etiketlerinin fotoğrafını çekip fiyatları otomatik okuyan, kasa fişi gibi toplayan ve bütçenizi canlı takip eden GitHub Pages uyumlu PWA uygulaması.

## Özellikler
- **Çift Motorlu Fiyat Okuma:**
  1. **Yerleşik OCR (Anahtarsız):** Kurulum gerektirmeden fotoğraftaki TL/kuruş fiyatlarını (`129,90`, `45.50 TL`, `₺89,95`) tarayıp aday fiyat butonları olarak sunar.
  2. **Gemini Vision Modu (Opsiyonel, %99 Doğruluk):** Ayarlar bölümüne ücretsiz Google AI Studio API anahtarınızı girerseniz ürün adını, indirimli güncel fiyatı ve tek fotoğraftaki birden fazla etiketi otomatik okuyup kasaya ekler. Anahtar yalnızca cihazınızda (`localStorage`) tutulur.
- **Canlı Kasa Ekranı & Bütçe Takibi:** Büyük dijital toplam, market seçimi (BİM, A101, ŞOK, Migros, CarrefourSA vb.), bütçe limiti uyarı çubuğu.
- **Tek Elle Kullanım:** Arka kamerayı doğrudan açan **Etiket Çek**, çoklu fotoğraf seçilebilen **Galeri** ve etiketsiz ürünler (manav/fırın) için **Hızlı Ekle**.
- **Gerçekçi Kasa Fişi & Geçmiş:** Termal fiş görünümü, WhatsApp/Mesaj paylaşımı ve aylık harcama geçmişi.

## GitHub Pages Kurulumu
1. `market-kasa-pwa.zip` dosyasını önce klasöre çıkarın (*unzip*).
2. GitHub'da yeni bir **Public** repo oluşturun (ör. `market-kasa`).
3. Çıkan **8 dosyayı** (`index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js`, `README.md`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`) doğrudan reponun ana dizinine yükleyin.
4. **Settings → Pages → Branch: `main` / `/ (root)` → Save** adımıyla yayınlayın.
5. iPhone Safari'de açıp **Paylaş → Ana Ekrana Ekle** diyerek markette tek dokunuşla kullanın.
