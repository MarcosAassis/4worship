// Foto de perfil: recortada em quadrado, reduzida e gravada de novo em JPEG no próprio aparelho.
// Gravar de novo pelo canvas descarta os dados escondidos da foto (EXIF, inclusive o local).

export const PHOTO_SIZE = 512;
export const MAX_PHOTO_BYTES = 300 * 1024;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Cadastros da pessoa a completar: há de onde copiar, falta neles e o administrador não removeu ali. */
export const groupsMissing = (memberIds: string[], have: string[], removed: string[]) =>
  have.length ? memberIds.filter((id) => !have.includes(id) && !removed.includes(id)) : [];

/** Quadrado central da imagem e o lado final, sem ampliar. */
export function cropSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side, size: Math.min(PHOTO_SIZE, side) };
}

/** Lança Error com a mensagem para a tela. */
export async function squarePhoto(file: File): Promise<Blob> {
  if (!TYPES.includes(file.type)) throw new Error('Use uma foto em JPG, PNG ou WebP.');
  if (file.size > MAX_FILE_BYTES) throw new Error('A foto passa de 15 MB. Escolha outra.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    // O navegador já aplica a rotação gravada pela câmera.
    await image.decode().catch(() => {
      throw new Error('Não foi possível abrir essa imagem.');
    });
    const { x, y, side, size } = cropSquare(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, x, y, side, side, 0, 0, size, size);
    for (const quality of [0.85, 0.7, 0.5]) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_PHOTO_BYTES) return blob;
    }
    throw new Error('Não foi possível reduzir essa foto. Escolha outra.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
