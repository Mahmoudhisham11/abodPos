'use client';
import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export default function BarcodePrintContent({ product, formatNumber }) {
  const barcodeRef = useRef(null);

  useEffect(() => {
    if (barcodeRef.current && product) {
      // مسح الباركود السابق
      barcodeRef.current.innerHTML = '';
      
      try {
        JsBarcode(barcodeRef.current, product.code.toString(), {
          format: 'CODE128',
          width: 1.45,
          height: 52,
          displayValue: false,
          margin: 0,
          textAlign: 'center',
          textPosition: 'bottom'
        });
      } catch (error) {
        console.error('Error generating barcode:', error);
      }
    }
  }, [product]);

  if (!product) return null;

  return (
    <div className="barcode-print-content">
      <div className="barcode-label">
        {product.name || 'غير محدد'}
      </div>

      <svg ref={barcodeRef} className="barcode"></svg>

      <div className="barcode-footer">
        <div className="barcode-code">{product.code?.toString() || '-'}</div>
        <div className="barcode-price">{formatNumber(product.sellPrice || 0)} ج.م</div>
      </div>
    </div>
  );
}

