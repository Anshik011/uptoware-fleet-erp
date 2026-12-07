/**
 * Client-side image compression utility to minimize server/deployment disk and memory usage.
 * Resizes images to fit within maxDimension (default 1280px) and re-encodes as JPEG (quality 0.72),
 * returning the smaller of the compressed file or the original file.
 * Non-image files (e.g. PDFs) are returned unchanged.
 */
export async function compressFileForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<File> {
  if (!file || !file.type.startsWith('image/')) {
    return file;
  }

  // Skip tiny images (< 60 KB)
  if (file.size < 60 * 1024) {
    return file;
  }

  const maxDim = options?.maxDimension ?? 1280;
  const quality = options?.quality ?? 0.72;

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (width <= 0 || height <= 0) {
          resolve(file);
          return;
        }

        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }

        // Fill white background in case PNG has transparency before JPEG conversion
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^/.]+$/, '');
            const compressedFile = new File([blob], `${baseName}.jpg`, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          'image/jpeg',
          quality
        );
      } catch {
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}
