/**
 * طباعة استيكرات الباركود على طابعات الليبل الحرارية (Xprinter/Zebra/TSC ...).
 *
 * المعايير المطبقة:
 *  - Quiet Zone: مسافة بيضا على الجنبين ≥ 10 أضعاف عرض أرفع خط (CODE128) / 11 (EAN-13).
 *  - عرض الخط (module) = عدد صحيح من نقط الطابعة (203dpi = 0.125mm للنقطة) عشان الخطوط
 *    تطلع بعرض متساوي ومتتقراش غلط — مفيش مط/ضغط للباركود.
 *  - الطباعة بتتم في iframe منفصل بـ @page بمقاس الاستيكر بالظبط، فمش بتتأثر بستايلات الصفحة.
 *  - ممكن تطبع أكتر من نسخة (مثلاً نسخة لكل قطعة في المخزن).
 */
import JsBarcode from 'jsbarcode';

const DOT_MM = 25.4 / 203; // ≈ 0.125mm — نقطة طابعة 203dpi
const SIDE_PADDING_MM = 0.6;

export const DEFAULT_LABEL = { widthMm: 38, heightMm: 25 };

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isValidEan13(value) {
  const s = String(value ?? '');
  if (!/^\d{13}$/.test(s)) return false;
  const digits = s.split('').map(Number);
  const sum = digits.slice(0, 12).reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === digits[12];
}

/**
 * يرسم الباركود ويرجع SVG markup مقاسه بالمليمتر مضبوط على نقط الطابعة.
 * @returns {{svg: string, widthMm: number, format: string, ok: boolean}}
 */
export function buildBarcodeSvg(value, { maxWidthMm, heightMm }) {
  const text = String(value ?? '').trim();
  const format = isValidEan13(text) ? 'EAN13' : 'CODE128';
  const quietModules = format === 'EAN13' ? 11 : 10;

  const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  // عرض 1 = كل module بيساوي وحدة واحدة، فعرض الـ SVG = عدد الـ modules
  JsBarcode(svgEl, text, {
    format,
    width: 1,
    height: 100,
    margin: 0,
    displayValue: false,
    flat: true,
    background: '#ffffff',
    lineColor: '#000000',
  });
  const modules = parseFloat(svgEl.getAttribute('width')) || 1;

  const availableDots = Math.floor((maxWidthMm - 2 * SIDE_PADDING_MM) / DOT_MM);
  const dotsPerModule = Math.max(1, Math.floor(availableDots / (modules + 2 * quietModules)));
  const widthMm = modules * dotsPerModule * DOT_MM;
  const quietMm = quietModules * dotsPerModule * DOT_MM;
  const ok = widthMm + 2 * quietMm <= maxWidthMm + 0.01;

  svgEl.setAttribute('viewBox', `0 0 ${modules} 100`);
  svgEl.setAttribute('preserveAspectRatio', 'none');
  svgEl.setAttribute('width', `${widthMm.toFixed(3)}mm`);
  svgEl.setAttribute('height', `${heightMm}mm`);
  svgEl.setAttribute('shape-rendering', 'crispEdges');
  svgEl.removeAttribute('style');

  return { svg: svgEl.outerHTML, widthMm, quietMm, format, ok };
}

function labelInnerHtml(product, label) {
  const code = product.code != null ? String(product.code) : '';
  const name = product.name || 'غير محدد';
  const price = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(product.sellPrice) || 0);
  const barcodeHeight = Math.max(8, label.heightMm - 12.5);
  const { svg, quietMm } = buildBarcodeSvg(code, { maxWidthMm: label.widthMm, heightMm: barcodeHeight });
  const extra = product.type === 'phone' && product.storage && product.storage !== '0' ? ` ${product.storage}GB` : '';
  return `
    <div class="label">
      <div class="name">${escapeHtml(name + extra)}</div>
      <div class="bars" style="padding:0 ${quietMm.toFixed(2)}mm">${svg}</div>
      <div class="code">${escapeHtml(code)}</div>
      <div class="price">${escapeHtml(price)} ج.م</div>
    </div>`;
}

/** مستند HTML كامل للاستيكرات (يُستخدم للطباعة وللمعاينة) */
export function buildLabelsDocument(product, copies = 1, label = DEFAULT_LABEL) {
  const n = Math.max(1, Math.min(500, parseInt(copies, 10) || 1));
  const one = labelInnerHtml(product, label);
  const labels = Array.from({ length: n }, () => one).join('');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>Barcode</title>
<style>
  @page { size: ${label.widthMm}mm ${label.heightMm}mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${label.widthMm}mm; background: #fff; color: #000; overflow: hidden; }
  body { font-family: 'Tajawal', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .label {
    width: ${label.widthMm}mm; height: ${label.heightMm}mm; overflow: hidden;
    padding: 0.6mm ${SIDE_PADDING_MM}mm 0.4mm;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    page-break-after: always; break-after: page;
  }
  .label:last-child { page-break-after: auto; break-after: auto; }
  .name {
    width: 100%; text-align: center; font-size: 7.5pt; font-weight: 700; line-height: 1.1;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    word-break: break-word; max-height: 5.6mm;
  }
  .bars { display: flex; justify-content: center; background: #fff; }
  .bars svg { display: block; }
  .code { font-family: 'Courier New', monospace; font-size: 8pt; font-weight: 700; letter-spacing: 1px; direction: ltr; line-height: 1; }
  .price { font-family: Arial, sans-serif; font-size: 9pt; font-weight: 800; line-height: 1; direction: rtl; }
</style></head>
<body>${labels}</body></html>`;
}

/** طباعة الاستيكرات في iframe مخفي */
export function printBarcodeLabels(product, copies = 1, label = DEFAULT_LABEL) {
  if (typeof window === 'undefined' || !product) return;
  const html = buildLabelsDocument(product, copies, label);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);

  const cleanup = () => setTimeout(() => iframe.remove(), 1000);
  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  const run = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.onafterprint = cleanup;
      iframe.contentWindow.print();
    } finally {
      setTimeout(() => iframe.remove(), 60000); // احتياطي لو afterprint مجاش
    }
  };
  // انتظار تحميل الخطوط قبل الطباعة
  const fontsReady = doc.fonts?.ready;
  if (fontsReady) fontsReady.then(() => setTimeout(run, 50));
  else setTimeout(run, 150);
}
