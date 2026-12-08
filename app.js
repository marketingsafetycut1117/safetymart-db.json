class SafetyMartSystem {
  constructor() {
    this.db = null;
    this.mainTab = 'selector'; // 'selector' | 'compare'
    this.filterMode = 'industry'; // 'industry' | 'hazard'
    this.activeFilterId = 'auto';
    this.compareIds = ['martor-secunorm-500', 'martor-secumax-350', 'slice-10550'];
    this.rfqList = JSON.parse(localStorage.getItem('sm_rfq_v2') || '[]');
    this.init();
  }

  async init() {
    try {
      const res = await fetch('./safetymart-db.json?v=' + Date.now());
      this.db = await res.json();
      this.bindGlobalEvents();
      this.renderSelector();
      this.renderComparator();
      this.updateRFQBar();
    } catch (e) {
      document.getElementById('sm-root').innerHTML =
        '<div style="padding:30px; text-align:center; color:#dc2626;">ไม่สามารถโหลดฐานข้อมูลได้ กรุณารีเฟรชหน้าเว็บ</div>';
    }
  }

  bindGlobalEvents() {
    // สลับระบบหลัก: โปรแกรมช่วยเลือกสินค้า vs เปรียบเทียบสเปก
    document.querySelectorAll('.main-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.mainTab = btn.dataset.tab;
        document.querySelectorAll('.main-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === this.mainTab));
        document.getElementById('view-selector').style.display = this.mainTab === 'selector' ? 'block' : 'none';
        document.getElementById('view-compare').style.display = this.mainTab === 'compare' ? 'block' : 'none';
      });
    });

    // สลับโหมดย่อย: อุตสาหกรรม vs ความเสี่ยง
    document.getElementById('btn-mode-ind').addEventListener('click', () => this.switchFilterMode('industry'));
    document.getElementById('btn-mode-haz').addEventListener('click', () => this.switchFilterMode('hazard'));

    // ค้นหาสด
    document.getElementById('live-search').addEventListener('input', (e) => this.handleSearch(e.target.value));

    // Cross-reference select
    document.getElementById('xref-select').addEventListener('change', (e) => this.onCrossRefSelect(e.target.value));
    document.getElementById('btn-push-compare').addEventListener('click', () => this.pushCrossRefToTable());

    // RFQ Actions
    document.getElementById('btn-rfq-line').addEventListener('click', () => this.sendRFQLine());
    document.getElementById('btn-rfq-copy').addEventListener('click', () => this.copyRFQ());
    document.getElementById('btn-rfq-clear').addEventListener('click', () => this.clearRFQ());

    // Modal
    document.getElementById('modal-close').addEventListener('click', () => this.closeModal());
    document.getElementById('spec-modal').addEventListener('click', (e) => {
      if (e.target.id === 'spec-modal') this.closeModal();
    });
  }

  // ฟังก์ชันช่วยแสดงรูปจริง (หากไม่มีรูปหรือโหลดพลาด จะสลับเป็นไอคอนอัตโนมัติ)
  renderProductVisual(prod, maxHeightPx, iconFontSizePx) {
    if (prod.image && prod.image.trim() !== '') {
      return `<img src="${prod.image}" alt="${prod.name}" style="max-width:100%; max-height:${maxHeightPx}px; object-fit:contain; display:block; margin:0 auto;" onerror="this.outerHTML='<span style=\\'font-size:${iconFontSizePx}px;\\'>${prod.icon}</span>'">`;
    }
    return `<span style="font-size:${iconFontSizePx}px;">${prod.icon}</span>`;
  }

  switchFilterMode(mode) {
    this.filterMode = mode;
    this.activeFilterId = this.db.filters[mode][0].id;
    document.getElementById('btn-mode-ind').classList.toggle('active', mode === 'industry');
    document.getElementById('btn-mode-haz').classList.toggle('active', mode === 'hazard');
    document.getElementById('filter-heading').textContent =
      mode === 'industry' ? 'เลือกตามอุตสาหกรรม (8 กลุ่ม)' : 'เลือกตามความเสี่ยงหน้างาน (4 กลุ่ม)';
    this.renderSelector();
  }

  handleSearch(q) {
    const kw = q.toLowerCase().trim();
    if (!kw) return;

    // 1. ค้นหาในสินค้า
    const matchedProd = Object.values(this.db.products).find(p =>
      p.name.toLowerCase().includes(kw) || p.sku.toLowerCase().includes(kw) ||
      p.brand.toLowerCase().includes(kw) || p.std.toLowerCase().includes(kw)
    );
    if (matchedProd) {
      for (const mode of ['industry', 'hazard']) {
        const grp = this.db.filters[mode].find(g => g.productIds.includes(matchedProd.id));
        if (grp) {
          this.filterMode = mode;
          this.activeFilterId = grp.id;
          document.getElementById('btn-mode-ind').classList.toggle('active', mode === 'industry');
          document.getElementById('btn-mode-haz').classList.toggle('active', mode === 'hazard');
          this.renderSelector();
          return;
        }
      }
    }

    // 2. ค้นหาในกลุ่มอุตสาหกรรม/ความเสี่ยง
    for (const mode of ['industry', 'hazard']) {
      const grp = this.db.filters[mode].find(g => g.name.toLowerCase().includes(kw) || g.desc.toLowerCase().includes(kw));
      if (grp) {
        this.filterMode = mode;
        this.activeFilterId = grp.id;
        this.renderSelector();
        return;
      }
    }
  }

  renderSelector() {
    const list = this.db.filters[this.filterMode];
    const grid = document.getElementById('filter-grid');
    grid.innerHTML = list.map(item => `
      <button type="button" class="filter-btn ${item.id === this.activeFilterId ? 'active' : ''}" data-id="${item.id}">
        <span style="font-size:18px;">${item.icon}</span>
        <span>${item.name}</span>
      </button>
    `).join('');

    grid.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeFilterId = btn.dataset.id;
        this.renderSelector();
      });
    });

    const activeGroup = list.find(x => x.id === this.activeFilterId) || list[0];
    document.getElementById('res-title').textContent = activeGroup.name;
    document.getElementById('res-desc').textContent = activeGroup.desc;

    // หมวดหมู่สินค้าจริงจาก Sitemap
    document.getElementById('res-cats').innerHTML = activeGroup.catIds.map(cid => {
      const cat = this.db.categories[cid];
      return `
        <a href="${cat.url}" target="_top" class="cat-card">
          <span>${cat.icon} ${cat.name}</span>
          <span style="color:#1b7a43; font-weight:bold;">↗</span>
        </a>
      `;
    }).join('');

    // สินค้าแนะนำ
    const prodWrap = document.getElementById('res-prods');
    prodWrap.innerHTML = activeGroup.productIds.map(pid => {
      const p = this.db.products[pid];
      return `
        <div class="prod-card">
          <div>
            <div class="prod-thumb" style="padding:6px;">${this.renderProductVisual(p, 70, 34)}</div>
            <span class="std-tag">${p.std}</span>
            <h4 class="prod-name">${p.name}</h4>
            <p class="prod-sku">${p.brand} · ${p.sku}</p>
          </div>
          <div class="prod-actions">
            <button type="button" class="btn-spec" data-pid="${p.id}">ดูสเปก</button>
            <button type="button" class="btn-add-rfq" data-label="${p.brand} ${p.name} (${p.sku})">+ ขอราคา</button>
          </div>
        </div>
      `;
    }).join('');

    prodWrap.querySelectorAll('.btn-spec').forEach(b => b.addEventListener('click', () => this.openModal(b.dataset.pid)));
    prodWrap.querySelectorAll('.btn-add-rfq').forEach(b => b.addEventListener('click', () => this.addRFQ(b.dataset.label)));
  }

  /* ระบบเปรียบเทียบสเปกและเทียบเท่ารุ่น */
  renderComparator() {
    const sel = document.getElementById('xref-select');
    sel.innerHTML = `<option value="">-- เลือกอุปกรณ์เดิม หรือหน้างานที่ใช้อยู่ เพื่อหารุ่นเทียบเท่า --</option>` +
      this.db.crossRef.map((x, idx) => `<option value="${idx}">${x.oldItem}</option>`).join('');

    const chipWrap = document.getElementById('comp-chips');
    chipWrap.innerHTML = Object.values(this.db.products).map(p => {
      const active = this.compareIds.includes(p.id);
      return `
        <button type="button" class="chip-btn ${active ? 'selected' : ''}" data-pid="${p.id}">
          <span>${active ? '✓' : '+'}</span> <strong>${p.brand}</strong> ${p.name}
        </button>
      `;
    }).join('');

    chipWrap.querySelectorAll('.chip-btn').forEach(b => {
      b.addEventListener('click', () => {
        const pid = b.dataset.pid;
        if (this.compareIds.includes(pid)) {
          if (this.compareIds.length === 1) return;
          this.compareIds = this.compareIds.filter(id => id !== pid);
        } else {
          if (this.compareIds.length >= 3) {
            alert('เปรียบเทียบพร้อมกันได้สูงสุด 3 รุ่นครับ');
            return;
          }
          this.compareIds.push(pid);
        }
        this.renderComparator();
      });
    });

    const prods = this.compareIds.map(id => this.db.products[id]).filter(Boolean);
    const rows = [
      { label: 'ระบบความปลอดภัย', key: 'safetyLevel', bold: true },
      { label: 'กลไก / คุณสมบัติเด่น', key: 'mechanism' },
      { label: 'รายละเอียด / ขนาด', key: 'spec' },
      { label: 'มาตรฐานรับรอง', key: 'std', badge: true },
      { label: 'เหมาะสำหรับหน้างาน', key: 'bestFor' }
    ];

    document.getElementById('comp-table-wrap').innerHTML = `
      <table class="spec-table">
        <thead>
          <tr>
            <th class="row-label">หัวข้อเปรียบเทียบ</th>
            ${prods.map(p => `
              <th>
                <div style="height:64px; display:flex; align-items:center; justify-content:center; margin-bottom:6px;">
                  ${this.renderProductVisual(p, 60, 30)}
                </div>
                <div style="font-size:12px; color:#1b7a43; font-weight:800;">${p.brand}</div>
                <div style="font-size:15px; font-weight:800;">${p.name}</div>
                <div style="font-size:12px; color:#64748b; font-weight:400;">SKU: ${p.sku}</div>
              </th>
            `).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr>
              <td class="row-label">${r.label}</td>
              ${prods.map(p => {
                if (r.badge) return `<td><span class="std-tag">${p[r.key]}</span></td>`;
                if (r.bold) return `<td><strong style="color:#0d3b26;">${p[r.key]}</strong></td>`;
                return `<td>${p[r.key]}</td>`;
              }).join('')}
            </tr>
          `).join('')}
          <tr>
            <td class="row-label">ดำเนินการ</td>
            ${prods.map(p => {
              const cat = this.db.categories[p.catId];
              return `
                <td>
                  <div style="display:flex; flex-direction:column; gap:6px;">
                    <button type="button" class="btn-add-rfq comp-rfq" data-label="${p.brand} ${p.name} (${p.sku})">+ เพิ่มลงรายการขอราคา</button>
                    <a href="${cat.url}" target="_top" class="btn-spec" style="text-decoration:none; display:block;">ดูหมวดสินค้านี้ ↗</a>
                  </div>
                </td>
              `;
            }).join('')}
          </tr>
        </tbody>
      </table>
    `;

    document.querySelectorAll('.comp-rfq').forEach(b => b.addEventListener('click', () => this.addRFQ(b.dataset.label)));
  }

  onCrossRefSelect(idx) {
    const box = document.getElementById('xref-res-box');
    if (idx === '') { box.style.display = 'none'; return; }
    const item = this.db.crossRef[idx];
    const prod = this.db.products[item.recId];
    document.getElementById('xref-risk').textContent = item.risk;
    document.getElementById('xref-rec').textContent = `${prod.brand} ${prod.name} (${prod.sku}) — ${prod.std}`;
    box.style.display = 'flex';
  }

  pushCrossRefToTable() {
    const idx = document.getElementById('xref-select').value;
    if (idx === '') return;
    const recId = this.db.crossRef[idx].recId;
    if (!this.compareIds.includes(recId)) {
      if (this.compareIds.length >= 3) this.compareIds.shift();
      this.compareIds.push(recId);
      this.renderComparator();
    }
    document.getElementById('comp-table-wrap').scrollIntoView({ behavior: 'smooth' });
  }

  /* Modal แสดงรูปสินค้าจริงขนาดใหญ่ */
  openModal(pid) {
    const p = this.db.products[pid];
    const cat = this.db.categories[p.catId];
    document.getElementById('m-icon').innerHTML = this.renderProductVisual(p, 160, 56);
    document.getElementById('m-std').textContent = p.std;
    document.getElementById('m-title').textContent = p.name;
    document.getElementById('m-sku').textContent = `${p.brand} · รหัส ${p.sku}`;
    document.getElementById('m-details').innerHTML = `
      <li><strong>ระดับความปลอดภัย:</strong> ${p.safetyLevel}</li>
      <li><strong>กลไก/คุณสมบัติ:</strong> ${p.mechanism}</li>
      <li><strong>ข้อมูลจำเพาะ:</strong> ${p.spec}</li>
      <li><strong>เหมาะสำหรับ:</strong> ${p.bestFor}</li>
    `;
    document.getElementById('m-cat-link').href = cat.url;
    document.getElementById('m-cat-link').textContent = `ไปที่หมวด${cat.name} ↗`;
    document.getElementById('m-add-btn').onclick = () => {
      this.addRFQ(`${p.brand} ${p.name} (${p.sku})`);
      this.closeModal();
    };
    document.getElementById('spec-modal').classList.add('open');
  }

  closeModal() {
    document.getElementById('spec-modal').classList.remove('open');
  }

  addRFQ(label) {
    if (!this.rfqList.includes(label)) {
      this.rfqList.push(label);
      localStorage.setItem('sm_rfq_v2', JSON.stringify(this.rfqList));
      this.updateRFQBar();
    }
  }

  clearRFQ() {
    this.rfqList = [];
    localStorage.removeItem('sm_rfq_v2');
    this.updateRFQBar();
  }

  updateRFQBar() {
    const bar = document.getElementById('rfq-bar');
    document.getElementById('rfq-count').textContent = this.rfqList.length;
    document.getElementById('rfq-text').textContent = this.rfqList.join('  |  ');
    bar.classList.toggle('show', this.rfqList.length > 0);
  }

  getRFQText() {
    return 'สวัสดีครับ สนใจขอใบเสนอราคาสินค้า SafetyMart:\n- ' + this.rfqList.join('\n- ');
  }

  copyRFQ() {
    navigator.clipboard.writeText(this.getRFQText()).then(() => alert('คัดลอกรายการสินค้าเรียบร้อยแล้ว!'));
  }

  sendRFQLine() {
    const lineId = encodeURIComponent(this.db.siteMap.lineOaId || '@safetymart');
    window.open(`https://line.me/R/oaMessage/${lineId}/?${encodeURIComponent(this.getRFQText())}`, '_blank');
  }
}

document.addEventListener('DOMContentLoaded', () => new SafetyMartSystem());
