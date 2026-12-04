const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION = 720;
const MAX_DATA_URL_LENGTH = 360000;

export async function processImageToWebpDataUrl(file: File): Promise<string> {
  if (!ALLOWED_MIMES.has(file.type)) {
    throw new Error('Only JPG, PNG, and WebP images are allowed.');
  }
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    throw new Error('Image must be 5 MB or smaller.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let webpDataUrl = '';
    for (const quality of [0.8, 0.68, 0.55, 0.42]) {
      webpDataUrl = canvas.toDataURL('image/webp', quality);
      if (webpDataUrl.length <= MAX_DATA_URL_LENGTH) {
        break;
      }
    }

    if (!webpDataUrl.startsWith('data:image/webp;base64,')) {
      throw new Error('Failed to convert image to WebP.');
    }
    if (webpDataUrl.length > MAX_DATA_URL_LENGTH) {
      throw new Error('Image is still too large after compression. Please pick a smaller image.');
    }
    return webpDataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadProcessedImage(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/webp;base64,')) {
    throw new Error('Invalid processed WebP image.');
  }
  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Compressed image exceeds the allowed storage size.');
  }
  return dataUrl;
}
