export interface SlipCandidateDetails {
  candidateName?: string;
  fatherName?: string;
  qualificationLabel?: string;
  streamLabel?: string;
  otherDetails?: string;
  experienceLabel?: string;
}

export interface SlipDetailRow {
  label: string;
  value: string;
}

export interface SlipImageOptions {
  instituteName: string;
  eventName: string;
  eventDate: string;
  registrationId: string;
  details?: SlipCandidateDetails;
}

// =====================================================================
// रजिस्ट्रेशन स्लिप PNG जेनरेटर (src/utils/slipImage.ts)
// बिना सर्वर या बाहरी लाइब्रेरी के, सीधे ब्राउज़र Canvas पर हाई-क्वालिटी
// (2x retina) स्लिप बनाकर मोबाइल/कंप्यूटर पर PNG फ़ाइल डाउनलोड कराता है।
// =====================================================================

// स्लिप के लिए सुरक्षित PNG फ़ाइल नाम बनाता है (जैसे Mega-Job-Fair-R0001.png)
export function buildSlipFilename(registrationId: string, eventName: string): string {
  const safeEvent = String(eventName || 'Registration-Slip')
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const safeId = String(registrationId || 'SLIP')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '');
  const prefix = safeEvent || 'Registration-Slip';
  return safeId ? `${prefix}-${safeId}.png` : `${prefix}.png`;
}

export function formatSlipQualification(details: SlipCandidateDetails): string {
  const qual = String(details.qualificationLabel || '').trim();
  const stream = String(details.streamLabel || '').trim();
  const other = String(details.otherDetails || '').trim();
  if (!qual && !stream) return '';
  if (!stream) return qual;
  const streamPart = stream === 'Other' && other ? `Other (${other})` : stream;
  return qual ? `${qual} — ${streamPart}` : streamPart;
}

export function buildSlipDetailRows(details?: SlipCandidateDetails): SlipDetailRow[] {
  if (!details) return [];
  const rows: SlipDetailRow[] = [];
  const candidateName = String(details.candidateName || '').trim();
  const fatherName = String(details.fatherName || '').trim();
  const qualification = formatSlipQualification(details);
  const experience = String(details.experienceLabel || '').trim();

  if (candidateName) rows.push({ label: 'Candidate Name', value: candidateName });
  if (fatherName) rows.push({ label: "Father's Name", value: fatherName });
  if (qualification) rows.push({ label: 'Qualification', value: qualification });
  if (experience) rows.push({ label: 'Experience', value: experience });
  return rows;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function wrapTextLines(
  ctx: Pick<CanvasRenderingContext2D, 'measureText'>,
  text: string,
  maxWidth: number,
): string[] {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

// पोस्टर थीम वाला 900px चौड़ा (2x स्केल) स्लिप कार्ड Canvas पर बनाता है
export function renderSlipToCanvas(options: SlipImageOptions): HTMLCanvasElement {
  const width = 900;
  const cardX = 56;
  const cardW = width - cardX * 2;
  const innerX = cardX + 44;
  const innerW = cardW - 88;
  const fontFamily = '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
  const isLong = options.eventName.trim().length > 26;
  const titleFontSize = isLong ? 38 : 50;
  const detailRows = buildSlipDetailRows(options.details);

  const labelColW = 210;
  const valueColW = innerW - labelColW - 64;
  const detailLineH = 28;
  const detailHeaderH = 48;

  // Measure wrapped text before sizing the final canvas
  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  let titleLines = [options.eventName.trim() || 'Registration'];
  const measuredDetails = detailRows.map((row) => ({
    label: row.label,
    lines: [row.value],
    rowH: 52,
  }));

  if (measureCtx) {
    measureCtx.font = `800 ${titleFontSize}px ${fontFamily}`;
    titleLines = wrapTextLines(measureCtx, options.eventName, cardW - 96);

    measureCtx.font = `700 20px ${fontFamily}`;
    for (let i = 0; i < measuredDetails.length; i++) {
      const wrapped = wrapTextLines(measureCtx, detailRows[i].value, valueColW);
      const lines = wrapped.length > 0 ? wrapped : [''];
      measuredDetails[i].lines = lines;
      measuredDetails[i].rowH = Math.max(54, lines.length * detailLineH + 26);
    }
  }

  const titleLineHeight = isLong ? 46 : 58;
  const headerH = 178 + titleLines.length * titleLineHeight;
  const detailsTotalH =
    measuredDetails.length > 0
      ? detailHeaderH + measuredDetails.reduce((sum, r) => sum + r.rowH, 0) + 24
      : 0;
  const bodyContentH = 36 + 74 + 24 + 140 + detailsTotalH + 56;
  const height = 56 + headerH + bodyContentH + 56;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(scale, scale);

  // Soft poster-inspired page backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#fffdf0');
  bgGrad.addColorStop(0.42, '#f5f3ff');
  bgGrad.addColorStop(0.74, '#eefaf4');
  bgGrad.addColorStop(1, '#fff3ec');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Outer card with subtle royal-purple shadow
  const cardY = 56;
  const cardH = height - 112;
  ctx.save();
  ctx.shadowColor = 'rgba(36, 7, 91, 0.16)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.strokeStyle = '#dfd6ec';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Clip header inside rounded card corners
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.clip();

  // Royal purple-indigo gradient header
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
  headerGrad.addColorStop(0, '#24075b');
  headerGrad.addColorStop(0.5, '#3b0f8c');
  headerGrad.addColorStop(1, '#56199f');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, headerH);

  // Flush saffron-gold-crimson festive ribbon at top edge
  const ribbonGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
  ribbonGrad.addColorStop(0, '#f26b1d');
  ribbonGrad.addColorStop(0.5, '#f6c945');
  ribbonGrad.addColorStop(1, '#c4121a');
  ctx.fillStyle = ribbonGrad;
  ctx.fillRect(cardX, cardY, cardW, 7);

  // Thin emerald bottom edge echoing poster footer bar
  const greenTrimGrad = ctx.createLinearGradient(cardX, cardY + headerH - 5, cardX + cardW, cardY + headerH - 5);
  greenTrimGrad.addColorStop(0, '#0f8f3a');
  greenTrimGrad.addColorStop(0.5, '#1ea84d');
  greenTrimGrad.addColorStop(1, '#0f8f3a');
  ctx.fillStyle = greenTrimGrad;
  ctx.fillRect(cardX, cardY + headerH - 5, cardW, 5);

  // Institute name
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#efe7ff';
  ctx.font = `600 20px ${fontFamily}`;
  ctx.fillText(options.instituteName.toUpperCase(), width / 2, cardY + 56);

  // Event title
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${titleFontSize}px ${fontFamily}`;
  const titleStartY = cardY + 108;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, titleStartY + idx * titleLineHeight);
  });

  // Gold-flanked event date
  const dateY = titleStartY + titleLines.length * titleLineHeight + 18;
  ctx.fillStyle = '#fde08d';
  ctx.font = `600 22px ${fontFamily}`;
  const dateText = options.eventDate.trim();
  const dateWidth = ctx.measureText(dateText).width;
  ctx.fillText(dateText, width / 2, dateY);

  ctx.strokeStyle = 'rgba(246, 201, 69, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(width / 2 - dateWidth / 2 - 58, dateY);
  ctx.lineTo(width / 2 - dateWidth / 2 - 16, dateY);
  ctx.moveTo(width / 2 + dateWidth / 2 + 16, dateY);
  ctx.lineTo(width / 2 + dateWidth / 2 + 58, dateY);
  ctx.stroke();

  ctx.restore();

  // Re-apply centered text alignment after ctx.restore()
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Success banner
  const bannerY = cardY + headerH + 36;
  const bannerH = 74;
  drawRoundedRect(ctx, innerX, bannerY, innerW, bannerH, 14);
  ctx.fillStyle = '#ecfdf5';
  ctx.fill();
  ctx.strokeStyle = '#0f8f3a';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0c4f24';
  ctx.font = `700 26px ${fontFamily}`;
  ctx.fillText('Registration Successful!', width / 2, bannerY + bannerH / 2 + 1);

  // Registration ID box
  const idBoxY = bannerY + bannerH + 24;
  const idBoxH = 140;
  drawRoundedRect(ctx, innerX, idBoxY, innerW, idBoxH, 18);
  ctx.fillStyle = '#f8f5fe';
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 15, 140, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#54466c';
  ctx.font = `600 19px ${fontFamily}`;
  ctx.fillText('Registration ID', width / 2, idBoxY + 42);

  ctx.fillStyle = '#3b0f8c';
  ctx.font = `800 56px ${fontFamily}`;
  ctx.fillText(options.registrationId || '', width / 2, idBoxY + 96);

  // Candidate Details section (sourced purely from client form payload — zero extra server load)
  let footerAnchorY = idBoxY + idBoxH;
  if (measuredDetails.length > 0) {
    const detailsY = idBoxY + idBoxH + 24;
    const detailsH = detailHeaderH + measuredDetails.reduce((sum, r) => sum + r.rowH, 0);

    drawRoundedRect(ctx, innerX, detailsY, innerW, detailsH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#dfd6ec';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Subtle header bar inside details card
    ctx.save();
    drawRoundedRect(ctx, innerX, detailsY, innerW, detailsH, 16);
    ctx.clip();
    ctx.fillStyle = '#f4effd';
    ctx.fillRect(innerX, detailsY, innerW, detailHeaderH);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3b0f8c';
    ctx.font = `700 17px ${fontFamily}`;
    ctx.fillText('CANDIDATE DETAILS', innerX + 24, detailsY + detailHeaderH / 2 + 1);

    let rowY = detailsY + detailHeaderH;
    for (let i = 0; i < measuredDetails.length; i++) {
      const row = measuredDetails[i];
      if (i > 0) {
        ctx.strokeStyle = '#ebe4f7';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(innerX + 24, rowY);
        ctx.lineTo(innerX + innerW - 24, rowY);
        ctx.stroke();
      }

      const firstLineCenterY = rowY + (row.rowH - (row.lines.length - 1) * detailLineH) / 2;
      ctx.fillStyle = '#54466c';
      ctx.font = `600 18.5px ${fontFamily}`;
      ctx.fillText(row.label, innerX + 24, firstLineCenterY);

      ctx.fillStyle = '#1a1236';
      ctx.font = `700 20px ${fontFamily}`;
      row.lines.forEach((line, lineIdx) => {
        ctx.fillText(line, innerX + 24 + labelColW + 16, firstLineCenterY + lineIdx * detailLineH);
      });

      rowY += row.rowH;
    }

    footerAnchorY = detailsY + detailsH;
  }

  // Subtle footer line
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#6b5d82';
  ctx.font = `500 16px ${fontFamily}`;
  ctx.fillText(`${options.instituteName}  ·  ${options.eventDate}`, width / 2, footerAnchorY + 34);

  return canvas;
}

// Canvas को PNG Blob (या पुराने ब्राउज़र में Data URL) में बदलकर डाउनलोड शुरू करता है
export async function downloadRegistrationSlipPng(options: SlipImageOptions): Promise<string> {
  const filename = buildSlipFilename(options.registrationId, options.eventName);
  const canvas = renderSlipToCanvas(options);

  const triggerDownload = (href: string, revokeAfter: boolean) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (revokeAfter) {
      window.setTimeout(() => URL.revokeObjectURL(href), 5000);
    }
  };

  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (blob) {
      const url = URL.createObjectURL(blob);
      triggerDownload(url, true);
      return filename;
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  triggerDownload(dataUrl, false);
  return filename;
}
