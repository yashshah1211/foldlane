// Opaque, versioned, local fixture token. No URL or payment intent is executed.
export const CAFE_TOKEN = 'FOLDLANE/1/DEMO/lake-cafe';
export function readDemoToken(raw: string): 'lake-cafe' {
  if (raw !== CAFE_TOKEN) throw new Error('This code is outside the Foldlane demo. Try the Lake Café sample.');
  return 'lake-cafe';
}
export async function scanPixels(image: CanvasImageSource, width:number, height:number) {
  if (!width || !height) throw new Error('The image could not be read.');
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 1024 / Math.max(width,height));
  canvas.width = Math.max(1,Math.round(width * ratio)); canvas.height = Math.max(1,Math.round(height * ratio));
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  if (!ctx) throw new Error('Image reading is unavailable in this browser.');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const data = ctx.getImageData(0,0,canvas.width,canvas.height);
  const {default:decode} = await import('jsqr');
  const result = decode(data.data,data.width,data.height,{inversionAttempts:'attemptBoth'});
  return result ? readDemoToken(result.data) : null;
}
