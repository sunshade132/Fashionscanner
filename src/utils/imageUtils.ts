import type { Box2D } from '../types/fashion';

const MAX_DIMENSION = 1200;
const MAX_FILE_SIZE_BYTES = 12 * 1024 * 1024; // 12MB

export interface LoadedImageData {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
}

export async function validateAndPrepareFile(file: File): Promise<LoadedImageData> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('지원하지 않는 파일 형식입니다. JPG, PNG, WebP 등의 이미지 파일을 선택해 주세요.');
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('이미지 용량이 12MB를 초과했습니다. 더 작은 이미지를 업로드해 주세요.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('이미지 파일을 읽는 중 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });

  return compressDataUrl(rawDataUrl);
}

export async function loadImageUrlAsDataUrl(url: string): Promise<LoadedImageData> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('선택한 샘플 이미지를 불러오지 못했습니다.');
  }
  const blob = await res.blob();
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('이미지 변환 중 오류가 발생했습니다.'));
    reader.readAsDataURL(blob);
  });
  return compressDataUrl(rawDataUrl);
}

export async function compressDataUrl(rawDataUrl: string): Promise<LoadedImageData> {
  const img = await loadHtmlImage(rawDataUrl);
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;

  if (targetW < 80 || targetH < 80) {
    throw new Error('이미지 해상도가 너무 낮습니다. 의류가 선명하게 보이는 사진을 선택해 주세요.');
  }

  if (targetW > MAX_DIMENSION || targetH > MAX_DIMENSION) {
    const ratio = Math.min(MAX_DIMENSION / targetW, MAX_DIMENSION / targetH);
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('브라우저 이미지 처리 컨텍스트를 초기화하지 못했습니다.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  return {
    dataUrl,
    mimeType: 'image/jpeg',
    width: targetW,
    height: targetH,
  };
}

export async function cropImageByBox2D(sourceDataUrl: string, box: Box2D): Promise<string> {
  const img = await loadHtmlImage(sourceDataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const [ymin, xmin, ymax, xmax] = box;
  const sx = Math.max(0, Math.floor((xmin / 1000) * w));
  const sy = Math.max(0, Math.floor((ymin / 1000) * h));
  const ex = Math.min(w, Math.ceil((xmax / 1000) * w));
  const ey = Math.min(h, Math.ceil((ymax / 1000) * h));

  const sw = Math.max(40, ex - sx);
  const sh = Math.max(40, ey - sy);

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return sourceDataUrl;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas.toDataURL('image/jpeg', 0.9);
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('손상되었거나 열 수 없는 이미지 파일입니다. 다른 사진을 등록해 주세요.'));
    img.src = src;
  });
}

export function formatKrw(amount: number): string {
  if (!amount || amount <= 0) return '가격 확인 필요';
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}
