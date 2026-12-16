/**
 * Reads an uploaded image file and resizes/compresses it cleanly on a canvas
 * (preserving PNG transparency) so logos always fit comfortably in localStorage
 * and render crisply on Kop Surat, Gerbang 3D, and Papan Nama.
 */
export function processLogoFile(file: File, maxSize = 360): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File harus berupa gambar (PNG, JPG, WebP, atau SVG).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('Data gambar kosong.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat diproses.'));
      img.onload = () => {
        const srcW = img.naturalWidth || img.width || maxSize;
        const srcH = img.naturalHeight || img.height || maxSize;
        const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
        const targetW = Math.max(32, Math.round(srcW * scale));
        const targetH = Math.max(32, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        try {
          let outPng = canvas.toDataURL('image/png');
          // Keep payload compact using scaled-down PNG so print, Word (.doc), and PDF never break
          if (outPng.length > 240_000) {
            const smallCanvas = document.createElement('canvas');
            const factor = Math.sqrt(200_000 / outPng.length);
            smallCanvas.width = Math.max(96, Math.round(targetW * factor));
            smallCanvas.height = Math.max(96, Math.round(targetH * factor));
            const sCtx = smallCanvas.getContext('2d');
            if (sCtx) {
              sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
              outPng = smallCanvas.toDataURL('image/png');
            }
          }
          resolve(outPng);
        } catch {
          resolve(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
