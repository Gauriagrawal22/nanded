/**
 * Self-contained 100% offline A4 PDF generator (Canvas -> JPEG -> PDF 1.4).
 * Zero external libraries or network calls required.
 */
(function (global) {
  const QApp = (global.QApp = global.QApp || {});
  const {
    amountToIndianWords,
    calculateTotals,
    formatDateDisplay,
    formatINR,
    formatNumber,
    formatQtyWithUnit,
    round2
  } = QApp.utils;

  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MARGIN_X = 96;
  const MARGIN_TOP = 96;
  const MARGIN_BOTTOM = 100;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

  function wrapText(ctx, text, maxWidth) {
    const raw = String(text || '').trim();
    if (!raw) return [''];

    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/);
      let current = '';

      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width <= maxWidth) {
          current = test;
        } else {
          if (current) lines.push(current);
          if (ctx.measureText(word).width > maxWidth) {
            let chunk = '';
            for (const ch of word) {
              if (ctx.measureText(chunk + ch).width <= maxWidth) {
                chunk += ch;
              } else {
                if (chunk) lines.push(chunk);
                chunk = ch;
              }
            }
            current = chunk;
          } else {
            current = word;
          }
        }
      }
      lines.push(current);
    }

    return lines;
  }

  function createA4Canvas() {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    return { canvas, ctx };
  }

  function drawHeader(ctx, quotation, shopName) {
    let y = MARGIN_TOP;

    const displayShop = (shopName || quotation.shopName || 'MY SHOP').trim();
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 46px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const shopLines = wrapText(ctx, displayShop.toUpperCase(), CONTENT_W - 40);
    for (const line of shopLines) {
      ctx.fillText(line, PAGE_W / 2, y);
      y += 56;
    }

    y += 10;

    ctx.fillStyle = '#1e293b';
    ctx.font = `700 32px ${FONT_FAMILY}`;
    ctx.fillText('QUOTATION', PAGE_W / 2, y);
    y += 46;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, y);
    ctx.lineTo(PAGE_W - MARGIN_X, y);
    ctx.stroke();
    y += 28;

    const leftW = Math.floor(CONTENT_W * 0.58);
    const rightEdge = MARGIN_X + CONTENT_W;

    ctx.textAlign = 'left';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#475569';
    ctx.fillText('TO:', MARGIN_X, y);

    let leftY = y + 32;
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 26px ${FONT_FAMILY}`;
    const custNameLines = wrapText(ctx, quotation.customerName || 'Walk-in Customer', leftW - 16);
    for (const line of custNameLines) {
      ctx.fillText(line, MARGIN_X, leftY);
      leftY += 34;
    }

    ctx.font = `400 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#334155';
    if (quotation.customerPhone) {
      ctx.fillText(`Phone: ${quotation.customerPhone}`, MARGIN_X, leftY);
      leftY += 30;
    }
    if (quotation.customerAddress) {
      const addrLines = wrapText(ctx, quotation.customerAddress, leftW - 16);
      for (const line of addrLines) {
        ctx.fillText(line, MARGIN_X, leftY);
        leftY += 30;
      }
    }

    let rightY = y;
    ctx.textAlign = 'right';
    ctx.font = `700 24px ${FONT_FAMILY}`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText(`Quotation No: ${quotation.invoiceNo || '-'}`, rightEdge, rightY);
    rightY += 36;

    ctx.font = `500 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#334155';
    ctx.fillText(`Date: ${formatDateDisplay(quotation.date)}`, rightEdge, rightY);
    rightY += 34;

    y = Math.max(leftY, rightY, y + 80) + 22;

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, y);
    ctx.lineTo(PAGE_W - MARGIN_X, y);
    ctx.stroke();

    return y + 26;
  }

  function getColumnLayout() {
    const wSr = 86;
    const wQty = 176;
    const wRate = 236;
    const wAmount = 256;
    const wDesc = CONTENT_W - wSr - wQty - wRate - wAmount;

    return [
      { key: 'sr', label: 'Sr.', x: MARGIN_X, w: wSr, align: 'center' },
      { key: 'name', label: 'Product / Description', x: MARGIN_X + wSr, w: wDesc, align: 'left' },
      { key: 'qty', label: 'Qty', x: MARGIN_X + wSr + wDesc, w: wQty, align: 'right' },
      { key: 'rate', label: 'Rate (₹)', x: MARGIN_X + wSr + wDesc + wQty, w: wRate, align: 'right' },
      { key: 'amount', label: 'Amount (₹)', x: MARGIN_X + wSr + wDesc + wQty + wRate, w: wAmount, align: 'right' }
    ];
  }

  function drawTableHeader(ctx, y, cols) {
    const rowH = 54;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(MARGIN_X, y, CONTENT_W, rowH);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, rowH);

    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < cols.length; i++) {
      const col = cols[i];
      if (i > 0) {
        ctx.beginPath();
        ctx.moveTo(col.x, y);
        ctx.lineTo(col.x, y + rowH);
        ctx.stroke();
      }
      ctx.textAlign = col.align;
      const textX =
        col.align === 'center'
          ? col.x + col.w / 2
          : col.align === 'right'
            ? col.x + col.w - 16
            : col.x + 16;
      ctx.fillText(col.label, textX, y + rowH / 2);
    }

    return y + rowH;
  }

  function drawTableRow(ctx, y, cols, item, index) {
    ctx.font = `400 22px ${FONT_FAMILY}`;
    const descLines = wrapText(ctx, item.name || '-', cols[1].w - 32);
    const lineH = 30;
    const rowH = Math.max(52, descLines.length * lineH + 22);

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, rowH);

    for (let i = 1; i < cols.length; i++) {
      ctx.beginPath();
      ctx.moveTo(cols[i].x, y);
      ctx.lineTo(cols[i].x, y + rowH);
      ctx.stroke();
    }

    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'top';

    ctx.textAlign = 'center';
    ctx.fillText(String(index + 1), cols[0].x + cols[0].w / 2, y + 14);

    ctx.textAlign = 'left';
    let textY = y + 14;
    for (const line of descLines) {
      ctx.fillText(line, cols[1].x + 16, textY);
      textY += lineH;
    }

    ctx.textAlign = 'right';
    ctx.fillText(formatQtyWithUnit(item.qty, item.unit), cols[2].x + cols[2].w - 16, y + 14);
    ctx.fillText(formatINR(item.rate), cols[3].x + cols[3].w - 16, y + 14);

    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillText(formatINR(item.amount), cols[4].x + cols[4].w - 16, y + 14);

    return y + rowH;
  }

  function drawTotalsAndFooter(ctx, y, cols, totals, quotation, shopName) {
    const rowH = 58;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(MARGIN_X, y, CONTENT_W, rowH);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, rowH);

    for (let i = 2; i < cols.length; i++) {
      ctx.beginPath();
      ctx.moveTo(cols[i].x, y);
      ctx.lineTo(cols[i].x, y + rowH);
      ctx.stroke();
    }

    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'middle';
    ctx.font = `700 23px ${FONT_FAMILY}`;

    ctx.textAlign = 'right';
    ctx.fillText('Total', cols[2].x - 18, y + rowH / 2);
    ctx.fillText(formatNumber(totals.totalQty), cols[2].x + cols[2].w - 16, y + rowH / 2);

    ctx.font = `700 21px ${FONT_FAMILY}`;
    ctx.fillText('Grand Total', cols[3].x + cols[3].w - 16, y + rowH / 2);

    ctx.font = `700 25px ${FONT_FAMILY}`;
    ctx.fillText(formatINR(totals.grandTotal), cols[4].x + cols[4].w - 16, y + rowH / 2);

    y += rowH + 26;

    ctx.font = `700 22px ${FONT_FAMILY}`;
    const wordsText = totals.amountInWords || amountToIndianWords(totals.grandTotal);
    const wordsLines = wrapText(ctx, wordsText, CONTENT_W - 44);
    const boxH = 44 + wordsLines.length * 32 + 16;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(MARGIN_X, y, CONTENT_W, boxH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, boxH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#475569';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText('Amount in Words:', MARGIN_X + 20, y + 14);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 23px ${FONT_FAMILY}`;
    let wy = y + 46;
    for (const line of wordsLines) {
      ctx.fillText(line, MARGIN_X + 20, wy);
      wy += 32;
    }

    y += boxH + 34;

    const notesStartY = y;
    if (quotation.notes) {
      ctx.fillStyle = '#475569';
      ctx.font = `700 20px ${FONT_FAMILY}`;
      ctx.fillText('Notes / Terms:', MARGIN_X, y);
      y += 30;
      ctx.fillStyle = '#334155';
      ctx.font = `400 20px ${FONT_FAMILY}`;
      const noteLines = wrapText(ctx, quotation.notes, Math.floor(CONTENT_W * 0.58));
      for (const line of noteLines) {
        ctx.fillText(line, MARGIN_X, y);
        y += 28;
      }
    }

    const sigY = Math.max(notesStartY + 90, y + 20);
    const displayShop = (shopName || quotation.shopName || 'MY SHOP').trim();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 21px ${FONT_FAMILY}`;
    ctx.fillText(`For ${displayShop}`, PAGE_W - MARGIN_X, sigY - 56);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PAGE_W - MARGIN_X - 280, sigY);
    ctx.lineTo(PAGE_W - MARGIN_X, sigY);
    ctx.stroke();

    ctx.font = `500 19px ${FONT_FAMILY}`;
    ctx.fillStyle = '#475569';
    ctx.fillText('Authorized Signatory', PAGE_W - MARGIN_X, sigY + 10);
  }

  function renderQuotationCanvases(quotation, shopName) {
    const totals = calculateTotals(quotation.items);
    const items = totals.items.length > 0 ? totals.items : [{ name: '-', qty: 0, rate: 0, amount: 0 }];
    const cols = getColumnLayout();

    const pages = [];
    let current = createA4Canvas();
    let y = drawHeader(current.ctx, quotation, shopName);
    y = drawTableHeader(current.ctx, y, cols);

    const summaryReserveH = 340;
    const maxBodyY = PAGE_H - MARGIN_BOTTOM;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      current.ctx.font = `400 22px ${FONT_FAMILY}`;
      const descLines = wrapText(current.ctx, item.name || '-', cols[1].w - 32);
      const estRowH = Math.max(52, descLines.length * 30 + 22);

      if (y + estRowH > maxBodyY - 40) {
        pages.push(current.canvas);
        current = createA4Canvas();
        y = MARGIN_TOP;
        y = drawTableHeader(current.ctx, y, cols);
      }

      y = drawTableRow(current.ctx, y, cols, item, i);
    }

    if (y + summaryReserveH > maxBodyY) {
      pages.push(current.canvas);
      current = createA4Canvas();
      y = MARGIN_TOP;
    }

    drawTotalsAndFooter(current.ctx, y, cols, totals, quotation, shopName);
    pages.push(current.canvas);

    if (pages.length > 1) {
      for (let p = 0; p < pages.length; p++) {
        const ctx = pages[p].getContext('2d');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#64748b';
        ctx.font = `400 18px ${FONT_FAMILY}`;
        ctx.fillText(`Page ${p + 1} of ${pages.length}`, PAGE_W / 2, PAGE_H - 36);
      }
    }

    return pages;
  }

  function dataUrlToUint8Array(dataUrl) {
    const base64 = dataUrl.split(',')[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function encodeAscii(str) {
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i) & 0xff;
    }
    return bytes;
  }

  function buildPdfFromCanvases(canvases) {
    const chunks = [];
    let byteOffset = 0;
    const offsets = [0];

    const pushBytes = (bytes) => {
      chunks.push(bytes);
      byteOffset += bytes.byteLength;
    };

    const pushStr = (str) => pushBytes(encodeAscii(str));

    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const pageCount = canvases.length;
    const pageIds = [];
    for (let i = 0; i < pageCount; i++) {
      pageIds.push(3 + i * 3);
    }

    offsets[1] = byteOffset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets[2] = byteOffset;
    const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>\nendobj\n`);

    const ptW = '595.28';
    const ptH = '841.89';

    for (let i = 0; i < pageCount; i++) {
      const canvas = canvases[i];
      const jpegBytes = dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.92));

      const pageId = 3 + i * 3;
      const contentId = 4 + i * 3;
      const imageId = 5 + i * 3;

      offsets[pageId] = byteOffset;
      pushStr(
        `${pageId} 0 obj\n` +
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] ` +
          `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\n` +
          `endobj\n`
      );

      const streamCmd = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im0 Do Q\n`;
      offsets[contentId] = byteOffset;
      pushStr(
        `${contentId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`
      );

      offsets[imageId] = byteOffset;
      pushStr(
        `${imageId} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.byteLength} >>\n` +
          `stream\n`
      );
      pushBytes(jpegBytes);
      pushStr('\nendstream\nendobj\n');
    }

    const totalObjs = 2 + pageCount * 3;
    const xrefStart = byteOffset;
    pushStr(`xref\n0 ${totalObjs + 1}\n`);
    pushStr('0000000000 65535 f \n');
    for (let id = 1; id <= totalObjs; id++) {
      const offStr = String(offsets[id]).padStart(10, '0');
      pushStr(`${offStr} 00000 n \n`);
    }

    pushStr(
      `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
    );

    return new Blob(chunks, { type: 'application/pdf' });
  }

  function downloadQuotationPDF(quotation, shopName) {
    const canvases = renderQuotationCanvases(quotation, shopName);
    const pdfBlob = buildPdfFromCanvases(canvases);
    const safeInv = String(quotation.invoiceNo || 'DRAFT').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Quotation_${safeInv}.pdf`;

    triggerBlobDownload(pdfBlob, fileName);
    return { fileName, size: pdfBlob.size, pageCount: canvases.length };
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /**
   * Render an A4 Payment Receipt canvas and assemble a PDF Blob.
   */
  function buildPaymentReceiptPdf({ bill, payment, previouslyReceived, remainingBalance, shopName }) {
    const { canvas, ctx } = createA4Canvas();
    let y = MARGIN_TOP;

    // Shop Name top centre bold
    const displayShop = (shopName || bill.shopName || 'MY SHOP').trim();
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 46px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const shopLines = wrapText(ctx, displayShop.toUpperCase(), CONTENT_W - 40);
    for (const line of shopLines) {
      ctx.fillText(line, PAGE_W / 2, y);
      y += 56;
    }

    y += 10;
    ctx.fillStyle = '#1e293b';
    ctx.font = `700 32px ${FONT_FAMILY}`;
    ctx.fillText('PAYMENT RECEIPT', PAGE_W / 2, y);
    y += 46;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, y);
    ctx.lineTo(PAGE_W - MARGIN_X, y);
    ctx.stroke();
    y += 32;

    // Customer & Receipt Meta
    const leftW = Math.floor(CONTENT_W * 0.56);
    const rightEdge = MARGIN_X + CONTENT_W;

    ctx.textAlign = 'left';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#475569';
    ctx.fillText('RECEIVED FROM:', MARGIN_X, y);

    let leftY = y + 32;
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 28px ${FONT_FAMILY}`;
    for (const line of wrapText(ctx, bill.customerName || 'Walk-in Customer', leftW - 16)) {
      ctx.fillText(line, MARGIN_X, leftY);
      leftY += 36;
    }
    ctx.font = `400 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#334155';
    if (bill.customerPhone) {
      ctx.fillText(`Phone: ${bill.customerPhone}`, MARGIN_X, leftY);
      leftY += 30;
    }
    if (bill.customerAddress) {
      for (const line of wrapText(ctx, bill.customerAddress, leftW - 16)) {
        ctx.fillText(line, MARGIN_X, leftY);
        leftY += 30;
      }
    }

    let rightY = y;
    ctx.textAlign = 'right';
    ctx.font = `700 24px ${FONT_FAMILY}`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText(`Invoice No: ${bill.invoiceNo || '-'}`, rightEdge, rightY);
    rightY += 36;
    ctx.font = `500 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#334155';
    ctx.fillText(`Payment Date: ${formatDateDisplay(payment.date)}`, rightEdge, rightY);
    rightY += 32;
    ctx.fillText(`Payment Mode: ${payment.mode || 'Cash'}`, rightEdge, rightY);
    rightY += 32;

    y = Math.max(leftY, rightY, y + 100) + 34;

    // Summary Table
    const billAmount = round2(Number(bill.grandTotal) || 0);
    const prevRec = round2(Math.max(0, Number(previouslyReceived) || 0));
    const paidNow = round2(Math.max(0, Number(payment.amount) || 0));
    const remBal = round2(Math.max(0, Number(remainingBalance) || 0));

    const rows = [
      { label: 'Total Bill Amount', value: formatINR(billAmount), bold: false, bg: '#ffffff' },
      { label: 'Previously Received Amount', value: formatINR(prevRec), bold: false, bg: '#ffffff' },
      { label: 'Payment Received Now', value: formatINR(paidNow), bold: true, bg: '#dcfce7', color: '#15803d' },
      { label: 'Remaining Balance', value: formatINR(remBal), bold: true, bg: '#f8fafc', color: remBal > 0 ? '#c2410c' : '#15803d' }
    ];

    const rowH = 68;
    const labelColW = Math.floor(CONTENT_W * 0.62);

    for (const r of rows) {
      ctx.fillStyle = r.bg;
      ctx.fillRect(MARGIN_X, y, CONTENT_W, rowH);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(MARGIN_X, y, CONTENT_W, rowH);

      ctx.beginPath();
      ctx.moveTo(MARGIN_X + labelColW, y);
      ctx.lineTo(MARGIN_X + labelColW, y + rowH);
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0f172a';
      ctx.font = `${r.bold ? '700' : '500'} 24px ${FONT_FAMILY}`;
      ctx.fillText(r.label, MARGIN_X + 22, y + rowH / 2);

      ctx.textAlign = 'right';
      ctx.fillStyle = r.color || '#0f172a';
      ctx.font = `${r.bold ? '700 28px' : '600 24px'} ${FONT_FAMILY}`;
      ctx.fillText(r.value, rightEdge - 22, y + rowH / 2);

      y += rowH;
    }

    y += 28;

    // Amount received in words
    const wordsText = amountToIndianWords(paidNow);
    const wordsLines = wrapText(ctx, wordsText, CONTENT_W - 44);
    const boxH = 44 + wordsLines.length * 32 + 16;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(MARGIN_X, y, CONTENT_W, boxH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, boxH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#475569';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText('Amount Received in Words:', MARGIN_X + 20, y + 14);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 23px ${FONT_FAMILY}`;
    let wy = y + 46;
    for (const line of wordsLines) {
      ctx.fillText(line, MARGIN_X + 20, wy);
      wy += 32;
    }

    y += boxH + 30;

    if (payment.notes) {
      ctx.fillStyle = '#475569';
      ctx.font = `700 20px ${FONT_FAMILY}`;
      ctx.fillText('Notes / Reference:', MARGIN_X, y);
      y += 30;
      ctx.fillStyle = '#334155';
      ctx.font = `400 22px ${FONT_FAMILY}`;
      for (const line of wrapText(ctx, payment.notes, CONTENT_W - 20)) {
        ctx.fillText(line, MARGIN_X, y);
        y += 30;
      }
      y += 20;
    }

    const sigY = Math.max(y + 90, 1180);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 21px ${FONT_FAMILY}`;
    ctx.fillText(`For ${displayShop}`, rightEdge, sigY - 56);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rightEdge - 280, sigY);
    ctx.lineTo(rightEdge, sigY);
    ctx.stroke();

    ctx.font = `500 19px ${FONT_FAMILY}`;
    ctx.fillStyle = '#475569';
    ctx.fillText('Authorized Signatory', rightEdge, sigY + 10);

    const pdfBlob = buildPdfFromCanvases([canvas]);
    const safeInv = String(bill.invoiceNo || 'BILL').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeDate = String(payment.date || 'date').replace(/[^0-9-]/g, '');
    const fileName = `Receipt_${safeInv}_${safeDate}.pdf`;

    return { pdfBlob, fileName };
  }

  function downloadPaymentReceiptPDF(params) {
    const { pdfBlob, fileName } = buildPaymentReceiptPdf(params);
    triggerBlobDownload(pdfBlob, fileName);
    return { fileName, size: pdfBlob.size };
  }

  async function sharePaymentReceiptPDF(params) {
    const { pdfBlob, fileName } = buildPaymentReceiptPdf(params);
    try {
      if (typeof File !== 'undefined' && navigator.share && navigator.canShare) {
        const file = new File([pdfBlob], fileName, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Payment Receipt - ${params.bill.invoiceNo}`,
            text: `Payment receipt of ${formatINR(params.payment.amount)} for ${params.bill.invoiceNo}`,
            files: [file]
          });
          return { shared: true, fileName };
        }
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { shared: false, cancelled: true, fileName };
      }
    }
    triggerBlobDownload(pdfBlob, fileName);
    return { shared: false, fileName };
  }

  QApp.pdf = {
    downloadQuotationPDF,
    downloadPaymentReceiptPDF,
    sharePaymentReceiptPDF
  };
})(typeof window !== 'undefined' ? window : globalThis);
