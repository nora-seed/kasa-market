(function () {
  'use strict';

  const STORAGE_KEY = 'market_kasa_state_v1';

  const defaultState = {
    theme: 'dark',
    market: 'BİM',
    budget: 0,
    geminiApiKey: '',
    cart: [],
    history: []
  };

  let state = loadState();
  let currentView = 'kasa';
  let editingItemId = null;
  let tesseractLoaded = false;
  let scanQueue = [];
  let isScanning = false;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return Object.assign({}, defaultState);
      return Object.assign({}, defaultState, JSON.parse(raw));
    } catch (e) {
      return Object.assign({}, defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // If quota exceeded due to many thumbnails, trim oldest history thumbnails
      if (state.history.length > 0) {
        state.history.forEach((h) => h.items.forEach((i) => { delete i.thumb; }));
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (err) {}
      }
    }
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTL(num) {
    const val = Number(num) || 0;
    return '₺' + val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function parseTRPrice(str) {
    if (typeof str === 'number') return isFinite(str) ? Math.round(str * 100) / 100 : NaN;
    let s = String(str || '').trim().replace(/[₺TLtl\s]/g, '');
    if (!s) return NaN;
    // Handle both 1.250,90 and 129,90 and 129.90
    if (s.includes(',') && s.includes('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (s.includes(',')) {
      s = s.replace(',', '.');
    }
    const n = parseFloat(s);
    return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const btn = document.getElementById('theme-btn');
    if (btn) btn.textContent = state.theme === 'dark' ? '☀️' : '🌙';
  }

  function updateEngineBadge() {
    const badge = document.getElementById('engine-badge');
    if (!badge) return;
    badge.textContent = state.geminiApiKey
      ? '✨ Gemini Vision + Kasa Aktif'
      : '📷 Yerleşik OCR + Kasa';
  }

  function getCartTotals() {
    let total = 0;
    let totalQty = 0;
    state.cart.forEach((item) => {
      total += item.price * item.qty;
      totalQty += item.qty;
    });
    return { total: Math.round(total * 100) / 100, count: state.cart.length, totalQty };
  }

  function switchView(view) {
    currentView = view;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = document.getElementById('view-' + view);
    if (target) target.classList.add('active');
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === view);
    });
    renderCurrentView();
  }

  function renderCurrentView() {
    if (currentView === 'kasa') renderKasa();
    else if (currentView === 'fis') renderFis();
    else if (currentView === 'gecmis') renderGecmis();
  }

  /* ==================== KASA VIEW ==================== */
  function renderKasa() {
    const { total, count, totalQty } = getCartTotals();
    document.getElementById('reg-total').textContent = formatTL(total);
    document.getElementById('reg-count').innerHTML = `${count} çeşit<br/>${totalQty} adet`;
    document.getElementById('market-select').value = state.market;

    const bWrap = document.getElementById('budget-wrap');
    if (state.budget > 0) {
      bWrap.style.display = 'block';
      const pct = Math.min(100, Math.round((total / state.budget) * 100));
      const rem = state.budget - total;
      document.getElementById('budget-text').textContent = `Bütçe: ${formatTL(total)} / ${formatTL(state.budget)}`;
      document.getElementById('budget-rem').textContent = rem >= 0 ? `Kalan: ${formatTL(rem)}` : `Aşım: ${formatTL(Math.abs(rem))}`;
      const fill = document.getElementById('budget-fill');
      fill.style.width = pct + '%';
      fill.className = 'progress-fill' + (rem < 0 ? ' over' : pct >= 80 ? ' warn' : '');
    } else {
      bWrap.style.display = 'none';
    }

    const listEl = document.getElementById('cart-list');
    if (!state.cart.length) {
      listEl.innerHTML = `
        <div class="card" style="text-align:center;padding:30px 16px;">
          <div style="font-size:2.4rem;margin-bottom:8px;">🛒</div>
          <h3>Kasa Şu An Boş</h3>
          <p class="muted small">Alttaki <strong>📷 Etiket Çek</strong> butonuna basıp raftaki fiyat etiketinin fotoğrafını çekin; fiyat otomatik okunup kasaya eklensin.</p>
          <div style="margin-top:12px;">
            <span class="badge ${state.geminiApiKey ? 'badge-ok' : 'badge-info'}">
              ${state.geminiApiKey ? '✨ Gemini Vision Modu (Yüksek Doğruluk)' : '📷 Anahtarsız OCR Modu (Ayarlardan Gemini Eklenebilir)'}
            </span>
          </div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = state.cart.map((item) => `
      <div class="item-row" data-id="${item.id}">
        ${item.thumb
          ? `<img class="item-thumb" src="${item.thumb}" alt="${esc(item.name)}" data-zoom="${item.id}" />`
          : `<div class="item-thumb-placeholder">🏷️</div>`
        }
        <div class="item-info" data-edit="${item.id}" style="cursor:pointer;">
          <div class="item-name">${esc(item.name)}</div>
          <div class="item-unit">${formatTL(item.price)} / adet • <span style="color:var(--info);">Düzenle</span></div>
        </div>
        <div class="item-right">
          <div class="item-line-total">${formatTL(item.price * item.qty)}</div>
          <div class="stepper">
            <button class="step-btn" data-dec="${item.id}" aria-label="Azalt">−</button>
            <span class="step-qty">${item.qty}</span>
            <button class="step-btn" data-inc="${item.id}" aria-label="Artır">+</button>
          </div>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-inc]').forEach((b) => {
      b.addEventListener('click', () => {
        const it = state.cart.find((x) => x.id === b.dataset.inc);
        if (it) { it.qty += 1; saveState(); renderKasa(); }
      });
    });

    listEl.querySelectorAll('[data-dec]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = state.cart.findIndex((x) => x.id === b.dataset.dec);
        if (idx === -1) return;
        if (state.cart[idx].qty > 1) {
          state.cart[idx].qty -= 1;
        } else {
          state.cart.splice(idx, 1);
          showToast('Ürün kasadan çıkarıldı');
        }
        saveState();
        renderKasa();
      });
    });

    listEl.querySelectorAll('[data-edit]').forEach((el) => {
      el.addEventListener('click', () => openManualModal(el.dataset.edit));
    });

    listEl.querySelectorAll('[data-zoom]').forEach((img) => {
      img.addEventListener('click', () => {
        const it = state.cart.find((x) => x.id === img.dataset.zoom);
        if (it && it.thumb) {
          document.getElementById('zoom-img').src = it.thumb;
          document.getElementById('zoom-modal').classList.add('open');
        }
      });
    });
  }

  /* ==================== KASA FİŞİ VIEW ==================== */
  function buildReceiptText(market, dateStr, items, total) {
    let lines = [
      `=== ${market.toUpperCase()} KASA FİŞİ ===`,
      `Tarih: ${dateStr}`,
      '--------------------------------'
    ];
    items.forEach((it) => {
      const lineTot = formatTL(it.price * it.qty);
      lines.push(`${it.name} (${it.qty}x ${formatTL(it.price)}) -> ${lineTot}`);
    });
    lines.push('--------------------------------');
    lines.push(`GENEL TOPLAM: ${formatTL(total)}`);
    return lines.join('\n');
  }

  function renderFis() {
    const el = document.getElementById('view-fis');
    const { total, count, totalQty } = getCartTotals();

    if (!state.cart.length) {
      el.innerHTML = `<div class="card" style="text-align:center;padding:28px;"><p class="muted">Fiş oluşturmak için önce kasaya en az bir ürün ekleyin.</p></div>`;
      return;
    }

    const nowStr = new Date().toLocaleString('tr-TR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    el.innerHTML = `
      <div class="receipt-paper">
        <div class="receipt-center">
          <div style="font-size:1.15rem;font-weight:900;">${esc(state.market.toUpperCase())}</div>
          <div>MARKET KASA ÖN FİŞİ</div>
          <div style="font-size:0.75rem;color:#475569;margin-top:3px;">${esc(nowStr)}</div>
        </div>
        <hr class="receipt-hr" />
        ${state.cart.map((it) => `
          <div class="receipt-line">
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${esc(it.name)} ${it.qty > 1 ? `(${it.qty}x${formatTL(it.price)})` : ''}
            </span>
            <strong>${formatTL(it.price * it.qty)}</strong>
          </div>
        `).join('')}
        <hr class="receipt-hr" />
        <div class="receipt-line"><span>Çeşit / Toplam Adet</span><span>${count} / ${totalQty}</span></div>
        <div class="receipt-total-line"><span>TOPLAM</span><span>${formatTL(total)}</span></div>
        <hr class="receipt-hr" />
        <div class="receipt-center" style="font-size:0.74rem;color:#64748b;">
          Kasada sürpriz yaşamamak için hesaplandı.<br/>İyi alışverişler!
        </div>
      </div>

      <div class="card">
        <div class="btn-row" style="margin-top:0;justify-content:center;">
          <button class="btn btn-primary" id="save-receipt-btn">✅ Fişi Kaydet &amp; Kasayı Kapat</button>
          <button class="btn" id="share-receipt-btn">📤 Paylaş / Kopyala</button>
        </div>
      </div>
    `;

    document.getElementById('save-receipt-btn').addEventListener('click', () => {
      const receipt = {
        id: 'rec_' + Date.now(),
        market: state.market,
        date: new Date().toISOString(),
        total,
        totalQty,
        items: state.cart.map((it) => ({ name: it.name, price: it.price, qty: it.qty }))
      };
      state.history.unshift(receipt);
      state.cart = [];
      saveState();
      showToast('Fiş geçmişe kaydedildi, yeni kasa açıldı!');
      switchView('gecmis');
    });

    document.getElementById('share-receipt-btn').addEventListener('click', () => {
      const txt = buildReceiptText(state.market, nowStr, state.cart, total);
      if (navigator.share) {
        navigator.share({ title: `${state.market} Market Fişi`, text: txt }).catch(() => {});
      } else {
        navigator.clipboard.writeText(txt)
          .then(() => showToast('Fiş metni panoya kopyalandı!'))
          .catch(() => showToast('Kopyalanamadı'));
      }
    });
  }

  /* ==================== GEÇMİŞ VIEW ==================== */
  function renderGecmis() {
    const el = document.getElementById('view-gecmis');
    const now = new Date();
    const thisMonthTotal = state.history
      .filter((h) => {
        const d = new Date(h.date);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      })
      .reduce((acc, h) => acc + h.total, 0);

    if (!state.history.length) {
      el.innerHTML = `<div class="card" style="text-align:center;padding:28px;"><p class="muted">Henüz kaydedilmiş alışveriş fişiniz yok. Alışveriş bitince <strong>Kasa Fişi</strong> sekmesinden kaydedebilirsiniz.</p></div>`;
      return;
    }

    el.innerHTML = `
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div class="muted small">Bu Ayki Toplam Market Harcaması</div>
          <div style="font-size:1.55rem;font-weight:900;color:var(--accent);">${formatTL(thisMonthTotal)}</div>
        </div>
        <span class="badge badge-ok">${state.history.length} fiş</span>
      </div>
      ${state.history.map((h) => {
        const dStr = new Date(h.date).toLocaleString('tr-TR', {
          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });
        return `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <div>
                <strong>${esc(h.market)}</strong>
                <div class="muted small">${esc(dStr)} • ${h.totalQty} adet</div>
              </div>
              <div style="text-align:right;">
                <div style="font-size:1.15rem;font-weight:800;color:var(--accent);">${formatTL(h.total)}</div>
                <button class="btn btn-sm" data-del-hist="${h.id}" style="margin-top:4px;">🗑️ Sil</button>
              </div>
            </div>
            <div class="card-soft small">
              ${h.items.map((it) => `
                <div style="display:flex;justify-content:space-between;padding:2px 0;">
                  <span>${esc(it.name)} ${it.qty > 1 ? `(${it.qty}x)` : ''}</span>
                  <strong>${formatTL(it.price * it.qty)}</strong>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }).join('')}
    `;

    el.querySelectorAll('[data-del-hist]').forEach((b) => {
      b.addEventListener('click', () => {
        state.history = state.history.filter((x) => x.id !== b.dataset.delHist);
        saveState();
        renderGecmis();
        showToast('Fiş silindi');
      });
    });
  }

  /* ==================== IMAGE PROCESSING & OCR / GEMINI ==================== */
  function readImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          // 1. Thumbnail for localStorage (max 160px)
          const tCanvas = document.createElement('canvas');
          const tScale = Math.min(1, 160 / Math.max(img.width, img.height));
          tCanvas.width = Math.max(1, Math.round(img.width * tScale));
          tCanvas.height = Math.max(1, Math.round(img.height * tScale));
          tCanvas.getContext('2d').drawImage(img, 0, 0, tCanvas.width, tCanvas.height);
          const thumbDataUrl = tCanvas.toDataURL('image/jpeg', 0.65);

          // 2. Scan image (max 1100px)
          const sCanvas = document.createElement('canvas');
          const sScale = Math.min(1, 1100 / Math.max(img.width, img.height));
          sCanvas.width = Math.max(1, Math.round(img.width * sScale));
          sCanvas.height = Math.max(1, Math.round(img.height * sScale));
          const sCtx = sCanvas.getContext('2d');
          sCtx.drawImage(img, 0, 0, sCanvas.width, sCanvas.height);
          const scanDataUrl = sCanvas.toDataURL('image/jpeg', 0.82);

          // 3. High-contrast grayscale canvas for OCR
          const oCanvas = document.createElement('canvas');
          oCanvas.width = sCanvas.width;
          oCanvas.height = sCanvas.height;
          const oCtx = oCanvas.getContext('2d');
          oCtx.drawImage(sCanvas, 0, 0);
          const imgData = oCtx.getImageData(0, 0, oCanvas.width, oCanvas.height);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const c = Math.max(0, Math.min(255, (g - 128) * 1.45 + 128));
            d[i] = d[i + 1] = d[i + 2] = c;
          }
          oCtx.putImageData(imgData, 0, 0);
          const ocrDataUrl = oCanvas.toDataURL('image/png');

          resolve({ thumbDataUrl, scanDataUrl, ocrDataUrl });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function callGeminiVision(scanDataUrl) {
    const base64 = scanDataUrl.split(',')[1];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.geminiApiKey)}`;
    const prompt = `Bu Türkiye'deki bir market raf etiketi veya ürün fotoğrafıdır. Fotoğraftaki ürün adını ve güncel satış fiyatını (TL) çıkar.
Kurallar:
- İndirimli / kampanyalı yeni fiyat varsa indirimli güncel fiyatı al (üstü çizili eski fiyatı alma).
- Birim fiyat (kg/lt fiyatı) yerine paketin/ürünün kendi satış fiyatını al.
- Birden fazla etiket görünüyorsa hepsini listele.
- Sadece şu geçerli JSON formatında yanıt ver, başka hiçbir metin yazma:
{"items":[{"name":"Ürün Adı","price":129.90}]}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: 'image/jpeg', data: base64 } }
          ]
        }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) throw new Error('Gemini API hatası: ' + res.status);
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    if (!parsed || !Array.isArray(parsed.items)) throw new Error('Geçersiz JSON');
    return parsed.items
      .map((it) => ({
        name: String(it.name || 'Market Ürünü').trim(),
        price: parseTRPrice(it.price)
      }))
      .filter((it) => !isNaN(it.price) && it.price > 0);
  }

  function loadTesseract() {
    if (tesseractLoaded && window.Tesseract) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = () => { tesseractLoaded = true; resolve(); };
      s.onerror = () => reject(new Error('OCR kütüphanesi yüklenemedi (internet bağlantısı gerekli)'));
      document.head.appendChild(s);
    });
  }

  function extractPricesFromOCR(rawText) {
    // Clean dates (dd.mm.yyyy) and long barcodes (7+ digits)
    const cleaned = rawText
      .replace(/\b\d{2}[./-]\d{2}[./-]\d{2,4}\b/g, ' ')
      .replace(/\b\d{7,}\b/g, ' ');

    const candidates = [];
    // Match 129,90 or 1.249,90 or 49.95 or ₺ 75,00
    const decRegex = /(?:₺|TL)?\s*(\d{1,4}(?:\.\d{3})?[,.]\d{2})\s*(?:₺|TL)?/gi;
    let m;
    while ((m = decRegex.exec(cleaned)) !== null) {
      const val = parseTRPrice(m[1]);
      if (!isNaN(val) && val > 0.2 && val < 50000) {
        candidates.push(val);
      }
    }

    // Also match integer prices explicitly paired with TL / ₺ (e.g., 85 TL, ₺120)
    const intRegex = /(?:(?:₺|TL)\s*(\d{1,4})\b|\b(\d{1,4})\s*(?:₺|TL))/gi;
    while ((m = intRegex.exec(cleaned)) !== null) {
      const val = parseTRPrice(m[1] || m[2]);
      if (!isNaN(val) && val >= 1 && val < 50000) {
        candidates.push(val);
      }
    }

    // Deduplicate preserving order
    const unique = Array.from(new Set(candidates));

    // Guess a product name from longest alphabetic line
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ0-9\s%]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter((l) => l.length >= 4 && /[a-zA-ZçğıöşüÇĞİÖŞÜ]{3,}/.test(l) && !/^(KDV|YERLİ|ÜRETİM|BİRİM|FİYAT|TARİH|DEĞİŞİKLİK)/i.test(l));

    const guessedName = lines[0] ? lines[0].slice(0, 36) : '';
    return { prices: unique, guessedName };
  }

  async function processNextInQueue() {
    if (!scanQueue.length) {
      isScanning = false;
      return;
    }
    isScanning = true;
    const file = scanQueue.shift();
    const modal = document.getElementById('scan-modal');
    const body = document.getElementById('scan-body');
    const title = document.getElementById('scan-modal-title');
    modal.classList.add('open');

    try {
      title.textContent = scanQueue.length
        ? `📷 Fiyat Okunuyor (+${scanQueue.length} foto sırada)`
        : '📷 Fiyat Okunuyor...';
      body.innerHTML = `<div class="spinner"></div><p class="muted small" style="text-align:center;">Fotoğraf hazırlanıyor...</p>`;

      const { thumbDataUrl, scanDataUrl, ocrDataUrl } = await readImageFile(file);

      if (state.geminiApiKey) {
        body.innerHTML = `
          <img class="scan-preview" src="${scanDataUrl}" alt="Önizleme" />
          <div class="spinner"></div>
          <p class="muted small" style="text-align:center;">✨ Gemini Vision etiketi okuyor...</p>
        `;
        try {
          const items = await callGeminiVision(scanDataUrl);
          if (items.length > 0) {
            renderGeminiConfirm(items, scanDataUrl, thumbDataUrl);
            return;
          }
        } catch (err) {
          showToast('Gemini okuma başarısız, OCR deneniyor...');
        }
      }

      // Fallback / Default: Built-in Tesseract.js OCR
      body.innerHTML = `
        <img class="scan-preview" src="${scanDataUrl}" alt="Önizleme" />
        <div class="spinner"></div>
        <p class="muted small" style="text-align:center;" id="ocr-prog">📷 Etiketteki fiyat taranıyor...</p>
      `;

      await loadTesseract();
      const result = await window.Tesseract.recognize(ocrDataUrl, 'tur+eng', {
        logger: (info) => {
          const p = document.getElementById('ocr-prog');
          if (p && info.status === 'recognizing text') {
            p.textContent = `📷 Fiyat okunuyor... %${Math.round(info.progress * 100)}`;
          }
        }
      });

      const { prices, guessedName } = extractPricesFromOCR(result.data.text || '');
      renderOCRConfirm(prices, guessedName, scanDataUrl, thumbDataUrl);

    } catch (err) {
      body.innerHTML = `
        <p class="muted">Fotoğraf okunurken bir sorun oluştu: ${esc(err.message)}</p>
        <div class="btn-row">
          <button class="btn btn-primary" id="err-manual">⌨️ Fiyatı Elle Gir</button>
        </div>
      `;
      document.getElementById('err-manual').addEventListener('click', () => {
        modal.classList.remove('open');
        openManualModal(null);
      });
    }
  }

  function renderGeminiConfirm(items, scanDataUrl, thumbDataUrl) {
    const body = document.getElementById('scan-body');
    document.getElementById('scan-modal-title').textContent = `✨ ${items.length} Etiket Okundu`;

    body.innerHTML = `
      <img class="scan-preview" src="${scanDataUrl}" alt="Etiket" />
      <div id="gem-items">
        ${items.map((it, idx) => `
          <div class="card-soft" style="margin-bottom:8px;">
            <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:8px;">
              <div>
                <label class="field-lbl" style="margin-top:0;">Ürün Adı</label>
                <input type="text" data-gname="${idx}" value="${esc(it.name)}" />
              </div>
              <div>
                <label class="field-lbl" style="margin-top:0;">Fiyat (₺)</label>
                <input type="text" inputmode="decimal" data-gprice="${idx}" value="${it.price.toFixed(2).replace('.', ',')}" />
              </div>
            </div>
          </div>
        `).join('')}
      </div>
      <div class="btn-row" style="justify-content:flex-end;">
        <button class="btn" id="scan-skip">İptal</button>
        <button class="btn btn-primary" id="gem-add-all">✓ Kasaya Ekle (${items.length})</button>
      </div>
    `;

    document.getElementById('scan-skip').addEventListener('click', closeScanAndNext);
    document.getElementById('gem-add-all').addEventListener('click', () => {
      let added = 0;
      items.forEach((_, idx) => {
        const name = body.querySelector(`[data-gname="${idx}"]`).value.trim() || `Ürün #${state.cart.length + 1}`;
        const price = parseTRPrice(body.querySelector(`[data-gprice="${idx}"]`).value);
        if (!isNaN(price) && price > 0) {
          addCartItem(name, price, 1, thumbDataUrl);
          added++;
        }
      });
      if (added) showToast(`${added} ürün kasaya eklendi!`);
      closeScanAndNext();
    });
  }

  function renderOCRConfirm(prices, guessedName, scanDataUrl, thumbDataUrl) {
    const body = document.getElementById('scan-body');
    document.getElementById('scan-modal-title').textContent = prices.length ? '✓ Fiyat Yakalandı' : '⚠️ Fiyatı Onayla / Gir';
    const initialPrice = prices.length ? prices[0].toFixed(2).replace('.', ',') : '';

    body.innerHTML = `
      <img class="scan-preview" src="${scanDataUrl}" alt="Etiket" />
      ${prices.length ? `
        <div class="small muted">Okunan fiyat adayları (seçmek için dokun):</div>
        <div class="chip-row">
          ${prices.slice(0, 6).map((p) => `<button class="chip" data-cand="${p.toFixed(2).replace('.', ',')}">${formatTL(p)}</button>`).join('')}
        </div>
      ` : `<p class="small" style="color:var(--warn);">Otomatik fiyat net okunamadı; fotoğrafı yukarıdan bakarak fiyatı yazabilirsiniz.</p>`}

      <label class="field-lbl" for="s-name">Ürün Adı</label>
      <input type="text" id="s-name" value="${esc(guessedName)}" placeholder="Örn: Çay 1kg, Süt..." />

      <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:10px;">
        <div>
          <label class="field-lbl" for="s-price">Birim Fiyat (₺)</label>
          <input type="text" inputmode="decimal" id="s-price" value="${initialPrice}" placeholder="Örn: 89,90" />
        </div>
        <div>
          <label class="field-lbl" for="s-qty">Adet</label>
          <input type="number" id="s-qty" min="1" value="1" />
        </div>
      </div>

      <div class="btn-row" style="justify-content:flex-end;margin-top:14px;">
        <button class="btn" id="scan-skip">İptal</button>
        <button class="btn btn-primary" id="ocr-add-btn">✓ Kasaya Ekle</button>
      </div>
    `;

    body.querySelectorAll('[data-cand]').forEach((c) => {
      c.addEventListener('click', () => {
        document.getElementById('s-price').value = c.dataset.cand;
      });
    });

    document.getElementById('scan-skip').addEventListener('click', closeScanAndNext);
    document.getElementById('ocr-add-btn').addEventListener('click', () => {
      const price = parseTRPrice(document.getElementById('s-price').value);
      if (isNaN(price) || price <= 0) {
        showToast('Lütfen geçerli bir fiyat girin (ör. 49,90)');
        document.getElementById('s-price').focus();
        return;
      }
      const name = document.getElementById('s-name').value.trim() || `Ürün #${state.cart.length + 1}`;
      const qty = Math.max(1, parseInt(document.getElementById('s-qty').value, 10) || 1);
      addCartItem(name, price, qty, thumbDataUrl);
      showToast(`${formatTL(price * qty)} kasaya eklendi!`);
      closeScanAndNext();
    });
  }

  function closeScanAndNext() {
    document.getElementById('scan-modal').classList.remove('open');
    if (scanQueue.length > 0) {
      setTimeout(processNextInQueue, 180);
    } else {
      isScanning = false;
    }
  }

  function addCartItem(name, price, qty, thumb) {
    state.cart.unshift({
      id: 'it_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name,
      price,
      qty,
      thumb: thumb || ''
    });
    saveState();
    switchView('kasa');
  }

  /* ==================== MANUAL / EDIT MODAL ==================== */
  function openManualModal(editId) {
    editingItemId = editId || null;
    const modal = document.getElementById('manual-modal');
    const title = document.getElementById('manual-title');
    const saveBtn = document.getElementById('save-manual');
    const nameIn = document.getElementById('m-name');
    const priceIn = document.getElementById('m-price');
    const qtyIn = document.getElementById('m-qty');

    if (editingItemId) {
      const it = state.cart.find((x) => x.id === editingItemId);
      if (!it) return;
      title.textContent = '✏️ Ürünü Düzenle';
      saveBtn.textContent = '✓ Güncelle';
      nameIn.value = it.name;
      priceIn.value = it.price.toFixed(2).replace('.', ',');
      qtyIn.value = it.qty;
    } else {
      title.textContent = '⌨️ Kasaya Hızlı Ekle';
      saveBtn.textContent = '✓ Kasaya Ekle';
      nameIn.value = '';
      priceIn.value = '';
      qtyIn.value = '1';
    }
    modal.classList.add('open');
    setTimeout(() => priceIn.focus(), 100);
  }

  /* ==================== INIT ==================== */
  function init() {
    applyTheme();
    updateEngineBadge();

    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.addEventListener('click', () => switchView(b.dataset.view));
    });

    document.getElementById('market-select').addEventListener('change', (e) => {
      state.market = e.target.value;
      saveState();
    });

    document.getElementById('theme-btn').addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      saveState();
    });

    // Camera & Gallery triggers
    const camIn = document.getElementById('camera-input');
    const galIn = document.getElementById('gallery-input');

    document.getElementById('btn-camera').addEventListener('click', () => {
      camIn.value = '';
      camIn.click();
    });

    document.getElementById('btn-gallery').addEventListener('click', () => {
      galIn.value = '';
      galIn.click();
    });

    function handleFiles(fileList) {
      if (!fileList || !fileList.length) return;
      Array.from(fileList).forEach((f) => scanQueue.push(f));
      if (!isScanning) processNextInQueue();
    }

    camIn.addEventListener('change', (e) => handleFiles(e.target.files));
    galIn.addEventListener('change', (e) => handleFiles(e.target.files));

    document.getElementById('close-scan').addEventListener('click', () => {
      scanQueue = [];
      isScanning = false;
      document.getElementById('scan-modal').classList.remove('open');
    });

    // Manual Modal
    document.getElementById('btn-manual').addEventListener('click', () => openManualModal(null));
    document.getElementById('close-manual').addEventListener('click', () => document.getElementById('manual-modal').classList.remove('open'));
    document.getElementById('cancel-manual').addEventListener('click', () => document.getElementById('manual-modal').classList.remove('open'));
    document.getElementById('save-manual').addEventListener('click', () => {
      const price = parseTRPrice(document.getElementById('m-price').value);
      if (isNaN(price) || price <= 0) {
        showToast('Geçerli bir fiyat girin (ör. 45,50)');
        return;
      }
      const name = document.getElementById('m-name').value.trim() || `Ürün #${state.cart.length + 1}`;
      const qty = Math.max(1, parseInt(document.getElementById('m-qty').value, 10) || 1);

      if (editingItemId) {
        const it = state.cart.find((x) => x.id === editingItemId);
        if (it) { it.name = name; it.price = price; it.qty = qty; }
        saveState();
        renderKasa();
        showToast('Ürün güncellendi');
      } else {
        addCartItem(name, price, qty, '');
        showToast(`${formatTL(price * qty)} kasaya eklendi!`);
      }
      document.getElementById('manual-modal').classList.remove('open');
    });

    // Zoom Modal
    document.getElementById('close-zoom').addEventListener('click', () => document.getElementById('zoom-modal').classList.remove('open'));
    document.getElementById('zoom-modal').addEventListener('click', (e) => {
      if (e.target.id === 'zoom-modal') e.target.classList.remove('open');
    });

    // Settings Modal
    const setModal = document.getElementById('settings-modal');
    document.getElementById('settings-btn').addEventListener('click', () => {
      document.getElementById('api-key-input').value = state.geminiApiKey || '';
      document.getElementById('budget-input').value = state.budget || 0;
      setModal.classList.add('open');
    });
    document.getElementById('close-settings').addEventListener('click', () => setModal.classList.remove('open'));
    setModal.addEventListener('click', (e) => { if (e.target === setModal) setModal.classList.remove('open'); });

    document.getElementById('save-settings').addEventListener('click', () => {
      state.geminiApiKey = document.getElementById('api-key-input').value.trim();
      state.budget = Math.max(0, Number(document.getElementById('budget-input').value) || 0);
      saveState();
      updateEngineBadge();
      renderCurrentView();
      setModal.classList.remove('open');
      showToast('Ayarlar kaydedildi');
    });

    document.getElementById('clear-cart-btn').addEventListener('click', () => {
      if (!state.cart.length) return;
      if (!confirm('Sepetteki tüm ürünler silinsin mi?')) return;
      state.cart = [];
      saveState();
      renderCurrentView();
      setModal.classList.remove('open');
      showToast('Sepet temizlendi');
    });

    document.getElementById('export-btn').addEventListener('click', () => {
      const safeCopy = Object.assign({}, state, { geminiApiKey: '' });
      const blob = new Blob([JSON.stringify(safeCopy, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'market-kasa-yedek.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Yedek indirildi (API anahtarı hariç)');
    });

    document.getElementById('import-input').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imp = JSON.parse(reader.result);
          const keepKey = state.geminiApiKey;
          state = Object.assign({}, defaultState, imp, { geminiApiKey: keepKey });
          saveState();
          applyTheme();
          renderCurrentView();
          showToast('Yedek geri yüklendi');
        } catch (err) {
          showToast('Geçersiz yedek dosyası');
        }
      };
      reader.readAsText(file);
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    renderKasa();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
