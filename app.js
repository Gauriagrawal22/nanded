/**
 * Main controller for Offline Quotation Maker.
 * Supports Saved Bills, Reusable Item List, Reusable Debtor List,
 * searchable dropdowns/autocomplete, and offline Backup/Restore.
 */
(function (global) {
  const QApp = (global.QApp = global.QApp || {});
  const {
    deleteMasterDebtor,
    deleteMasterItem,
    deletePayment,
    deleteQuotation,
    exportBackupData,
    findDebtorByName,
    getAppSnapshot,
    getDebtorById,
    getItemById,
    getQuotationById,
    inspectBackupData,
    previewNextInvoiceNumber,
    restoreBackupData,
    saveMasterDebtor,
    saveMasterItem,
    savePayment,
    saveQuotation,
    saveShopName,
    syncItemsFromQuotation
  } = QApp.db;
  const {
    downloadPaymentReceiptPDF,
    downloadQuotationPDF,
    sharePaymentReceiptPDF
  } = QApp.pdf;
  const {
    calculateTotals,
    computeBillPaymentSummary,
    formatDateDisplay,
    formatINR,
    formatNumber,
    formatQtyWithUnit,
    normalizeNameKey,
    round2,
    todayISO
  } = QApp.utils;

  const state = {
    shopName: '',
    quotations: [],
    masterItems: [],
    masterDebtors: [],
    payments: [],
    editingId: null,
    draftInvoiceNo: 'INV-0001',
    draftDate: todayISO(),
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    notes: '',
    items: [{ name: '', qty: 1, unit: '', rate: '' }],
    searchQuery: '',
    billStatusFilter: 'all',
    itemSearchQuery: '',
    debtorSearchQuery: '',
    editingMasterItemId: null,
    editingMasterDebtorId: null,
    paymentBillId: null,
    editingPaymentId: null,
    paymentMaxAllowed: 0,
    historyBillId: null,
    lastReceiptParams: null,
    isSavingPayment: false,
    previewVisibleOnMobile: true
  };

  const views = {
    home: document.getElementById('view-home'),
    editor: document.getElementById('view-editor'),
    bills: document.getElementById('view-bills'),
    items: document.getElementById('view-items'),
    debtors: document.getElementById('view-debtors'),
    backup: document.getElementById('view-backup')
  };

  const els = {
    headerShopName: document.getElementById('header-shop-name'),
    shopSetupBanner: document.getElementById('shop-setup-banner'),
    savedCountBadge: document.getElementById('saved-count-badge'),
    itemsCountBadge: document.getElementById('items-count-badge'),
    debtorsCountBadge: document.getElementById('debtors-count-badge'),
    offlinePill: document.getElementById('offline-pill'),
    btnInstallApp: document.getElementById('btn-install-app'),

    editorHeading: document.getElementById('editor-heading'),
    editorInvoiceBadge: document.getElementById('editor-invoice-badge'),
    inputInvoiceNo: document.getElementById('input-invoice-no'),
    inputDate: document.getElementById('input-date'),
    inputCustomerName: document.getElementById('input-customer-name'),
    debtorDropdown: document.getElementById('debtor-dropdown'),
    inputCustomerPhone: document.getElementById('input-customer-phone'),
    inputCustomerAddress: document.getElementById('input-customer-address'),
    inputNotes: document.getElementById('input-notes'),
    itemsList: document.getElementById('items-list'),
    summaryTotalQty: document.getElementById('summary-total-qty'),
    summaryGrandTotal: document.getElementById('summary-grand-total'),
    summaryAmountWords: document.getElementById('summary-amount-words'),

    previewWrap: document.getElementById('quotation-preview-wrapper'),
    btnTogglePreview: document.getElementById('btn-toggle-preview'),
    previewShopName: document.getElementById('preview-shop-name'),
    previewCustomerName: document.getElementById('preview-customer-name'),
    previewCustomerPhone: document.getElementById('preview-customer-phone'),
    previewCustomerAddress: document.getElementById('preview-customer-address'),
    previewInvoiceNo: document.getElementById('preview-invoice-no'),
    previewDate: document.getElementById('preview-date'),
    previewItemsBody: document.getElementById('preview-items-body'),
    previewTotalQty: document.getElementById('preview-total-qty'),
    previewGrandTotal: document.getElementById('preview-grand-total'),
    previewAmountWords: document.getElementById('preview-amount-words'),
    previewNotesBlock: document.getElementById('preview-notes-block'),
    previewNotesText: document.getElementById('preview-notes-text'),
    previewForShop: document.getElementById('preview-for-shop'),

    inputSearchBills: document.getElementById('input-search-bills'),
    billsFilterPills: document.getElementById('bills-filter-pills'),
    billsSumCount: document.getElementById('bills-sum-count'),
    billsSumTotal: document.getElementById('bills-sum-total'),
    billsSumReceived: document.getElementById('bills-sum-received'),
    billsSumOutstanding: document.getElementById('bills-sum-outstanding'),
    savedBillsList: document.getElementById('saved-bills-list'),

    modalPayment: document.getElementById('modal-payment'),
    modalPaymentTitle: document.getElementById('modal-payment-title'),
    paymentModalSubtitle: document.getElementById('payment-modal-subtitle'),
    formPayment: document.getElementById('form-payment'),
    inputPaymentAmount: document.getElementById('input-payment-amount'),
    btnFillFullBalance: document.getElementById('btn-fill-full-balance'),
    paymentMaxHint: document.getElementById('payment-max-hint'),
    inputPaymentDate: document.getElementById('input-payment-date'),
    inputPaymentMode: document.getElementById('input-payment-mode'),
    inputPaymentNotes: document.getElementById('input-payment-notes'),
    btnPaymentSubmit: document.getElementById('btn-payment-submit'),

    modalHistory: document.getElementById('modal-payment-history'),
    modalHistoryTitle: document.getElementById('modal-history-title'),
    historyBillMeta: document.getElementById('history-bill-meta'),
    historySummaryBar: document.getElementById('history-summary-bar'),
    paymentHistoryList: document.getElementById('payment-history-list'),
    btnHistoryAddPayment: document.getElementById('btn-history-add-payment'),

    modalReceipt: document.getElementById('modal-receipt-prompt'),
    receiptPromptSummary: document.getElementById('receipt-prompt-summary'),

    inputSearchItems: document.getElementById('input-search-items'),
    masterItemsList: document.getElementById('master-items-list'),

    inputSearchDebtors: document.getElementById('input-search-debtors'),
    masterDebtorsList: document.getElementById('master-debtors-list'),

    inputRestoreFile: document.getElementById('input-restore-file'),

    modalShop: document.getElementById('modal-shop'),
    formShopName: document.getElementById('form-shop-name'),
    inputShopName: document.getElementById('input-shop-name'),

    modalItem: document.getElementById('modal-item'),
    modalItemTitle: document.getElementById('modal-item-title'),
    formMasterItem: document.getElementById('form-master-item'),
    inputMasterItemName: document.getElementById('input-master-item-name'),
    inputMasterItemRate: document.getElementById('input-master-item-rate'),
    inputMasterItemUnit: document.getElementById('input-master-item-unit'),

    modalDebtor: document.getElementById('modal-debtor'),
    modalDebtorTitle: document.getElementById('modal-debtor-title'),
    formMasterDebtor: document.getElementById('form-master-debtor'),
    inputMasterDebtorName: document.getElementById('input-master-debtor-name'),
    inputMasterDebtorAddress: document.getElementById('input-master-debtor-address'),
    inputMasterDebtorPhone: document.getElementById('input-master-debtor-phone'),

    modalConfirm: document.getElementById('modal-confirm'),
    modalConfirmTitle: document.getElementById('modal-confirm-title'),
    modalConfirmBody: document.getElementById('modal-confirm-body'),
    btnConfirmOk: document.getElementById('btn-confirm-ok'),
    btnConfirmCancel: document.getElementById('btn-confirm-cancel'),

    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, 2800);
  }

  function showView(name) {
    closeAllDropdowns();
    Object.entries(views).forEach(([key, el]) => {
      if (el) el.classList.toggle('active', key === name);
    });
    try {
      window.scrollTo(0, 0);
    } catch {}
  }

  function showConfirm({ title, html, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      els.modalConfirmTitle.textContent = title;
      els.modalConfirmBody.innerHTML = html;
      els.btnConfirmOk.textContent = confirmLabel;
      els.btnConfirmCancel.textContent = cancelLabel;
      els.btnConfirmOk.className = danger ? 'btn btn-danger' : 'btn btn-primary';
      els.modalConfirm.classList.remove('hidden');

      const cleanup = (result) => {
        els.modalConfirm.classList.add('hidden');
        els.btnConfirmOk.removeEventListener('click', onOk);
        els.btnConfirmCancel.removeEventListener('click', onCancel);
        els.modalConfirm.removeEventListener('click', onBackdrop);
        resolve(result);
      };

      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);
      const onBackdrop = (e) => {
        if (e.target === els.modalConfirm) cleanup(false);
      };

      els.btnConfirmOk.addEventListener('click', onOk);
      els.btnConfirmCancel.addEventListener('click', onCancel);
      els.modalConfirm.addEventListener('click', onBackdrop);
    });
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text ?? '');
    return div.innerHTML;
  }

  function syncBadgesAndHeader() {
    const displayShop = state.shopName || 'Set Shop Name';
    els.headerShopName.textContent = displayShop;
    els.shopSetupBanner.classList.toggle('hidden', Boolean(state.shopName));
    els.savedCountBadge.textContent = String(state.quotations.length);
    els.itemsCountBadge.textContent = String(state.masterItems.length);
    els.debtorsCountBadge.textContent = String(state.masterDebtors.length);
  }

  async function refreshMetadata() {
    const snap = await getAppSnapshot();

    state.shopName = snap.settings.shopName || '';
    state.quotations = snap.quotations;
    state.masterItems = snap.items;
    state.masterDebtors = snap.debtors;
    state.payments = snap.payments || [];

    syncBadgesAndHeader();
    updatePreview();
  }

  function upsertInArray(list, record, sortKey = 'name') {
    const idx = list.findIndex((r) => r.id === record.id);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    if (sortKey === 'name') {
      list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else {
      list.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
    }
  }

  function flashButtonSaved(btn, savedLabel, defaultLabel) {
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = savedLabel;
    setTimeout(() => {
      if (btn.textContent === savedLabel) {
        btn.textContent = defaultLabel;
      }
    }, 1500);
  }

  /* ---------------- Autocomplete Dropdowns ---------------- */

  function closeAllDropdowns() {
    els.debtorDropdown.classList.add('hidden');
    document.querySelectorAll('.item-dropdown').forEach((dd) => dd.classList.add('hidden'));
  }

  function renderDebtorDropdown(queryText) {
    const q = normalizeNameKey(queryText);
    const matches = state.masterDebtors.filter((d) => {
      if (!q) return true;
      return (
        (d.name || '').toLowerCase().includes(q) ||
        (d.phone || '').toLowerCase().includes(q) ||
        (d.address || '').toLowerCase().includes(q)
      );
    });

    if (matches.length === 0) {
      els.debtorDropdown.classList.add('hidden');
      els.debtorDropdown.innerHTML = '';
      return;
    }

    els.debtorDropdown.innerHTML = matches
      .slice(0, 25)
      .map((d) => {
        const subParts = [d.address, d.phone].filter(Boolean);
        return `
          <button type="button" class="autocomplete-option" data-debtor-id="${escapeHtml(d.id)}" role="option">
            <span class="autocomplete-main">
              <span>${escapeHtml(d.name)}</span>
            </span>
            ${subParts.length ? `<span class="autocomplete-sub">${escapeHtml(subParts.join(' • '))}</span>` : ''}
          </button>
        `;
      })
      .join('');
    els.debtorDropdown.classList.remove('hidden');
  }

  function renderItemDropdown(index, queryText) {
    const dropdown = els.itemsList.querySelector(`.item-dropdown[data-dropdown-index="${index}"]`);
    if (!dropdown) return;

    const q = normalizeNameKey(queryText);
    const matches = state.masterItems.filter((it) => {
      if (!q) return true;
      return (
        (it.name || '').toLowerCase().includes(q) ||
        (it.unit || '').toLowerCase().includes(q)
      );
    });

    if (matches.length === 0) {
      dropdown.classList.add('hidden');
      dropdown.innerHTML = '';
      return;
    }

    dropdown.innerHTML = matches
      .slice(0, 25)
      .map((it) => {
        const rateLabel = it.unit
          ? `${formatINR(it.rate)} / ${it.unit}`
          : formatINR(it.rate);
        return `
          <button type="button" class="autocomplete-option" data-item-id="${escapeHtml(it.id)}" data-row-index="${index}" role="option">
            <span class="autocomplete-main">
              <span>${escapeHtml(it.name)}</span>
              <span class="autocomplete-badge">${escapeHtml(rateLabel)}</span>
            </span>
          </button>
        `;
      })
      .join('');
    dropdown.classList.remove('hidden');
  }

  /* ---------------- Shop Name Modal ---------------- */

  function openShopModal() {
    els.inputShopName.value = state.shopName;
    els.modalShop.classList.remove('hidden');
    setTimeout(() => els.inputShopName.focus(), 40);
  }

  function closeShopModal() {
    els.modalShop.classList.add('hidden');
  }

  /* ---------------- Quotation Editor ---------------- */

  async function openNewQuotation() {
    state.editingId = null;
    state.draftDate = todayISO();
    state.customerName = '';
    state.customerPhone = '';
    state.customerAddress = '';
    state.notes = '';
    state.items = [{ name: '', qty: 1, unit: '', rate: '' }];

    syncFormFromState('New Quotation');
    showView('editor');

    try {
      await refreshMetadata();
      const nextInv = await previewNextInvoiceNumber();
      state.draftInvoiceNo = nextInv;
      els.editorInvoiceBadge.textContent = nextInv;
      els.inputInvoiceNo.value = nextInv;
      updatePreview();
    } catch (err) {
      showToast(err && err.message ? err.message : 'Storage warning: using temporary invoice number');
    }
  }

  async function openEditQuotation(id) {
    await refreshMetadata();
    const q = await getQuotationById(id);
    if (!q) {
      showToast('Quotation not found.');
      return;
    }

    state.editingId = q.id;
    state.draftInvoiceNo = q.invoiceNo;
    state.draftDate = q.date || todayISO();
    state.customerName = q.customerName || '';
    state.customerPhone = q.customerPhone || '';
    state.customerAddress = q.customerAddress || '';
    state.notes = q.notes || '';
    state.items =
      Array.isArray(q.items) && q.items.length > 0
        ? q.items.map((item) => ({
            name: item.name || '',
            qty: item.qty ?? 1,
            unit: item.unit || '',
            rate: item.rate ?? 0
          }))
        : [{ name: '', qty: 1, unit: '', rate: '' }];

    syncFormFromState(`Edit ${q.invoiceNo}`);
    showView('editor');
  }

  async function openDuplicateQuotation(id) {
    await refreshMetadata();
    const q = await getQuotationById(id);
    if (!q) {
      showToast('Quotation not found.');
      return;
    }

    const nextInv = await previewNextInvoiceNumber();
    state.editingId = null;
    state.draftInvoiceNo = nextInv;
    state.draftDate = todayISO();
    state.customerName = q.customerName || '';
    state.customerPhone = q.customerPhone || '';
    state.customerAddress = q.customerAddress || '';
    state.notes = q.notes || '';
    state.items =
      Array.isArray(q.items) && q.items.length > 0
        ? q.items.map((item) => ({
            name: item.name || '',
            qty: item.qty ?? 1,
            unit: item.unit || '',
            rate: item.rate ?? 0
          }))
        : [{ name: '', qty: 1, unit: '', rate: '' }];

    syncFormFromState(`Duplicate as ${nextInv}`);
    showView('editor');
    showToast(`Duplicated with new invoice number ${nextInv}`);
  }

  function syncFormFromState(heading) {
    els.editorHeading.textContent = heading;
    els.editorInvoiceBadge.textContent = state.draftInvoiceNo;
    els.inputInvoiceNo.value = state.draftInvoiceNo;
    els.inputDate.value = state.draftDate;
    els.inputCustomerName.value = state.customerName;
    els.inputCustomerPhone.value = state.customerPhone;
    els.inputCustomerAddress.value = state.customerAddress;
    els.inputNotes.value = state.notes;

    renderItemInputs();
    updateTotalsAndPreview();
  }

  function renderItemInputs() {
    els.itemsList.innerHTML = '';

    state.items.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'item-card';
      const qtyVal = item.qty === '' ? '' : item.qty;
      const rateVal = item.rate === '' ? '' : item.rate;
      const amount = (Number(item.qty) || 0) * (Number(item.rate) || 0);

      row.innerHTML = `
        <div class="item-card-top">
          <span class="item-num">#${index + 1}</span>
          <div class="autocomplete-wrap" style="flex:1;">
            <input
              type="text"
              class="item-name-input"
              autocomplete="off"
              placeholder="Description of Goods (tap to select or type)"
              value="${escapeHtml(item.name)}"
              data-index="${index}"
            />
            <div class="autocomplete-dropdown item-dropdown hidden" data-dropdown-index="${index}" role="listbox" aria-label="Saved Items"></div>
          </div>
          <button
            type="button"
            class="btn-remove-item"
            data-index="${index}"
            title="Delete product"
            aria-label="Delete product ${index + 1}"
          >&times;</button>
        </div>
        <div class="item-card-grid">
          <div class="item-field">
            <label>Qty</label>
            <input
              type="number"
              inputmode="decimal"
              min="0"
              step="any"
              class="item-qty-input"
              value="${escapeHtml(qtyVal)}"
              data-index="${index}"
            />
          </div>
          <div class="item-field">
            <label>Unit</label>
            <input
              type="text"
              list="unit-suggestions"
              class="item-unit-input"
              placeholder="KG / PCS"
              value="${escapeHtml(item.unit || '')}"
              data-index="${index}"
            />
          </div>
          <div class="item-field">
            <label>Rate (₹)</label>
            <input
              type="number"
              inputmode="decimal"
              min="0"
              step="any"
              class="item-rate-input"
              placeholder="0"
              value="${escapeHtml(rateVal)}"
              data-index="${index}"
            />
          </div>
          <div class="item-field">
            <label>Amount</label>
            <div class="item-amount-box" data-amount-index="${index}">${escapeHtml(formatINR(amount))}</div>
          </div>
        </div>
      `;

      els.itemsList.appendChild(row);
    });
  }

  function updateTotalsAndPreview() {
    const totals = calculateTotals(state.items);

    totals.items.forEach((item, idx) => {
      const box = els.itemsList.querySelector(`[data-amount-index="${idx}"]`);
      if (box) {
        box.textContent = formatINR(item.amount);
      }
    });

    els.summaryTotalQty.textContent = formatNumber(totals.totalQty);
    els.summaryGrandTotal.textContent = formatINR(totals.grandTotal);
    els.summaryAmountWords.textContent = totals.amountInWords;

    updatePreview(totals);
  }

  function updatePreview(precomputedTotals) {
    const totals = precomputedTotals || calculateTotals(state.items);
    const shopDisplay = state.shopName || 'MY SHOP';

    els.previewShopName.textContent = shopDisplay;
    els.previewForShop.textContent = `For ${shopDisplay}`;
    els.previewCustomerName.textContent = state.customerName.trim() || 'Walk-in Customer';
    els.previewCustomerPhone.textContent = state.customerPhone.trim()
      ? `Phone: ${state.customerPhone.trim()}`
      : '';
    els.previewCustomerAddress.textContent = state.customerAddress.trim();
    els.previewInvoiceNo.textContent = state.draftInvoiceNo;
    els.previewDate.textContent = formatDateDisplay(state.draftDate);

    const rows = totals.items.length > 0 ? totals.items : [{ name: '-', qty: 0, unit: '', rate: 0, amount: 0 }];
    els.previewItemsBody.innerHTML = rows
      .map(
        (item, idx) => `
        <tr>
          <td class="text-center">${idx + 1}</td>
          <td>${escapeHtml(item.name || '-')}</td>
          <td class="text-right">${escapeHtml(formatQtyWithUnit(item.qty, item.unit))}</td>
          <td class="text-right">${escapeHtml(formatINR(item.rate))}</td>
          <td class="text-right">${escapeHtml(formatINR(item.amount))}</td>
        </tr>
      `
      )
      .join('');

    els.previewTotalQty.innerHTML = `<strong>${escapeHtml(formatNumber(totals.totalQty))}</strong>`;
    els.previewGrandTotal.innerHTML = `<strong>${escapeHtml(formatINR(totals.grandTotal))}</strong>`;
    els.previewAmountWords.textContent = totals.amountInWords;

    const trimmedNotes = state.notes.trim();
    els.previewNotesBlock.classList.toggle('hidden', !trimmedNotes);
    els.previewNotesText.textContent = trimmedNotes;
  }

  function validateDraft() {
    if (!state.customerName.trim()) {
      showToast('Please enter the Buyer / Customer name.');
      els.inputCustomerName.focus();
      return false;
    }

    const validItems = state.items.filter((it) => String(it.name || '').trim().length > 0);
    if (validItems.length === 0) {
      showToast('Please add at least one product item.');
      const firstInput = els.itemsList.querySelector('.item-name-input');
      if (firstInput) firstInput.focus();
      return false;
    }

    return true;
  }

  /**
   * Automatically save new debtors or ask before updating changed details
   * for an existing debtor in the Debtor List.
   */
  async function syncDebtorOnSave() {
    const cleanName = state.customerName.trim();
    const cleanAddress = state.customerAddress.trim();
    const cleanPhone = state.customerPhone.trim();
    if (!cleanName) return;

    const existing = await findDebtorByName(cleanName);
    if (!existing) {
      await saveMasterDebtor({
        name: cleanName,
        address: cleanAddress,
        phone: cleanPhone
      });
      return;
    }

    const addressChanged = cleanAddress !== String(existing.address || '').trim();
    const phoneChanged = cleanPhone !== String(existing.phone || '').trim();

    if (!addressChanged && !phoneChanged) return;

    const shouldUpdate = await showConfirm({
      title: 'Update Saved Debtor Details?',
      confirmLabel: 'Update Saved',
      cancelLabel: 'This Bill Only',
      html: `
        <p><strong>${escapeHtml(existing.name)}</strong> is already in your Debtor List with different details:</p>
        <div class="confirm-stats">
          <div><strong>Saved:</strong> ${escapeHtml(existing.address || 'No address')} ${existing.phone ? `• ${escapeHtml(existing.phone)}` : ''}</div>
          <div><strong>New:</strong> ${escapeHtml(cleanAddress || 'No address')} ${cleanPhone ? `• ${escapeHtml(cleanPhone)}` : ''}</div>
        </div>
        <p>Update the saved Debtor List with these new details? (Older bills will remain unchanged.)</p>
      `
    });

    if (shouldUpdate) {
      await saveMasterDebtor({
        id: existing.id,
        name: existing.name,
        address: cleanAddress,
        phone: cleanPhone
      });
    }
  }

  async function persistDraft({ generatePdf = false } = {}) {
    if (!validateDraft()) return null;

    const saveBtn = document.getElementById('btn-save-quotation');
    const pdfBtn = document.getElementById('btn-generate-pdf');
    const activeBtn = generatePdf ? pdfBtn : saveBtn;
    const defaultLabel = generatePdf ? 'Generate PDF' : 'Save Bill';
    if (activeBtn) {
      activeBtn.disabled = true;
      activeBtn.textContent = 'Saving...';
    }

    try {
      const cleanItems = state.items.filter((it) => String(it.name || '').trim().length > 0);

      // Sync master Item List & Debtor List + save quotation
      const [updatedItems, , saved] = await Promise.all([
        syncItemsFromQuotation(cleanItems),
        syncDebtorOnSave(),
        saveQuotation({
          id: state.editingId,
          shopName: state.shopName,
          date: state.draftDate || todayISO(),
          customerName: state.customerName,
          customerPhone: state.customerPhone,
          customerAddress: state.customerAddress,
          notes: state.notes,
          items: cleanItems
        })
      ]);

      state.editingId = saved.id;
      state.draftInvoiceNo = saved.invoiceNo;
      els.editorHeading.textContent = `Edit ${saved.invoiceNo}`;
      els.editorInvoiceBadge.textContent = saved.invoiceNo;
      els.inputInvoiceNo.value = saved.invoiceNo;

      if (Array.isArray(updatedItems)) {
        state.masterItems = updatedItems;
      }
      upsertInArray(state.quotations, saved, 'updatedAt');
      const allDebtors = await QApp.db.getAllDebtors();
      state.masterDebtors = allDebtors;
      syncBadgesAndHeader();

      if (generatePdf) {
        const result = downloadQuotationPDF(saved, state.shopName);
        showToast(`Saved ${saved.invoiceNo} & downloaded ${result.fileName}`);
      } else {
        showToast(`Saved ${saved.invoiceNo} (items & buyer saved)`);
      }

      flashButtonSaved(activeBtn, 'Saved ✓', defaultLabel);
      return saved;
    } catch (err) {
      if (activeBtn) {
        activeBtn.disabled = false;
        activeBtn.textContent = defaultLabel;
      }
      showToast(err && err.message ? err.message : 'Failed to save quotation');
      return null;
    }
  }

  /* ---------------- Saved Bills & Payment Tracking ---------------- */

  function getPaymentsForBillFromState(billId) {
    return state.payments
      .filter((p) => p.billId === billId)
      .sort((a, b) => {
        const dCmp = (a.date || '').localeCompare(b.date || '');
        if (dCmp !== 0) return dCmp;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
  }

  function statusCssClass(status) {
    if (status === 'Paid') return 'status-paid';
    if (status === 'Partially Paid') return 'status-partial';
    return 'status-unpaid';
  }

  function balanceTextClass(status) {
    if (status === 'Paid') return 'text-paid';
    if (status === 'Partially Paid') return 'text-partial';
    return 'text-unpaid';
  }

  function computeReceiptParams(bill, targetPayment, billPayments) {
    const ordered = (Array.isArray(billPayments) ? billPayments : []).slice().sort((a, b) => {
      const dCmp = (a.date || '').localeCompare(b.date || '');
      if (dCmp !== 0) return dCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

    let previouslyReceived = 0;
    for (const p of ordered) {
      if (p.id === targetPayment.id) break;
      previouslyReceived = round2(previouslyReceived + (Number(p.amount) || 0));
    }
    const billTotal = round2(Math.max(0, Number(bill.grandTotal) || 0));
    const remainingBalance = round2(Math.max(0, billTotal - previouslyReceived - (Number(targetPayment.amount) || 0)));

    return {
      bill,
      payment: targetPayment,
      previouslyReceived,
      remainingBalance,
      shopName: state.shopName
    };
  }

  function renderSavedBills() {
    const query = state.searchQuery.trim().toLowerCase();

    const paymentsByBill = new Map();
    for (const p of state.payments) {
      if (!paymentsByBill.has(p.billId)) paymentsByBill.set(p.billId, []);
      paymentsByBill.get(p.billId).push(p);
    }

    let sumTotal = 0;
    let sumReceived = 0;
    let sumOutstanding = 0;

    const enriched = state.quotations.map((q) => {
      const billPayments = paymentsByBill.get(q.id) || [];
      const summary = computeBillPaymentSummary(q.grandTotal, billPayments);
      sumTotal = round2(sumTotal + summary.total);
      sumReceived = round2(sumReceived + summary.received);
      sumOutstanding = round2(sumOutstanding + summary.balance);
      return { q, billPayments, summary };
    });

    els.billsSumCount.textContent = String(state.quotations.length);
    els.billsSumTotal.textContent = formatINR(sumTotal);
    els.billsSumReceived.textContent = formatINR(sumReceived);
    els.billsSumOutstanding.textContent = formatINR(sumOutstanding);

    const filtered = enriched.filter(({ q, summary }) => {
      if (state.billStatusFilter !== 'all' && summary.status !== state.billStatusFilter) {
        return false;
      }
      if (!query) return true;
      return (
        (q.invoiceNo || '').toLowerCase().includes(query) ||
        (q.customerName || '').toLowerCase().includes(query) ||
        (q.customerPhone || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      els.savedBillsList.innerHTML = `
        <div class="empty-state">
          <p>${query || state.billStatusFilter !== 'all' ? 'No matching quotations found.' : 'No saved quotations yet.'}</p>
        </div>
      `;
      return;
    }

    els.savedBillsList.innerHTML = filtered
      .map(({ q, billPayments, summary }) => {
        const itemCount = Array.isArray(q.items) ? q.items.length : 0;
        const payCount = billPayments.length;
        const isPaid = summary.balance <= 0 && summary.total > 0;

        return `
        <div class="bill-card" data-bill-id="${escapeHtml(q.id)}">
          <div class="bill-card-top">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="bill-inv">${escapeHtml(q.invoiceNo)}</span>
                <span class="status-badge ${statusCssClass(summary.status)}">${escapeHtml(summary.status)}</span>
              </div>
              <div class="bill-cust">${escapeHtml(q.customerName || 'Walk-in Customer')}</div>
              <div class="bill-meta">${escapeHtml(formatDateDisplay(q.date))} &bull; ${itemCount} item${itemCount === 1 ? '' : 's'}</div>
            </div>
          </div>

          <div class="bill-payment-metrics">
            <div>
              <span class="metric-label">Bill Amount</span>
              <span class="metric-val">${escapeHtml(formatINR(summary.total))}</span>
            </div>
            <div>
              <span class="metric-label">Received</span>
              <span class="metric-val text-paid">${escapeHtml(formatINR(summary.received))}</span>
            </div>
            <div>
              <span class="metric-label">Balance</span>
              <span class="metric-val ${balanceTextClass(summary.status)}">${escapeHtml(formatINR(summary.balance))}</span>
            </div>
          </div>

          <div class="bill-actions-extended">
            <button
              type="button"
              class="btn btn-sm ${isPaid ? 'btn-secondary' : 'btn-pay'}"
              data-action="add-payment"
              data-id="${escapeHtml(q.id)}"
              ${isPaid ? 'disabled title="Bill is fully paid"' : ''}
            >${isPaid ? 'Fully Paid' : '+ Add Payment'}</button>
            <button type="button" class="btn btn-sm btn-outline" data-action="history" data-id="${escapeHtml(q.id)}">Payments (${payCount})</button>
            <button type="button" class="btn btn-sm btn-secondary" data-action="edit" data-id="${escapeHtml(q.id)}">Edit</button>
            <button type="button" class="btn btn-sm btn-outline" data-action="duplicate" data-id="${escapeHtml(q.id)}">Duplicate</button>
            <button type="button" class="btn btn-sm btn-primary" data-action="pdf" data-id="${escapeHtml(q.id)}">PDF</button>
            <button type="button" class="btn btn-sm btn-danger" data-action="delete" data-id="${escapeHtml(q.id)}">Delete</button>
          </div>
        </div>
      `;
      })
      .join('');
  }

  function openPaymentModal(billId, paymentId = null) {
    const bill = state.quotations.find((q) => q.id === billId);
    if (!bill) {
      showToast('Bill not found.');
      return;
    }

    const billPayments = getPaymentsForBillFromState(billId);
    const summary = computeBillPaymentSummary(bill.grandTotal, billPayments);
    const editingEntry = paymentId ? billPayments.find((p) => p.id === paymentId) : null;

    const maxAllowed = editingEntry
      ? round2(summary.balance + (Number(editingEntry.amount) || 0))
      : summary.balance;

    if (!editingEntry && maxAllowed <= 0) {
      showToast(`${bill.invoiceNo} is already fully paid.`);
      return;
    }

    state.paymentBillId = billId;
    state.editingPaymentId = editingEntry ? editingEntry.id : null;
    state.paymentMaxAllowed = maxAllowed;
    state.isSavingPayment = false;

    els.modalPaymentTitle.textContent = editingEntry ? 'Edit Payment' : 'Add Payment';
    els.paymentModalSubtitle.textContent = `${bill.invoiceNo} • ${bill.customerName || 'Walk-in Customer'}`;
    els.inputPaymentAmount.max = String(maxAllowed);
    els.inputPaymentAmount.value = editingEntry ? String(editingEntry.amount) : '';
    els.paymentMaxHint.textContent = `Remaining balance allowed: ${formatINR(maxAllowed)} (Bill Total: ${formatINR(summary.total)})`;
    els.inputPaymentDate.value = editingEntry ? editingEntry.date || todayISO() : todayISO();
    els.inputPaymentMode.value = editingEntry ? editingEntry.mode || 'Cash' : 'Cash';
    els.inputPaymentNotes.value = editingEntry ? editingEntry.notes || '' : '';
    els.btnPaymentSubmit.disabled = false;
    els.btnPaymentSubmit.textContent = editingEntry ? 'Update Payment' : 'Save Payment';

    els.modalPayment.classList.remove('hidden');
    setTimeout(() => els.inputPaymentAmount.focus(), 40);
  }

  function closePaymentModal() {
    els.modalPayment.classList.add('hidden');
    state.isSavingPayment = false;
  }

  function openPaymentHistoryModal(billId) {
    state.historyBillId = billId;
    renderPaymentHistoryModal();
    els.modalHistory.classList.remove('hidden');
  }

  function closePaymentHistoryModal() {
    els.modalHistory.classList.add('hidden');
    state.historyBillId = null;
  }

  function renderPaymentHistoryModal() {
    const bill = state.quotations.find((q) => q.id === state.historyBillId);
    if (!bill) {
      closePaymentHistoryModal();
      return;
    }

    const billPayments = getPaymentsForBillFromState(bill.id);
    const summary = computeBillPaymentSummary(bill.grandTotal, billPayments);

    els.modalHistoryTitle.textContent = `Payments • ${bill.invoiceNo}`;
    els.historyBillMeta.innerHTML = `${escapeHtml(bill.customerName || 'Walk-in Customer')} &bull; <span class="status-badge ${statusCssClass(summary.status)}">${escapeHtml(summary.status)}</span>`;

    els.historySummaryBar.innerHTML = `
      <div><span class="metric-label">Bill Amount</span><strong>${escapeHtml(formatINR(summary.total))}</strong></div>
      <div><span class="metric-label">Received</span><strong class="text-paid">${escapeHtml(formatINR(summary.received))}</strong></div>
      <div><span class="metric-label">Balance</span><strong class="${balanceTextClass(summary.status)}">${escapeHtml(formatINR(summary.balance))}</strong></div>
    `;

    els.btnHistoryAddPayment.classList.toggle('hidden', summary.balance <= 0);

    if (billPayments.length === 0) {
      els.paymentHistoryList.innerHTML = `
        <div class="empty-state" style="padding:20px 12px;">
          <p>No payments recorded yet for ${escapeHtml(bill.invoiceNo)}.</p>
        </div>
      `;
      return;
    }

    els.paymentHistoryList.innerHTML = billPayments
      .map(
        (p, idx) => `
      <div class="history-entry">
        <div class="history-entry-top">
          <div>
            <span class="history-amount">${escapeHtml(formatINR(p.amount))}</span>
            <span class="invoice-badge" style="margin-left:6px;">${escapeHtml(p.mode || 'Cash')}</span>
          </div>
          <span class="history-meta">#${idx + 1} &bull; ${escapeHtml(formatDateDisplay(p.date))}</span>
        </div>
        ${p.notes ? `<div class="history-notes">${escapeHtml(p.notes)}</div>` : ''}
        <div class="history-entry-actions">
          <button type="button" class="btn btn-xs btn-primary" data-pay-action="receipt" data-pay-id="${escapeHtml(p.id)}">Receipt PDF</button>
          <button type="button" class="btn btn-xs btn-outline" data-pay-action="share" data-pay-id="${escapeHtml(p.id)}">Share</button>
          <button type="button" class="btn btn-xs btn-secondary" data-pay-action="edit" data-pay-id="${escapeHtml(p.id)}">Edit</button>
          <button type="button" class="btn btn-xs btn-danger" data-pay-action="delete" data-pay-id="${escapeHtml(p.id)}">Delete</button>
        </div>
      </div>
    `
      )
      .join('');
  }

  function openReceiptPromptModal(receiptParams) {
    state.lastReceiptParams = receiptParams;
    const { bill, payment, previouslyReceived, remainingBalance } = receiptParams;
    els.receiptPromptSummary.innerHTML = `
      <div class="confirm-stats">
        <div><strong>Invoice No:</strong> ${escapeHtml(bill.invoiceNo)}</div>
        <div><strong>Customer:</strong> ${escapeHtml(bill.customerName || 'Walk-in Customer')}</div>
        <div><strong>Payment Received Now:</strong> <span class="text-paid"><strong>${escapeHtml(formatINR(payment.amount))}</strong></span> (${escapeHtml(payment.mode)})</div>
        <div><strong>Previously Received:</strong> ${escapeHtml(formatINR(previouslyReceived))}</div>
        <div><strong>Remaining Balance:</strong> <strong>${escapeHtml(formatINR(remainingBalance))}</strong></div>
      </div>
      <p>Would you like to download or share a Payment Receipt PDF?</p>
    `;
    els.modalReceipt.classList.remove('hidden');
  }

  function closeReceiptPromptModal() {
    els.modalReceipt.classList.add('hidden');
  }

  async function openSavedBills() {
    showView('bills');
    try {
      await refreshMetadata();
      renderSavedBills();
    } catch (err) {
      showToast(err && err.message ? err.message : 'Failed to load saved bills');
    }
  }

  /* ---------------- Item List Manager ---------------- */

  function renderMasterItems() {
    const query = state.itemSearchQuery.trim().toLowerCase();
    const filtered = state.masterItems.filter((it) => {
      if (!query) return true;
      return (
        (it.name || '').toLowerCase().includes(query) ||
        (it.unit || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      els.masterItemsList.innerHTML = `
        <div class="empty-state">
          <p>${query ? 'No matching items found.' : 'No saved items yet. Items added to quotations are saved here automatically.'}</p>
        </div>
      `;
      return;
    }

    els.masterItemsList.innerHTML = filtered
      .map(
        (it) => `
      <div class="bill-card">
        <div class="bill-card-top">
          <div>
            <div class="bill-cust">${escapeHtml(it.name)}</div>
            <div class="bill-meta">Unit: ${escapeHtml(it.unit || '—')}</div>
          </div>
          <div class="bill-total">${escapeHtml(formatINR(it.rate))}</div>
        </div>
        <div class="master-actions">
          <button type="button" class="btn btn-sm btn-secondary" data-item-action="edit" data-id="${escapeHtml(it.id)}">Edit</button>
          <button type="button" class="btn btn-sm btn-danger" data-item-action="delete" data-id="${escapeHtml(it.id)}">Delete</button>
        </div>
      </div>
    `
      )
      .join('');
  }

  async function openItemList() {
    showView('items');
    try {
      await refreshMetadata();
      renderMasterItems();
    } catch (err) {
      showToast(err && err.message ? err.message : 'Failed to load items');
    }
  }

  function openMasterItemModal(item) {
    state.editingMasterItemId = item ? item.id : null;
    els.modalItemTitle.textContent = item ? 'Edit Item' : 'Add Item';
    els.inputMasterItemName.value = item ? item.name : '';
    els.inputMasterItemRate.value = item ? item.rate : '';
    els.inputMasterItemUnit.value = item ? item.unit || '' : '';
    els.modalItem.classList.remove('hidden');
    setTimeout(() => els.inputMasterItemName.focus(), 40);
  }

  function closeMasterItemModal() {
    els.modalItem.classList.add('hidden');
  }

  /* ---------------- Debtor List Manager ---------------- */

  function renderMasterDebtors() {
    const query = state.debtorSearchQuery.trim().toLowerCase();
    const filtered = state.masterDebtors.filter((d) => {
      if (!query) return true;
      return (
        (d.name || '').toLowerCase().includes(query) ||
        (d.phone || '').toLowerCase().includes(query) ||
        (d.address || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      els.masterDebtorsList.innerHTML = `
        <div class="empty-state">
          <p>${query ? 'No matching debtors found.' : 'No saved debtors yet. Buyers entered in quotations are saved here automatically.'}</p>
        </div>
      `;
      return;
    }

    els.masterDebtorsList.innerHTML = filtered
      .map(
        (d) => `
      <div class="bill-card">
        <div class="bill-card-top">
          <div>
            <div class="bill-cust">${escapeHtml(d.name)}</div>
            <div class="bill-meta">${escapeHtml(d.address || 'No address saved')}</div>
            ${d.phone ? `<div class="bill-meta">Phone: ${escapeHtml(d.phone)}</div>` : ''}
          </div>
        </div>
        <div class="master-actions">
          <button type="button" class="btn btn-sm btn-secondary" data-debtor-action="edit" data-id="${escapeHtml(d.id)}">Edit</button>
          <button type="button" class="btn btn-sm btn-danger" data-debtor-action="delete" data-id="${escapeHtml(d.id)}">Delete</button>
        </div>
      </div>
    `
      )
      .join('');
  }

  async function openDebtorList() {
    showView('debtors');
    try {
      await refreshMetadata();
      renderMasterDebtors();
    } catch (err) {
      showToast(err && err.message ? err.message : 'Failed to load debtors');
    }
  }

  function openMasterDebtorModal(debtor) {
    state.editingMasterDebtorId = debtor ? debtor.id : null;
    els.modalDebtorTitle.textContent = debtor ? 'Edit Debtor' : 'Add Debtor';
    els.inputMasterDebtorName.value = debtor ? debtor.name : '';
    els.inputMasterDebtorAddress.value = debtor ? debtor.address || '' : '';
    els.inputMasterDebtorPhone.value = debtor ? debtor.phone || '' : '';
    els.modalDebtor.classList.remove('hidden');
    setTimeout(() => els.inputMasterDebtorName.focus(), 40);
  }

  function closeMasterDebtorModal() {
    els.modalDebtor.classList.add('hidden');
  }

  /* ---------------- Backup / Restore ---------------- */

  async function handleExportBackup() {
    try {
      const data = await exportBackupData();
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const fileName = `quotation-backup-${todayISO()}.json`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      showToast(
        `Exported ${data.quotations.length} bill(s), ${data.payments.length} payment(s), ${data.items.length} item(s), ${data.debtors.length} debtor(s)`
      );
    } catch (err) {
      showToast(err && err.message ? err.message : 'Failed to export backup');
    }
  }

  async function handleRestoreFileSelected(file) {
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const summary = await inspectBackupData(parsed);

      const shopLine = summary.backupShopName
        ? `<div><strong>Shop Name in backup:</strong> ${escapeHtml(summary.backupShopName)}</div>`
        : '';
      const dupLine =
        summary.duplicateCount > 0
          ? `<div><strong>Duplicate invoice numbers:</strong> ${summary.duplicateCount} (will be assigned new sequential invoice numbers automatically)</div>`
          : '';

      const confirmed = await showConfirm({
        title: 'Restore Backup Data?',
        confirmLabel: 'Restore Now',
        html: `
          <p>Your existing <strong>${summary.existingCount}</strong> saved bill(s) will be kept safe.</p>
          <div class="confirm-stats">
            <div><strong>Bills in backup:</strong> ${summary.totalInBackup} (${summary.newCount} new)</div>
            ${dupLine}
            <div><strong>Payments in backup:</strong> ${summary.paymentsInBackup} (${summary.newPaymentCount} new)</div>
            <div><strong>Items in backup:</strong> ${summary.itemsInBackup} (${summary.newItemCount} new)</div>
            <div><strong>Debtors in backup:</strong> ${summary.debtorsInBackup} (${summary.newDebtorCount} new)</div>
            ${shopLine}
          </div>
          <p>Proceed with restoring this backup?</p>
        `
      });

      if (!confirmed) return;

      const result = await restoreBackupData(parsed);
      await refreshMetadata();

      const msg =
        result.renumberedCount > 0
          ? `Restored ${result.importedCount} bill(s) (${result.renumberedCount} renumbered), ${result.importedPaymentsCount} payment(s), ${result.importedItemsCount} item(s), ${result.importedDebtorsCount} debtor(s).`
          : `Restored ${result.importedCount} bill(s), ${result.importedPaymentsCount} payment(s), ${result.importedItemsCount} item(s), ${result.importedDebtorsCount} debtor(s).`;
      showToast(msg);
    } catch (err) {
      showToast(err && err.message ? err.message : 'Failed to read backup JSON file.');
    } finally {
      els.inputRestoreFile.value = '';
    }
  }

  /* ---------------- Event Wiring ---------------- */

  function bindEvents() {
    document.getElementById('btn-home').addEventListener('click', async () => {
      await refreshMetadata();
      showView('home');
    });
    document.getElementById('btn-nav-create').addEventListener('click', openNewQuotation);
    document.getElementById('btn-nav-bills').addEventListener('click', openSavedBills);
    document.getElementById('btn-nav-items').addEventListener('click', openItemList);
    document.getElementById('btn-nav-debtors').addEventListener('click', openDebtorList);
    document.getElementById('btn-nav-backup').addEventListener('click', () => showView('backup'));

    document.getElementById('btn-editor-back').addEventListener('click', async () => {
      await refreshMetadata();
      showView('home');
    });
    document.getElementById('btn-bills-back').addEventListener('click', async () => {
      await refreshMetadata();
      showView('home');
    });
    document.getElementById('btn-bills-new').addEventListener('click', openNewQuotation);
    document.getElementById('btn-items-back').addEventListener('click', async () => {
      await refreshMetadata();
      showView('home');
    });
    document.getElementById('btn-items-add').addEventListener('click', () => openMasterItemModal(null));
    document.getElementById('btn-debtors-back').addEventListener('click', async () => {
      await refreshMetadata();
      showView('home');
    });
    document.getElementById('btn-debtors-add').addEventListener('click', () => openMasterDebtorModal(null));
    document.getElementById('btn-backup-back').addEventListener('click', async () => {
      await refreshMetadata();
      showView('home');
    });

    // Shop Name Modal
    document.getElementById('btn-shop-settings').addEventListener('click', openShopModal);
    document.getElementById('btn-banner-set-shop').addEventListener('click', openShopModal);
    document.getElementById('btn-shop-cancel').addEventListener('click', closeShopModal);
    els.modalShop.addEventListener('click', (e) => {
      if (e.target === els.modalShop) closeShopModal();
    });
    els.formShopName.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const cleaned = await saveShopName(els.inputShopName.value);
        closeShopModal();
        await refreshMetadata();
        showToast(cleaned ? `Shop name saved: ${cleaned}` : 'Shop name cleared');
      } catch (err) {
        showToast(err && err.message ? err.message : 'Could not save shop name');
      }
    });

    // Master Item Modal
    document.getElementById('btn-master-item-cancel').addEventListener('click', closeMasterItemModal);
    els.modalItem.addEventListener('click', (e) => {
      if (e.target === els.modalItem) closeMasterItemModal();
    });
    els.formMasterItem.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = els.formMasterItem.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
      }
      try {
        const savedItem = await saveMasterItem({
          id: state.editingMasterItemId,
          name: els.inputMasterItemName.value,
          rate: els.inputMasterItemRate.value,
          unit: els.inputMasterItemUnit.value
        });
        upsertInArray(state.masterItems, savedItem, 'name');
        syncBadgesAndHeader();
        renderMasterItems();
        closeMasterItemModal();
        showToast(`Saved item: ${savedItem.name}`);
      } catch (err) {
        showToast(err && err.message ? err.message : 'Could not save item');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save Item';
        }
      }
    });

    // Master Debtor Modal
    document.getElementById('btn-master-debtor-cancel').addEventListener('click', closeMasterDebtorModal);
    els.modalDebtor.addEventListener('click', (e) => {
      if (e.target === els.modalDebtor) closeMasterDebtorModal();
    });
    els.formMasterDebtor.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = els.formMasterDebtor.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
      }
      try {
        const savedDebtor = await saveMasterDebtor({
          id: state.editingMasterDebtorId,
          name: els.inputMasterDebtorName.value,
          address: els.inputMasterDebtorAddress.value,
          phone: els.inputMasterDebtorPhone.value
        });
        upsertInArray(state.masterDebtors, savedDebtor, 'name');
        syncBadgesAndHeader();
        renderMasterDebtors();
        closeMasterDebtorModal();
        showToast(`Saved debtor: ${savedDebtor.name}`);
      } catch (err) {
        showToast(err && err.message ? err.message : 'Could not save debtor');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save Debtor';
        }
      }
    });

    // Editor form inputs + Debtor autocomplete
    els.inputDate.addEventListener('input', (e) => {
      state.draftDate = e.target.value;
      updatePreview();
    });

    els.inputCustomerName.addEventListener('focus', () => {
      closeAllDropdowns();
      renderDebtorDropdown(els.inputCustomerName.value);
    });
    els.inputCustomerName.addEventListener('click', () => {
      renderDebtorDropdown(els.inputCustomerName.value);
    });
    els.inputCustomerName.addEventListener('input', (e) => {
      state.customerName = e.target.value;
      renderDebtorDropdown(e.target.value);
      updatePreview();
    });

    function selectDebtorById(debtorId) {
      const debtor = state.masterDebtors.find((d) => d.id === debtorId);
      if (debtor) {
        state.customerName = debtor.name || '';
        state.customerAddress = debtor.address || '';
        state.customerPhone = debtor.phone || '';
        els.inputCustomerName.value = state.customerName;
        els.inputCustomerAddress.value = state.customerAddress;
        els.inputCustomerPhone.value = state.customerPhone;
        updatePreview();
      }
      els.debtorDropdown.classList.add('hidden');
    }

    els.debtorDropdown.addEventListener('pointerdown', (e) => {
      const opt = e.target.closest('[data-debtor-id]');
      if (!opt) return;
      e.preventDefault();
      selectDebtorById(opt.dataset.debtorId);
    });
    els.debtorDropdown.addEventListener('click', (e) => {
      const opt = e.target.closest('[data-debtor-id]');
      if (!opt) return;
      selectDebtorById(opt.dataset.debtorId);
    });

    els.inputCustomerPhone.addEventListener('input', (e) => {
      state.customerPhone = e.target.value;
      updatePreview();
    });
    els.inputCustomerAddress.addEventListener('input', (e) => {
      state.customerAddress = e.target.value;
      updatePreview();
    });
    els.inputNotes.addEventListener('input', (e) => {
      state.notes = e.target.value;
      updatePreview();
    });

    // Item inputs + Item autocomplete
    document.getElementById('btn-add-item').addEventListener('click', () => {
      // Auto-sync any already-typed items in background when adding another product
      const filled = state.items.filter((it) => String(it.name || '').trim().length > 0);
      if (filled.length > 0) {
        syncItemsFromQuotation(filled)
          .then((updatedItems) => {
            if (Array.isArray(updatedItems)) {
              state.masterItems = updatedItems;
              syncBadgesAndHeader();
            }
          })
          .catch(() => {});
      }

      state.items.push({ name: '', qty: 1, unit: '', rate: '' });
      renderItemInputs();
      updateTotalsAndPreview();
      const inputs = els.itemsList.querySelectorAll('.item-name-input');
      if (inputs.length > 0) inputs[inputs.length - 1].focus();
    });

    els.itemsList.addEventListener('focusin', (e) => {
      if (!e.target.classList.contains('item-name-input')) return;
      const idx = Number(e.target.dataset.index);
      closeAllDropdowns();
      renderItemDropdown(idx, e.target.value);
    });

    function selectMasterItemForRow(opt) {
      const idx = Number(opt.dataset.rowIndex);
      const itemRec = state.masterItems.find((it) => it.id === opt.dataset.itemId);
      if (itemRec && Number.isInteger(idx) && state.items[idx]) {
        state.items[idx].name = itemRec.name;
        state.items[idx].rate = itemRec.rate;
        state.items[idx].unit = itemRec.unit || '';

        const card = opt.closest('.item-card');
        if (card) {
          const nameInput = card.querySelector('.item-name-input');
          const rateInput = card.querySelector('.item-rate-input');
          const unitInput = card.querySelector('.item-unit-input');
          if (nameInput) nameInput.value = itemRec.name;
          if (rateInput) rateInput.value = itemRec.rate;
          if (unitInput) unitInput.value = itemRec.unit || '';
        }
        updateTotalsAndPreview();
      }
      closeAllDropdowns();
    }

    els.itemsList.addEventListener('click', (e) => {
      const opt = e.target.closest('[data-item-id]');
      if (opt) {
        selectMasterItemForRow(opt);
        return;
      }

      if (e.target.classList.contains('item-name-input')) {
        const idx = Number(e.target.dataset.index);
        renderItemDropdown(idx, e.target.value);
        return;
      }

      const btn = e.target.closest('.btn-remove-item');
      if (!btn) return;
      const idx = Number(btn.dataset.index);
      if (!Number.isInteger(idx)) return;

      if (state.items.length === 1) {
        state.items = [{ name: '', qty: 1, unit: '', rate: '' }];
      } else {
        state.items.splice(idx, 1);
      }
      renderItemInputs();
      updateTotalsAndPreview();
    });

    els.itemsList.addEventListener('pointerdown', (e) => {
      const opt = e.target.closest('[data-item-id]');
      if (!opt) return;
      e.preventDefault();
      selectMasterItemForRow(opt);
    });

    els.itemsList.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.index);
      if (!Number.isInteger(idx) || !state.items[idx]) return;

      if (e.target.classList.contains('item-name-input')) {
        state.items[idx].name = e.target.value;
        renderItemDropdown(idx, e.target.value);
      } else if (e.target.classList.contains('item-qty-input')) {
        state.items[idx].qty = e.target.value === '' ? '' : Number(e.target.value);
      } else if (e.target.classList.contains('item-unit-input')) {
        state.items[idx].unit = e.target.value;
      } else if (e.target.classList.contains('item-rate-input')) {
        state.items[idx].rate = e.target.value === '' ? '' : Number(e.target.value);
      }
      updateTotalsAndPreview();
    });

    // Close autocomplete dropdowns when tapping outside
    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.autocomplete-wrap')) {
        closeAllDropdowns();
      }
    });

    // Save, PDF, Print
    document.getElementById('btn-save-quotation').addEventListener('click', () => {
      persistDraft({ generatePdf: false });
    });

    document.getElementById('quotation-form').addEventListener('submit', (e) => {
      e.preventDefault();
      persistDraft({ generatePdf: true });
    });

    document.getElementById('btn-print-quotation').addEventListener('click', async () => {
      const saved = await persistDraft({ generatePdf: false });
      if (saved) {
        window.print();
      }
    });

    els.btnTogglePreview.addEventListener('click', () => {
      state.previewVisibleOnMobile = !state.previewVisibleOnMobile;
      els.previewWrap.classList.toggle('hidden', !state.previewVisibleOnMobile);
      els.btnTogglePreview.textContent = state.previewVisibleOnMobile ? 'Hide Preview' : 'Show Preview';
    });

    // Saved bills search, status filter & row actions
    els.inputSearchBills.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderSavedBills();
    });

    els.billsFilterPills.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-filter]');
      if (!pill) return;
      state.billStatusFilter = pill.dataset.filter;
      els.billsFilterPills.querySelectorAll('.filter-pill').forEach((btn) => {
        btn.classList.toggle('active', btn === pill);
      });
      renderSavedBills();
    });

    els.savedBillsList.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === 'add-payment') {
        openPaymentModal(id, null);
      } else if (action === 'history') {
        openPaymentHistoryModal(id);
      } else if (action === 'edit') {
        await openEditQuotation(id);
      } else if (action === 'duplicate') {
        await openDuplicateQuotation(id);
      } else if (action === 'pdf') {
        const q = await getQuotationById(id);
        if (q) {
          const res = downloadQuotationPDF(q, state.shopName);
          showToast(`Downloaded ${res.fileName}`);
        }
      } else if (action === 'delete') {
        const q = await getQuotationById(id);
        if (!q) return;
        const ok = await showConfirm({
          title: `Delete ${q.invoiceNo}?`,
          confirmLabel: 'Delete',
          danger: true,
          html: `<p>Delete quotation <strong>${escapeHtml(q.invoiceNo)}</strong> for <strong>${escapeHtml(q.customerName || 'Walk-in Customer')}</strong> and its linked payment records? Invoice numbering will continue sequentially.</p>`
        });
        if (ok) {
          await deleteQuotation(id);
          state.quotations = state.quotations.filter((item) => item.id !== id);
          state.payments = state.payments.filter((p) => p.billId !== id);
          syncBadgesAndHeader();
          renderSavedBills();
          showToast(`Deleted ${q.invoiceNo}`);
        }
      }
    });

    // Payment Add / Edit Modal
    document.getElementById('btn-payment-cancel').addEventListener('click', closePaymentModal);
    els.modalPayment.addEventListener('click', (e) => {
      if (e.target === els.modalPayment) closePaymentModal();
    });
    els.btnFillFullBalance.addEventListener('click', () => {
      els.inputPaymentAmount.value = String(state.paymentMaxAllowed);
      els.inputPaymentAmount.focus();
    });

    els.formPayment.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.isSavingPayment) return;

      const rawAmount = Number(els.inputPaymentAmount.value);
      const amount = round2(rawAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast('Please enter a valid positive payment amount.');
        els.inputPaymentAmount.focus();
        return;
      }
      if (amount > state.paymentMaxAllowed) {
        showToast(`Amount cannot exceed remaining balance (${formatINR(state.paymentMaxAllowed)}).`);
        els.inputPaymentAmount.focus();
        return;
      }

      state.isSavingPayment = true;
      els.btnPaymentSubmit.disabled = true;
      els.btnPaymentSubmit.textContent = 'Saving...';

      try {
        const res = await savePayment({
          id: state.editingPaymentId,
          billId: state.paymentBillId,
          amount,
          date: els.inputPaymentDate.value || todayISO(),
          mode: els.inputPaymentMode.value || 'Cash',
          notes: els.inputPaymentNotes.value
        });

        upsertInArray(state.payments, res.payment, 'updatedAt');
        closePaymentModal();
        renderSavedBills();

        if (state.historyBillId === res.bill.id && !els.modalHistory.classList.contains('hidden')) {
          renderPaymentHistoryModal();
        }

        const receiptParams = computeReceiptParams(res.bill, res.payment, res.billPayments);
        openReceiptPromptModal(receiptParams);
        showToast(`Saved payment of ${formatINR(res.payment.amount)}`);
      } catch (err) {
        showToast(err && err.message ? err.message : 'Could not save payment');
      } finally {
        state.isSavingPayment = false;
        els.btnPaymentSubmit.disabled = false;
        els.btnPaymentSubmit.textContent = state.editingPaymentId ? 'Update Payment' : 'Save Payment';
      }
    });

    // Payment History Modal
    document.getElementById('btn-history-close').addEventListener('click', closePaymentHistoryModal);
    document.getElementById('btn-history-done').addEventListener('click', closePaymentHistoryModal);
    els.modalHistory.addEventListener('click', (e) => {
      if (e.target === els.modalHistory) closePaymentHistoryModal();
    });
    els.btnHistoryAddPayment.addEventListener('click', () => {
      if (state.historyBillId) {
        openPaymentModal(state.historyBillId, null);
      }
    });

    els.paymentHistoryList.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-pay-action]');
      if (!btn) return;
      const action = btn.dataset.payAction;
      const payId = btn.dataset.payId;
      const bill = state.quotations.find((q) => q.id === state.historyBillId);
      const billPayments = getPaymentsForBillFromState(state.historyBillId);
      const payment = billPayments.find((p) => p.id === payId);
      if (!bill || !payment) return;

      if (action === 'receipt') {
        const params = computeReceiptParams(bill, payment, billPayments);
        const res = downloadPaymentReceiptPDF(params);
        showToast(`Downloaded ${res.fileName}`);
      } else if (action === 'share') {
        const params = computeReceiptParams(bill, payment, billPayments);
        const res = await sharePaymentReceiptPDF(params);
        if (!res.cancelled) {
          showToast(res.shared ? 'Shared receipt PDF' : `Downloaded ${res.fileName}`);
        }
      } else if (action === 'edit') {
        openPaymentModal(bill.id, payment.id);
      } else if (action === 'delete') {
        const ok = await showConfirm({
          title: 'Delete Payment Entry?',
          confirmLabel: 'Delete Payment',
          danger: true,
          html: `<p>Delete payment of <strong>${escapeHtml(formatINR(payment.amount))}</strong> (${escapeHtml(formatDateDisplay(payment.date))} • ${escapeHtml(payment.mode)})? The bill balance and status will be recalculated.</p>`
        });
        if (ok) {
          await deletePayment(payment.id);
          state.payments = state.payments.filter((p) => p.id !== payment.id);
          renderPaymentHistoryModal();
          renderSavedBills();
          showToast('Payment deleted & balance updated');
        }
      }
    });

    // Receipt Prompt Modal
    document.getElementById('btn-receipt-download').addEventListener('click', () => {
      if (!state.lastReceiptParams) return;
      const res = downloadPaymentReceiptPDF(state.lastReceiptParams);
      showToast(`Downloaded ${res.fileName}`);
    });
    document.getElementById('btn-receipt-share').addEventListener('click', async () => {
      if (!state.lastReceiptParams) return;
      const res = await sharePaymentReceiptPDF(state.lastReceiptParams);
      if (!res.cancelled) {
        showToast(res.shared ? 'Shared receipt PDF' : `Downloaded ${res.fileName}`);
      }
    });
    document.getElementById('btn-receipt-close').addEventListener('click', closeReceiptPromptModal);
    els.modalReceipt.addEventListener('click', (e) => {
      if (e.target === els.modalReceipt) closeReceiptPromptModal();
    });

    // Item List search & row actions
    els.inputSearchItems.addEventListener('input', (e) => {
      state.itemSearchQuery = e.target.value;
      renderMasterItems();
    });

    els.masterItemsList.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-item-action]');
      if (!btn) return;
      const action = btn.dataset.itemAction;
      const id = btn.dataset.id;
      const item = await getItemById(id);
      if (!item) return;

      if (action === 'edit') {
        openMasterItemModal(item);
      } else if (action === 'delete') {
        const ok = await showConfirm({
          title: `Delete "${item.name}"?`,
          confirmLabel: 'Delete',
          danger: true,
          html: `<p>Remove <strong>${escapeHtml(item.name)}</strong> from Item List? Previously saved bills will not be affected.</p>`
        });
        if (ok) {
          await deleteMasterItem(id);
          await refreshMetadata();
          renderMasterItems();
          showToast(`Deleted item ${item.name}`);
        }
      }
    });

    // Debtor List search & row actions
    els.inputSearchDebtors.addEventListener('input', (e) => {
      state.debtorSearchQuery = e.target.value;
      renderMasterDebtors();
    });

    els.masterDebtorsList.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-debtor-action]');
      if (!btn) return;
      const action = btn.dataset.debtorAction;
      const id = btn.dataset.id;
      const debtor = await getDebtorById(id);
      if (!debtor) return;

      if (action === 'edit') {
        openMasterDebtorModal(debtor);
      } else if (action === 'delete') {
        const ok = await showConfirm({
          title: `Delete "${debtor.name}"?`,
          confirmLabel: 'Delete',
          danger: true,
          html: `<p>Remove <strong>${escapeHtml(debtor.name)}</strong> from Debtor List? Previously saved quotations will never be deleted or changed.</p>`
        });
        if (ok) {
          await deleteMasterDebtor(id);
          await refreshMetadata();
          renderMasterDebtors();
          showToast(`Deleted debtor ${debtor.name}`);
        }
      }
    });

    // Backup & Restore
    document.getElementById('btn-export-backup').addEventListener('click', handleExportBackup);
    document.getElementById('btn-choose-restore').addEventListener('click', () => {
      els.inputRestoreFile.click();
    });
    els.inputRestoreFile.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleRestoreFileSelected(file);
    });

    const syncNetworkBadge = () => {
      els.offlinePill.textContent = navigator.onLine ? 'Offline Ready' : 'Offline Mode';
    };
    window.addEventListener('online', syncNetworkBadge);
    window.addEventListener('offline', syncNetworkBadge);
    syncNetworkBadge();

    // PWA Install Prompt handling (Android Chrome / Edge)
    let deferredInstallPrompt = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (els.btnInstallApp) {
        els.btnInstallApp.classList.remove('hidden');
      }
    });

    if (els.btnInstallApp) {
      els.btnInstallApp.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        try {
          await deferredInstallPrompt.userChoice;
        } catch {}
        deferredInstallPrompt = null;
        els.btnInstallApp.classList.add('hidden');
      });
    }

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (els.btnInstallApp) {
        els.btnInstallApp.classList.add('hidden');
      }
      showToast('App installed for offline use');
    });
  }

  async function init() {
    try {
      bindEvents();
      await refreshMetadata();
      if (QApp.db.isMemoryFallback && QApp.db.isMemoryFallback()) {
        showToast('IndexedDB unavailable here; using session memory.');
      }
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(() => {});
      }
    } catch (err) {
      showToast(err && err.message ? err.message : 'Initialization error');
    }

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
