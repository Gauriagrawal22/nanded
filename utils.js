/**
 * Formatting, validation, and Indian Rupee amount-in-words utilities.
 */
(function (global) {
  const QApp = (global.QApp = global.QApp || {});

  const ONES = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];

  const TENS = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  function threeDigitsToWords(num) {
    let words = '';
    const hundreds = Math.floor(num / 100);
    const remainder = num % 100;

    if (hundreds > 0) {
      words += `${ONES[hundreds]} Hundred`;
      if (remainder > 0) words += ' ';
    }

    if (remainder > 0) {
      if (remainder < 20) {
        words += ONES[remainder];
      } else {
        words += TENS[Math.floor(remainder / 10)];
        if (remainder % 10 > 0) {
          words += ` ${ONES[remainder % 10]}`;
        }
      }
    }

    return words.trim();
  }

  function integerToIndianWords(n) {
    if (n === 0) return 'Zero';

    const parts = [];
    const crores = Math.floor(n / 10000000);
    let rem = n % 10000000;

    if (crores > 0) {
      const croreWords = crores >= 100 ? integerToIndianWords(crores) : threeDigitsToWords(crores);
      parts.push(`${croreWords} Crore`);
    }

    const lakhs = Math.floor(rem / 100000);
    rem %= 100000;
    if (lakhs > 0) {
      parts.push(`${threeDigitsToWords(lakhs)} Lakh`);
    }

    const thousands = Math.floor(rem / 1000);
    rem %= 1000;
    if (thousands > 0) {
      parts.push(`${threeDigitsToWords(thousands)} Thousand`);
    }

    if (rem > 0) {
      parts.push(threeDigitsToWords(rem));
    }

    return parts.join(' ').trim();
  }

  function amountToIndianWords(amount) {
    const safe = Math.max(0, Number(amount) || 0);
    const rounded = Math.round(safe * 100) / 100;
    const rupees = Math.floor(rounded);
    const paise = Math.round((rounded - rupees) * 100);

    const finalRupees = paise === 100 ? rupees + 1 : rupees;
    const finalPaise = paise === 100 ? 0 : paise;

    const rupeeWords = integerToIndianWords(finalRupees);
    if (finalPaise > 0) {
      const paiseWords = threeDigitsToWords(finalPaise);
      return `INR ${rupeeWords} and ${paiseWords} Paise Only.`;
    }
    return `INR ${rupeeWords} Only.`;
  }

  function formatINR(amount, forceDecimals) {
    const num = Math.round((Number(amount) || 0) * 100) / 100;
    const hasFraction = Math.abs(num - Math.round(num)) > 0.001;
    const digits = forceDecimals || hasFraction ? 2 : 0;

    try {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: digits,
        maximumFractionDigits: 2
      }).format(num);
    } catch {
      return `₹${num.toFixed(digits)}`;
    }
  }

  function formatNumber(value) {
    const num = Math.round((Number(value) || 0) * 100) / 100;
    return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
  }

  function round2(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
  }

  function formatDateDisplay(isoDate) {
    if (!isoDate) return '';
    const parts = String(isoDate).split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return String(isoDate);
  }

  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatInvoiceNumber(seq) {
    const num = Math.max(1, Math.floor(Number(seq) || 1));
    return `INV-${String(num).padStart(4, '0')}`;
  }

  function parseInvoiceSequence(invoiceNo) {
    if (!invoiceNo) return 0;
    const match = String(invoiceNo).match(/(\d+)\s*$/);
    return match ? parseInt(match[1], 10) || 0 : 0;
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `q_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function normalizeNameKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  function formatQtyWithUnit(qty, unit) {
    const qtyStr = formatNumber(qty);
    const cleanUnit = String(unit || '').trim();
    return cleanUnit ? `${qtyStr} ${cleanUnit}` : qtyStr;
  }

  function calculateTotals(items) {
    let totalQty = 0;
    let grandTotal = 0;

    const normalized = (Array.isArray(items) ? items : []).map((item) => {
      const qty = Math.max(0, Number(item.qty) || 0);
      const rate = Math.max(0, Number(item.rate) || 0);
      const amount = round2(qty * rate);
      totalQty = round2(totalQty + qty);
      grandTotal = round2(grandTotal + amount);
      return {
        name: String(item.name || '').trim(),
        qty,
        unit: String(item.unit || '').trim(),
        rate,
        amount
      };
    });

    return {
      items: normalized,
      totalQty,
      grandTotal,
      amountInWords: amountToIndianWords(grandTotal)
    };
  }

  function computeBillPaymentSummary(grandTotal, billPayments) {
    const total = round2(Math.max(0, Number(grandTotal) || 0));
    const list = Array.isArray(billPayments) ? billPayments : [];
    let received = 0;
    for (const p of list) {
      received = round2(received + Math.max(0, Number(p && p.amount) || 0));
    }
    const balance = round2(Math.max(0, total - received));

    let status = 'Unpaid';
    if (received > 0 && balance > 0) {
      status = 'Partially Paid';
    } else if ((total > 0 && balance === 0 && received >= total) || (total === 0 && received > 0)) {
      status = 'Paid';
    }

    return {
      total,
      received,
      balance,
      status
    };
  }

  QApp.utils = {
    amountToIndianWords,
    formatINR,
    formatNumber,
    formatQtyWithUnit,
    normalizeNameKey,
    computeBillPaymentSummary,
    round2,
    formatDateDisplay,
    todayISO,
    formatInvoiceNumber,
    parseInvoiceSequence,
    generateId,
    calculateTotals
  };
})(typeof window !== 'undefined' ? window : globalThis);
