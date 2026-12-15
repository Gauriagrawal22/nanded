/**
 * Offline IndexedDB storage for settings, quotations, reusable items, debtors, and payments.
 * All readwrite transactions chain requests synchronously inside IDB onsuccess
 * callbacks (no await inside active transactions) to prevent TransactionInactiveError.
 */
(function (global) {
  const QApp = (global.QApp = global.QApp || {});
  const {
    calculateTotals,
    formatInvoiceNumber,
    generateId,
    normalizeNameKey,
    parseInvoiceSequence,
    round2,
    todayISO
  } = QApp.utils;

  const DB_NAME = 'quotation_maker_offline_db';
  const DB_VERSION = 3;
  const STORE_SETTINGS = 'settings';
  const STORE_QUOTATIONS = 'quotations';
  const STORE_ITEMS = 'items';
  const STORE_DEBTORS = 'debtors';
  const STORE_PAYMENTS = 'payments';

  const SETTING_SHOP_NAME = 'shopName';
  const SETTING_LAST_INVOICE_SEQ = 'lastInvoiceSeq';

  let dbPromise = null;
  let usingMemoryFallback = false;

  const memStores = {
    settings: new Map(),
    quotations: new Map(),
    items: new Map(),
    debtors: new Map(),
    payments: new Map()
  };

  function createMemoryAdapter() {
    usingMemoryFallback = true;
    return {
      __isMemory: true,
      transaction(storeNames) {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        const tx = { oncomplete: null, onerror: null, onabort: null };
        let pending = 0;
        let finished = false;
        const maybeComplete = () => {
          if (!finished && pending === 0) {
            finished = true;
            Promise.resolve().then(() => tx.oncomplete && tx.oncomplete());
          }
        };
        Promise.resolve().then(maybeComplete);

        tx.objectStore = (name) => {
          const map = memStores[names.includes(name) ? name : name];
          const enqueue = (fn) => {
            pending += 1;
            const req = { result: undefined, error: null, onsuccess: null, onerror: null };
            Promise.resolve().then(() => {
              try {
                req.result = fn();
                if (req.onsuccess) req.onsuccess({ target: req });
              } catch (err) {
                req.error = err;
                if (req.onerror) req.onerror({ target: req });
              } finally {
                pending -= 1;
                maybeComplete();
              }
            });
            return req;
          };
          return {
            get: (key) => enqueue(() => map.get(key)),
            getAll: () => enqueue(() => Array.from(map.values())),
            put: (rec) => enqueue(() => {
              const key = name === STORE_SETTINGS ? rec.key : rec.id;
              map.set(key, rec);
              return key;
            }),
            delete: (key) => enqueue(() => {
              map.delete(key);
              return undefined;
            }),
            index: (idxName) => ({
              get: (val) => enqueue(() => {
                for (const rec of map.values()) {
                  if (rec && rec[idxName] === val) return rec;
                }
                return undefined;
              }),
              getAll: (val) => enqueue(() => {
                const res = [];
                for (const rec of map.values()) {
                  if (rec && rec[idxName] === val) res.push(rec);
                }
                return res;
              })
            })
          };
        };
        return tx;
      }
    };
  }

  function openDatabase() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(createMemoryAdapter());
        return;
      }

      let settled = false;
      const fallbackTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          dbPromise = null;
          resolve(createMemoryAdapter());
        }
      }, 2500);

      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);

        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
            db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(STORE_QUOTATIONS)) {
            const store = db.createObjectStore(STORE_QUOTATIONS, { keyPath: 'id' });
            store.createIndex('invoiceNo', 'invoiceNo', { unique: true });
            store.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_ITEMS)) {
            const itemStore = db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
            itemStore.createIndex('normalizedName', 'normalizedName', { unique: true });
            itemStore.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_DEBTORS)) {
            const debtorStore = db.createObjectStore(STORE_DEBTORS, { keyPath: 'id' });
            debtorStore.createIndex('normalizedName', 'normalizedName', { unique: true });
            debtorStore.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_PAYMENTS)) {
            const payStore = db.createObjectStore(STORE_PAYMENTS, { keyPath: 'id' });
            payStore.createIndex('billId', 'billId', { unique: false });
            payStore.createIndex('date', 'date', { unique: false });
          }
        };

        req.onblocked = () => {
          if (!settled) {
            settled = true;
            clearTimeout(fallbackTimer);
            dbPromise = null;
            resolve(createMemoryAdapter());
          }
        };

        req.onsuccess = () => {
          if (settled) {
            try { req.result.close(); } catch {}
            return;
          }
          settled = true;
          clearTimeout(fallbackTimer);
          const db = req.result;
          usingMemoryFallback = false;
          db.onversionchange = () => {
            try { db.close(); } catch {}
            dbPromise = null;
          };
          resolve(db);
        };

        req.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(fallbackTimer);
            dbPromise = null;
            resolve(createMemoryAdapter());
          }
        };
      } catch {
        if (!settled) {
          settled = true;
          clearTimeout(fallbackTimer);
          dbPromise = null;
          resolve(createMemoryAdapter());
        }
      }
    });

    return dbPromise;
  }

  function allRequestsSync(requests, done, onError) {
    const results = new Array(requests.length);
    let remaining = requests.length;
    if (remaining === 0) {
      done(results);
      return;
    }
    requests.forEach((req, idx) => {
      req.onsuccess = () => {
        results[idx] = req.result;
        remaining -= 1;
        if (remaining === 0) {
          done(results);
        }
      };
      req.onerror = () => {
        if (onError) onError(req.error || new Error('IndexedDB request failed'));
      };
    });
  }

  async function runTx(storeNames, mode, executor) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      let resultValue;
      let rejected = false;

      const fail = (err) => {
        if (rejected) return;
        rejected = true;
        try { tx.abort(); } catch {}
        reject(err instanceof Error ? err : new Error(String(err || 'Database error')));
      };

      tx.oncomplete = () => {
        if (!rejected) resolve(resultValue);
      };
      tx.onerror = () => {
        if (!rejected) reject(tx.error || new Error('IndexedDB transaction failed'));
      };
      tx.onabort = () => {
        if (!rejected) reject(tx.error || new Error('IndexedDB transaction aborted'));
      };

      try {
        executor(
          tx,
          (val) => {
            resultValue = val;
          },
          fail
        );
      } catch (err) {
        fail(err);
      }
    });
  }

  /* ---------------- Settings ---------------- */

  function getSettings() {
    return runTx(STORE_SETTINGS, 'readonly', (tx, setResult, fail) => {
      const store = tx.objectStore(STORE_SETTINGS);
      allRequestsSync(
        [store.get(SETTING_SHOP_NAME), store.get(SETTING_LAST_INVOICE_SEQ)],
        ([shopRec, seqRec]) => {
          setResult({
            shopName: shopRec && typeof shopRec.value === 'string' ? shopRec.value : '',
            lastInvoiceSeq: seqRec && Number.isFinite(Number(seqRec.value)) ? Number(seqRec.value) : 0
          });
        },
        fail
      );
    });
  }

  function saveShopName(shopName) {
    const cleaned = String(shopName || '').trim();
    return runTx(STORE_SETTINGS, 'readwrite', (tx, setResult) => {
      tx.objectStore(STORE_SETTINGS).put({ key: SETTING_SHOP_NAME, value: cleaned });
      setResult(cleaned);
    });
  }

  /* ---------------- Quotations ---------------- */

  function getAllQuotations() {
    return runTx(STORE_QUOTATIONS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync(
        [tx.objectStore(STORE_QUOTATIONS).getAll()],
        ([all]) => {
          setResult(
            all.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''))
          );
        },
        fail
      );
    });
  }

  function getQuotationById(id) {
    return runTx(STORE_QUOTATIONS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync([tx.objectStore(STORE_QUOTATIONS).get(id)], ([rec]) => setResult(rec), fail);
    });
  }

  function computeNextAvailableInvoice(lastSeq, existingInvoiceSet, maxExistingSeq) {
    let candidateSeq = Math.max(Number(lastSeq) || 0, maxExistingSeq) + 1;
    let candidateNo = formatInvoiceNumber(candidateSeq);
    while (existingInvoiceSet.has(candidateNo)) {
      candidateSeq += 1;
      candidateNo = formatInvoiceNumber(candidateSeq);
    }
    return { seq: candidateSeq, invoiceNo: candidateNo };
  }

  function previewNextInvoiceNumber() {
    return runTx([STORE_SETTINGS, STORE_QUOTATIONS], 'readonly', (tx, setResult, fail) => {
      const settingsStore = tx.objectStore(STORE_SETTINGS);
      const qStore = tx.objectStore(STORE_QUOTATIONS);

      allRequestsSync(
        [settingsStore.get(SETTING_LAST_INVOICE_SEQ), qStore.getAll()],
        ([seqRec, allQuotations]) => {
          const lastSeq = seqRec ? Number(seqRec.value) || 0 : 0;
          const existingSet = new Set();
          let maxSeq = 0;

          for (const q of allQuotations) {
            if (q.invoiceNo) {
              existingSet.add(q.invoiceNo);
              maxSeq = Math.max(maxSeq, parseInvoiceSequence(q.invoiceNo));
            }
          }
          setResult(computeNextAvailableInvoice(lastSeq, existingSet, maxSeq).invoiceNo);
        },
        fail
      );
    });
  }

  function saveQuotation(payload) {
    return runTx([STORE_SETTINGS, STORE_QUOTATIONS], 'readwrite', (tx, setResult, fail) => {
      const settingsStore = tx.objectStore(STORE_SETTINGS);
      const qStore = tx.objectStore(STORE_QUOTATIONS);

      allRequestsSync(
        [
          settingsStore.get(SETTING_LAST_INVOICE_SEQ),
          settingsStore.get(SETTING_SHOP_NAME),
          qStore.getAll()
        ],
        ([seqRec, shopRec, allQuotations]) => {
          const totals = calculateTotals(payload.items);
          const now = new Date().toISOString();
          const currentShopName = (shopRec && shopRec.value) || payload.shopName || '';

          if (payload.id) {
            const existing = allQuotations.find((q) => q.id === payload.id);
            if (existing) {
              const updated = {
                ...existing,
                shopName: currentShopName,
                date: payload.date || existing.date || todayISO(),
                customerName: String(payload.customerName || '').trim(),
                customerPhone: String(payload.customerPhone || '').trim(),
                customerAddress: String(payload.customerAddress || '').trim(),
                notes: String(payload.notes || '').trim(),
                items: totals.items,
                totalQty: totals.totalQty,
                grandTotal: totals.grandTotal,
                amountInWords: totals.amountInWords,
                updatedAt: now
              };
              qStore.put(updated);
              setResult(updated);
              return;
            }
          }

          const lastSeq = seqRec ? Number(seqRec.value) || 0 : 0;
          const existingSet = new Set();
          let maxSeq = 0;
          for (const q of allQuotations) {
            if (q.invoiceNo) {
              existingSet.add(q.invoiceNo);
              maxSeq = Math.max(maxSeq, parseInvoiceSequence(q.invoiceNo));
            }
          }

          const next = computeNextAvailableInvoice(lastSeq, existingSet, maxSeq);
          const created = {
            id: generateId(),
            invoiceNo: next.invoiceNo,
            shopName: currentShopName,
            date: payload.date || todayISO(),
            customerName: String(payload.customerName || '').trim(),
            customerPhone: String(payload.customerPhone || '').trim(),
            customerAddress: String(payload.customerAddress || '').trim(),
            notes: String(payload.notes || '').trim(),
            items: totals.items,
            totalQty: totals.totalQty,
            grandTotal: totals.grandTotal,
            amountInWords: totals.amountInWords,
            createdAt: now,
            updatedAt: now
          };

          qStore.put(created);
          settingsStore.put({ key: SETTING_LAST_INVOICE_SEQ, value: next.seq });
          setResult(created);
        },
        fail
      );
    });
  }

  /**
   * Delete a quotation and all its linked payment entries in one transaction.
   */
  function deleteQuotation(id) {
    return runTx([STORE_QUOTATIONS, STORE_PAYMENTS], 'readwrite', (tx, setResult, fail) => {
      const qStore = tx.objectStore(STORE_QUOTATIONS);
      const payStore = tx.objectStore(STORE_PAYMENTS);
      const payIndex = payStore.index('billId');

      allRequestsSync(
        [payIndex.getAll(id)],
        ([linkedPayments]) => {
          qStore.delete(id);
          if (Array.isArray(linkedPayments)) {
            for (const p of linkedPayments) {
              payStore.delete(p.id);
            }
          }
          setResult(true);
        },
        fail
      );
    });
  }

  /* ---------------- Payments Store (Linked to billId) ---------------- */

  function sortPaymentsChrono(list) {
    return (Array.isArray(list) ? list : []).slice().sort((a, b) => {
      const dCmp = (a.date || '').localeCompare(b.date || '');
      if (dCmp !== 0) return dCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  }

  function getAllPayments() {
    return runTx(STORE_PAYMENTS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync(
        [tx.objectStore(STORE_PAYMENTS).getAll()],
        ([all]) => setResult(sortPaymentsChrono(all)),
        fail
      );
    });
  }

  function getPaymentsForBill(billId) {
    return runTx(STORE_PAYMENTS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync(
        [tx.objectStore(STORE_PAYMENTS).index('billId').getAll(billId)],
        ([list]) => setResult(sortPaymentsChrono(list)),
        fail
      );
    });
  }

  /**
   * Add or edit a payment entry for an existing bill in one atomic transaction.
   * Validates:
   * - Bill exists (never creates a new bill)
   * - Amount > 0
   * - Total received across all payments for this bill <= grandTotal
   */
  function savePayment({ id, billId, amount, date, mode, notes }) {
    const cleanAmount = round2(Number(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return Promise.reject(new Error('Payment amount must be greater than zero.'));
    }
    if (!billId) {
      return Promise.reject(new Error('Missing bill reference for payment.'));
    }

    const allowedModes = ['Cash', 'UPI', 'Bank Transfer', 'Other'];
    const cleanMode = allowedModes.includes(mode) ? mode : 'Cash';
    const cleanDate = date || todayISO();
    const cleanNotes = String(notes || '').trim();

    return runTx([STORE_QUOTATIONS, STORE_PAYMENTS], 'readwrite', (tx, setResult, fail) => {
      const qStore = tx.objectStore(STORE_QUOTATIONS);
      const payStore = tx.objectStore(STORE_PAYMENTS);
      const payIdx = payStore.index('billId');

      allRequestsSync(
        [qStore.get(billId), payIdx.getAll(billId)],
        ([bill, existingPayments]) => {
          if (!bill) {
            fail(new Error('Saved bill not found.'));
            return;
          }

          const billTotal = round2(Math.max(0, Number(bill.grandTotal) || 0));
          let otherReceived = 0;
          let existingEntry = null;

          for (const p of existingPayments || []) {
            if (id && p.id === id) {
              existingEntry = p;
            } else {
              otherReceived = round2(otherReceived + (Number(p.amount) || 0));
            }
          }

          const maxAllowed = round2(Math.max(0, billTotal - otherReceived));
          if (cleanAmount > maxAllowed) {
            fail(
              new Error(
                `Payment exceeds remaining balance (max allowed: ₹${maxAllowed.toLocaleString('en-IN')}).`
              )
            );
            return;
          }

          const now = new Date().toISOString();
          const record = {
            id: existingEntry ? existingEntry.id : generateId(),
            billId: bill.id,
            amount: cleanAmount,
            date: cleanDate,
            mode: cleanMode,
            notes: cleanNotes,
            createdAt: existingEntry ? existingEntry.createdAt : now,
            updatedAt: now
          };

          payStore.put(record);
          const updatedList = sortPaymentsChrono(
            (existingPayments || []).filter((p) => p.id !== record.id).concat(record)
          );
          setResult({ payment: record, bill, billPayments: updatedList });
        },
        fail
      );
    });
  }

  function deletePayment(paymentId) {
    return runTx(STORE_PAYMENTS, 'readwrite', (tx) => {
      tx.objectStore(STORE_PAYMENTS).delete(paymentId);
    });
  }

  /* ---------------- Reusable Master Item List ---------------- */

  function getAllItems() {
    return runTx(STORE_ITEMS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync(
        [tx.objectStore(STORE_ITEMS).getAll()],
        ([all]) => setResult(all.sort((a, b) => (a.name || '').localeCompare(b.name || ''))),
        fail
      );
    });
  }

  function getItemById(id) {
    return runTx(STORE_ITEMS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync([tx.objectStore(STORE_ITEMS).get(id)], ([rec]) => setResult(rec), fail);
    });
  }

  function saveMasterItem({ id, name, rate, unit }) {
    const cleanName = String(name || '').trim();
    const norm = normalizeNameKey(cleanName);
    if (!norm) {
      return Promise.reject(new Error('Item name cannot be empty.'));
    }

    return runTx(STORE_ITEMS, 'readwrite', (tx, setResult, fail) => {
      const store = tx.objectStore(STORE_ITEMS);
      const idx = store.index('normalizedName');
      const reqs = [idx.get(norm)];
      if (id) reqs.push(store.get(id));

      allRequestsSync(
        reqs,
        ([conflict, existing]) => {
          if (conflict && conflict.id !== id) {
            fail(new Error(`Item "${conflict.name}" already exists in Item List.`));
            return;
          }

          const now = new Date().toISOString();
          const record = {
            id: existing ? existing.id : generateId(),
            name: cleanName,
            normalizedName: norm,
            rate: round2(Math.max(0, Number(rate) || 0)),
            unit: String(unit || '').trim(),
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now
          };

          store.put(record);
          setResult(record);
        },
        fail
      );
    });
  }

  function syncItemsFromQuotation(items) {
    const valid = (Array.isArray(items) ? items : []).filter((it) => normalizeNameKey(it.name));
    if (valid.length === 0) return Promise.resolve([]);

    return runTx(STORE_ITEMS, 'readwrite', (tx, setResult, fail) => {
      const store = tx.objectStore(STORE_ITEMS);
      allRequestsSync(
        [store.getAll()],
        ([allExisting]) => {
          const byNorm = new Map();
          for (const rec of allExisting) {
            if (rec.normalizedName) byNorm.set(rec.normalizedName, rec);
          }

          const now = new Date().toISOString();
          for (const item of valid) {
            const cleanName = String(item.name || '').trim();
            const norm = normalizeNameKey(cleanName);
            const itemRate = round2(Math.max(0, Number(item.rate) || 0));
            const itemUnit = String(item.unit || '').trim();

            const existing = byNorm.get(norm);
            if (!existing) {
              const created = {
                id: generateId(),
                name: cleanName,
                normalizedName: norm,
                rate: itemRate,
                unit: itemUnit,
                createdAt: now,
                updatedAt: now
              };
              store.put(created);
              byNorm.set(norm, created);
            } else {
              const rateChanged = itemRate > 0 && itemRate !== round2(Number(existing.rate) || 0);
              const unitChanged = Boolean(itemUnit) && itemUnit !== String(existing.unit || '').trim();
              if (rateChanged || unitChanged) {
                const updated = {
                  ...existing,
                  rate: rateChanged ? itemRate : existing.rate,
                  unit: unitChanged ? itemUnit : existing.unit || '',
                  updatedAt: now
                };
                store.put(updated);
                byNorm.set(norm, updated);
              }
            }
          }

          setResult(Array.from(byNorm.values()).sort((a, b) => (a.name || '').localeCompare(b.name || '')));
        },
        fail
      );
    });
  }

  function deleteMasterItem(id) {
    return runTx(STORE_ITEMS, 'readwrite', (tx) => {
      tx.objectStore(STORE_ITEMS).delete(id);
    });
  }

  /* ---------------- Reusable Master Debtor List ---------------- */

  function getAllDebtors() {
    return runTx(STORE_DEBTORS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync(
        [tx.objectStore(STORE_DEBTORS).getAll()],
        ([all]) => setResult(all.sort((a, b) => (a.name || '').localeCompare(b.name || ''))),
        fail
      );
    });
  }

  function getDebtorById(id) {
    return runTx(STORE_DEBTORS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync([tx.objectStore(STORE_DEBTORS).get(id)], ([rec]) => setResult(rec), fail);
    });
  }

  function findDebtorByName(name) {
    const norm = normalizeNameKey(name);
    if (!norm) return Promise.resolve(null);
    return runTx(STORE_DEBTORS, 'readonly', (tx, setResult, fail) => {
      allRequestsSync(
        [tx.objectStore(STORE_DEBTORS).index('normalizedName').get(norm)],
        ([rec]) => setResult(rec || null),
        fail
      );
    });
  }

  function saveMasterDebtor({ id, name, address, phone }) {
    const cleanName = String(name || '').trim();
    const norm = normalizeNameKey(cleanName);
    if (!norm) {
      return Promise.reject(new Error('Debtor / customer name cannot be empty.'));
    }

    return runTx(STORE_DEBTORS, 'readwrite', (tx, setResult, fail) => {
      const store = tx.objectStore(STORE_DEBTORS);
      const idx = store.index('normalizedName');
      const reqs = [idx.get(norm)];
      if (id) reqs.push(store.get(id));

      allRequestsSync(
        reqs,
        ([conflict, existing]) => {
          if (conflict && conflict.id !== id) {
            fail(new Error(`Customer "${conflict.name}" already exists in Debtor List.`));
            return;
          }

          const now = new Date().toISOString();
          const record = {
            id: existing ? existing.id : generateId(),
            name: cleanName,
            normalizedName: norm,
            address: String(address || '').trim(),
            phone: String(phone || '').trim(),
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now
          };

          store.put(record);
          setResult(record);
        },
        fail
      );
    });
  }

  function deleteMasterDebtor(id) {
    return runTx(STORE_DEBTORS, 'readwrite', (tx) => {
      tx.objectStore(STORE_DEBTORS).delete(id);
    });
  }

  /* ---------------- Combined Snapshot & Backup/Restore ---------------- */

  function getAppSnapshot() {
    return runTx(
      [STORE_SETTINGS, STORE_QUOTATIONS, STORE_ITEMS, STORE_DEBTORS, STORE_PAYMENTS],
      'readonly',
      (tx, setResult, fail) => {
        const settingsStore = tx.objectStore(STORE_SETTINGS);
        allRequestsSync(
          [
            settingsStore.get(SETTING_SHOP_NAME),
            settingsStore.get(SETTING_LAST_INVOICE_SEQ),
            tx.objectStore(STORE_QUOTATIONS).getAll(),
            tx.objectStore(STORE_ITEMS).getAll(),
            tx.objectStore(STORE_DEBTORS).getAll(),
            tx.objectStore(STORE_PAYMENTS).getAll()
          ],
          ([shopRec, seqRec, quotations, items, debtors, payments]) => {
            setResult({
              settings: {
                shopName: shopRec && typeof shopRec.value === 'string' ? shopRec.value : '',
                lastInvoiceSeq: seqRec && Number.isFinite(Number(seqRec.value)) ? Number(seqRec.value) : 0
              },
              quotations: quotations.sort((a, b) =>
                (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
              ),
              items: items.sort((a, b) => (a.name || '').localeCompare(b.name || '')),
              debtors: debtors.sort((a, b) => (a.name || '').localeCompare(b.name || '')),
              payments: sortPaymentsChrono(payments)
            });
          },
          fail
        );
      }
    );
  }

  async function exportBackupData() {
    const snap = await getAppSnapshot();
    return {
      app: 'QuotationMakerOffline',
      version: 3,
      exportedAt: new Date().toISOString(),
      settings: snap.settings,
      quotations: snap.quotations,
      items: snap.items,
      debtors: snap.debtors,
      payments: snap.payments
    };
  }

  async function inspectBackupData(rawData) {
    if (!rawData || typeof rawData !== 'object' || !Array.isArray(rawData.quotations)) {
      throw new Error('Invalid backup file format. Expected a JSON backup with a quotations list.');
    }

    const snap = await getAppSnapshot();
    const existing = snap.quotations;
    const existingItems = snap.items;
    const existingDebtors = snap.debtors;
    const existingPayments = snap.payments;

    const existingInvoices = new Set(existing.map((q) => q.invoiceNo).filter(Boolean));
    const seenInBackup = new Set();

    let duplicateCount = 0;
    let newCount = 0;

    for (const item of rawData.quotations) {
      if (!item || typeof item !== 'object') continue;
      const inv = String(item.invoiceNo || '').trim();
      if (!inv || existingInvoices.has(inv) || seenInBackup.has(inv)) {
        duplicateCount += 1;
      } else {
        newCount += 1;
        seenInBackup.add(inv);
      }
    }

    const existingItemNorms = new Set(existingItems.map((i) => i.normalizedName));
    const backupItems = Array.isArray(rawData.items) ? rawData.items : [];
    const newItemCount = backupItems.filter((i) => {
      const norm = normalizeNameKey(i && i.name);
      return norm && !existingItemNorms.has(norm);
    }).length;

    const existingDebtorNorms = new Set(existingDebtors.map((d) => d.normalizedName));
    const backupDebtors = Array.isArray(rawData.debtors) ? rawData.debtors : [];
    const newDebtorCount = backupDebtors.filter((d) => {
      const norm = normalizeNameKey(d && d.name);
      return norm && !existingDebtorNorms.has(norm);
    }).length;

    const existingPaymentIds = new Set(existingPayments.map((p) => p.id));
    const backupPayments = Array.isArray(rawData.payments) ? rawData.payments : [];
    const newPaymentCount = backupPayments.filter((p) => p && p.id && !existingPaymentIds.has(p.id)).length;

    const backupShopName =
      rawData.settings && typeof rawData.settings.shopName === 'string'
        ? rawData.settings.shopName.trim()
        : '';

    return {
      totalInBackup: rawData.quotations.length,
      newCount,
      duplicateCount,
      existingCount: existing.length,
      itemsInBackup: backupItems.length,
      newItemCount,
      debtorsInBackup: backupDebtors.length,
      newDebtorCount,
      paymentsInBackup: backupPayments.length,
      newPaymentCount,
      backupShopName
    };
  }

  function restoreBackupData(rawData) {
    if (!rawData || typeof rawData !== 'object' || !Array.isArray(rawData.quotations)) {
      return Promise.reject(new Error('Invalid backup file format.'));
    }

    return runTx(
      [STORE_SETTINGS, STORE_QUOTATIONS, STORE_ITEMS, STORE_DEBTORS, STORE_PAYMENTS],
      'readwrite',
      (tx, setResult, fail) => {
        const settingsStore = tx.objectStore(STORE_SETTINGS);
        const qStore = tx.objectStore(STORE_QUOTATIONS);
        const itemStore = tx.objectStore(STORE_ITEMS);
        const debtorStore = tx.objectStore(STORE_DEBTORS);
        const payStore = tx.objectStore(STORE_PAYMENTS);

        allRequestsSync(
          [
            settingsStore.get(SETTING_LAST_INVOICE_SEQ),
            settingsStore.get(SETTING_SHOP_NAME),
            qStore.getAll(),
            itemStore.getAll(),
            debtorStore.getAll(),
            payStore.getAll()
          ],
          ([seqRec, shopRec, existingQuotations, existingItems, existingDebtors, existingPayments]) => {
            const existingIds = new Set(existingQuotations.map((q) => q.id));
            const existingInvoices = new Set(existingQuotations.map((q) => q.invoiceNo).filter(Boolean));
            const billIdMap = new Map();

            let maxSeq = Math.max(
              seqRec ? Number(seqRec.value) || 0 : 0,
              rawData.settings ? Number(rawData.settings.lastInvoiceSeq) || 0 : 0
            );

            for (const q of existingQuotations) {
              maxSeq = Math.max(maxSeq, parseInvoiceSequence(q.invoiceNo));
            }

            const backupShop =
              rawData.settings && typeof rawData.settings.shopName === 'string'
                ? rawData.settings.shopName.trim()
                : '';
            const currentShop = shopRec && typeof shopRec.value === 'string' ? shopRec.value : '';
            const finalShopName = backupShop || currentShop;
            if (backupShop) {
              settingsStore.put({ key: SETTING_SHOP_NAME, value: backupShop });
            }

            let importedCount = 0;
            let renumberedCount = 0;
            const now = new Date().toISOString();

            for (const rawItem of rawData.quotations) {
              if (!rawItem || typeof rawItem !== 'object') continue;

              const origId = String(rawItem.id || '').trim();
              let invoiceNo = String(rawItem.invoiceNo || '').trim();
              if (!invoiceNo || existingInvoices.has(invoiceNo)) {
                const next = computeNextAvailableInvoice(maxSeq, existingInvoices, maxSeq);
                invoiceNo = next.invoiceNo;
                maxSeq = next.seq;
                renumberedCount += 1;
              } else {
                maxSeq = Math.max(maxSeq, parseInvoiceSequence(invoiceNo));
              }
              existingInvoices.add(invoiceNo);

              let id = origId;
              if (!id || existingIds.has(id)) {
                id = generateId();
              }
              existingIds.add(id);
              if (origId) {
                billIdMap.set(origId, id);
              }

              const totals = calculateTotals(rawItem.items);
              const record = {
                id,
                invoiceNo,
                shopName: String(rawItem.shopName || finalShopName || '').trim(),
                date: rawItem.date || todayISO(),
                customerName: String(rawItem.customerName || '').trim(),
                customerPhone: String(rawItem.customerPhone || '').trim(),
                customerAddress: String(rawItem.customerAddress || '').trim(),
                notes: String(rawItem.notes || '').trim(),
                items: totals.items,
                totalQty: totals.totalQty,
                grandTotal: totals.grandTotal,
                amountInWords: totals.amountInWords,
                createdAt: rawItem.createdAt || now,
                updatedAt: rawItem.updatedAt || now
              };

              qStore.put(record);
              importedCount += 1;
            }

            settingsStore.put({ key: SETTING_LAST_INVOICE_SEQ, value: maxSeq });

            // Restore items
            const itemByNorm = new Map(existingItems.map((it) => [it.normalizedName, it]));
            const itemIds = new Set(existingItems.map((it) => it.id));
            let importedItemsCount = 0;

            if (Array.isArray(rawData.items)) {
              for (const rawIt of rawData.items) {
                if (!rawIt || typeof rawIt !== 'object') continue;
                const cleanName = String(rawIt.name || '').trim();
                const norm = normalizeNameKey(cleanName);
                if (!norm || itemByNorm.has(norm)) continue;

                let itemId = String(rawIt.id || '').trim();
                if (!itemId || itemIds.has(itemId)) itemId = generateId();
                itemIds.add(itemId);

                const rec = {
                  id: itemId,
                  name: cleanName,
                  normalizedName: norm,
                  rate: round2(Math.max(0, Number(rawIt.rate) || 0)),
                  unit: String(rawIt.unit || '').trim(),
                  createdAt: rawIt.createdAt || now,
                  updatedAt: rawIt.updatedAt || now
                };
                itemStore.put(rec);
                itemByNorm.set(norm, rec);
                importedItemsCount += 1;
              }
            }

            // Restore debtors
            const debtorByNorm = new Map(existingDebtors.map((d) => [d.normalizedName, d]));
            const debtorIds = new Set(existingDebtors.map((d) => d.id));
            let importedDebtorsCount = 0;

            if (Array.isArray(rawData.debtors)) {
              for (const rawDeb of rawData.debtors) {
                if (!rawDeb || typeof rawDeb !== 'object') continue;
                const cleanName = String(rawDeb.name || '').trim();
                const norm = normalizeNameKey(cleanName);
                if (!norm || debtorByNorm.has(norm)) continue;

                let debId = String(rawDeb.id || '').trim();
                if (!debId || debtorIds.has(debId)) debId = generateId();
                debtorIds.add(debId);

                const rec = {
                  id: debId,
                  name: cleanName,
                  normalizedName: norm,
                  address: String(rawDeb.address || '').trim(),
                  phone: String(rawDeb.phone || '').trim(),
                  createdAt: rawDeb.createdAt || now,
                  updatedAt: rawDeb.updatedAt || now
                };
                debtorStore.put(rec);
                debtorByNorm.set(norm, rec);
                importedDebtorsCount += 1;
              }
            }

            // Restore payments linked to restored or existing bill IDs (skipping exact duplicate IDs)
            const paymentIds = new Set(existingPayments.map((p) => p.id));
            let importedPaymentsCount = 0;

            if (Array.isArray(rawData.payments)) {
              for (const rawPay of rawData.payments) {
                if (!rawPay || typeof rawPay !== 'object') continue;
                const origPayId = String(rawPay.id || '').trim();
                if (origPayId && paymentIds.has(origPayId)) continue;

                const mappedBillId = billIdMap.get(rawPay.billId) || (existingIds.has(rawPay.billId) ? rawPay.billId : null);
                if (!mappedBillId) continue;

                const amt = round2(Number(rawPay.amount) || 0);
                if (amt <= 0) continue;

                const payId = origPayId || generateId();
                paymentIds.add(payId);

                const rec = {
                  id: payId,
                  billId: mappedBillId,
                  amount: amt,
                  date: rawPay.date || todayISO(),
                  mode: String(rawPay.mode || 'Cash'),
                  notes: String(rawPay.notes || '').trim(),
                  createdAt: rawPay.createdAt || now,
                  updatedAt: rawPay.updatedAt || now
                };
                payStore.put(rec);
                importedPaymentsCount += 1;
              }
            }

            setResult({
              importedCount,
              renumberedCount,
              importedItemsCount,
              importedDebtorsCount,
              importedPaymentsCount,
              shopName: finalShopName
            });
          },
          fail
        );
      }
    );
  }

  QApp.db = {
    isMemoryFallback: () => usingMemoryFallback,
    getAppSnapshot,
    getSettings,
    saveShopName,
    getAllQuotations,
    getQuotationById,
    previewNextInvoiceNumber,
    saveQuotation,
    deleteQuotation,
    getAllPayments,
    getPaymentsForBill,
    savePayment,
    deletePayment,
    getAllItems,
    getItemById,
    saveMasterItem,
    syncItemsFromQuotation,
    deleteMasterItem,
    getAllDebtors,
    getDebtorById,
    findDebtorByName,
    saveMasterDebtor,
    deleteMasterDebtor,
    exportBackupData,
    inspectBackupData,
    restoreBackupData
  };
})(typeof window !== 'undefined' ? window : globalThis);
