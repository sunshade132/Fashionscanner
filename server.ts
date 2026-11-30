import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  isPlainObject,
  validateByJsonSchema,
  type SchemaNode,
} from './src/utils/geminiResponseValidator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

function getTextPreview(rawText: string, maxLen = 280): string {
  const singleLine = rawText.replace(/\s+/g, ' ').trim();
  return singleLine.length > maxLen ? `${singleLine.slice(0, maxLen)}...` : singleLine;
}

function summarizeError(err: unknown): { status?: number; message: string } {
  const errorObj = err as { status?: number; statusCode?: number; message?: string };
  const status = errorObj?.statusCode || errorObj?.status;
  const rawMessage = errorObj?.message || String(err);
  return {
    status,
    message: rawMessage.length > 300 ? `${rawMessage.slice(0, 300)}...` : rawMessage,
  };
}

function logGemini(
  level: 'info' | 'warn' | 'error',
  context: string,
  message: string,
  meta?: Record<string, unknown>
): void {
  const timestamp = new Date().toISOString();
  const prefix = `[${timestamp}] [Gemini:${context}] ${message}`;
  if (meta) {
    console[level](prefix, JSON.stringify(meta));
  } else {
    console[level](prefix);
  }
}

function isGeminiKeyConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    logGemini('error', 'config', 'GEMINI_API_KEY가 설정되지 않았거나 기본 플레이스홀더 상태입니다.');
    throw Object.assign(new Error('GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets에서 API 키를 확인해 주세요.'), {
      statusCode: 500,
    });
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractJsonBlock(rawText: string, context = 'unknown'): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    logGemini('error', context, 'JSON 파싱 실패: Gemini 응답 본문이 비어 있습니다.', {
      responseLength: 0,
    });
    throw new Error('AI 응답이 비어 있어 구조화된 데이터로 해석하지 못했습니다. 다시 시도해 주세요.');
  }

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch (primaryErr) {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      try {
        const parsed = JSON.parse(sliced);
        logGemini('warn', context, '1차 JSON 파싱 실패 후 중괄호 영역 추출로 복구했습니다.', {
          primaryError: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
          responseLength: rawText.length,
        });
        return parsed;
      } catch (sliceErr) {
        logGemini('error', context, 'JSON 파싱 실패: 중괄호 영역 추출 후에도 유효한 JSON이 아닙니다.', {
          primaryError: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
          sliceError: sliceErr instanceof Error ? sliceErr.message : String(sliceErr),
          responseLength: rawText.length,
          preview: getTextPreview(rawText),
        });
        throw new Error('AI 응답을 구조화된 데이터로 해석하지 못했습니다. 다시 시도해 주세요.');
      }
    }

    logGemini('error', context, 'JSON 파싱 실패: 응답에서 JSON 객체 블록을 찾지 못했습니다.', {
      primaryError: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
      responseLength: rawText.length,
      preview: getTextPreview(rawText),
    });
    throw new Error('AI 응답을 구조화된 데이터로 해석하지 못했습니다. 다시 시도해 주세요.');
  }
}

function buildShoppingSearchUrl(storeName: string, query: string): string {
  const encoded = encodeURIComponent(query.trim());
  const lower = storeName.toLowerCase();
  if (lower.includes('무신사') || lower.includes('musinsa')) {
    return `https://www.musinsa.com/search/goods?keyword=${encoded}`;
  }
  if (lower.includes('29cm') || lower.includes('이십구')) {
    return `https://search.29cm.co.kr/?keyword=${encoded}`;
  }
  if (lower.includes('w컨셉') || lower.includes('wconcept') || lower.includes('w concept')) {
    return `https://www.wconcept.co.kr/Search?kwd=${encoded}`;
  }
  if (lower.includes('크림') || lower.includes('kream')) {
    return `https://kream.co.kr/search?keyword=${encoded}`;
  }
  if (lower.includes('ssf') || lower.includes('삼성물산')) {
    return `https://www.ssfshop.com/public/search/search/view?dspCtgryNo=&searchKeyword=${encoded}`;
  }
  if (lower.includes('지그재그') || lower.includes('zigzag')) {
    return `https://zigzag.kr/search?keyword=${encoded}`;
  }
  if (lower.includes('에이블리') || lower.includes('ably')) {
    return `https://m.a-bly.com/search?keyword=${encoded}`;
  }
  return `https://search.shopping.naver.com/search/all?query=${encoded}`;
}

function isQuotaError(err: unknown): boolean {
  const errorObj = err as { status?: number; statusCode?: number; message?: string };
  const status = errorObj?.statusCode || errorObj?.status;
  const msg = String(errorObj?.message || '');
  return status === 429 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429');
}

function isRetryableError(err: unknown): boolean {
  const errorObj = err as { status?: number; statusCode?: number; message?: string };
  const status = errorObj?.statusCode || errorObj?.status;
  const msg = String(errorObj?.message || '');
  return status === 500 || status === 502 || status === 503 || status === 504 || msg.includes('UNAVAILABLE');
}

async function callGeminiWithRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  context = 'request'
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        logGemini('warn', context, `일시적 오류로 재시도합니다 (${attempt}/${maxAttempts})`, summarizeError(err));
        await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function formatErrorResponse(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; statusCode?: number; message?: string };
  const rawMessage = errorObj?.message || '알 수 없는 오류가 발생했습니다.';
  const status = errorObj?.statusCode || errorObj?.status || 500;

  if (
    status === 403 ||
    (status === 400 && rawMessage.includes('API_KEY_INVALID')) ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message: 'API 키 인증에 실패했습니다. Settings > Secrets 패널에서 GEMINI_API_KEY를 확인해 주세요.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: '요청 한도를 초과했습니다. 잠시 후 다시 시도하거나 Settings > Secrets 패널에서 결제가 연결된 API 키를 선택해 주세요.',
    };
  }
  if (status === 503 || rawMessage.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: '현재 Gemini AI 서버 요청이 일시적으로 몰려 있습니다. 잠시 후 다시 시도해 주세요.',
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: rawMessage };
}

interface GroundingSource {
  title: string;
  uri: string;
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: title || uri, uri });
    }
  }
  return sources.slice(0, 8);
}

let searchQuotaCooldownUntil = 0;
let searchQuotaKeyTag = '';

function getApiKeyTag(): string {
  const key = process.env.GEMINI_API_KEY || '';
  return key.length >= 8 ? `${key.slice(0, 4)}:${key.slice(-4)}:${key.length}` : String(key.length);
}

function shouldAttemptGoogleSearch(): boolean {
  const currentTag = getApiKeyTag();
  if (currentTag !== searchQuotaKeyTag) {
    searchQuotaKeyTag = currentTag;
    searchQuotaCooldownUntil = 0;
  }
  return Date.now() >= searchQuotaCooldownUntil;
}

function markGoogleSearchQuotaExceeded(): void {
  searchQuotaKeyTag = getApiKeyTag();
  searchQuotaCooldownUntil = Date.now() + 5 * 60 * 1000;
}

const fashionSearchCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

async function generateJsonWithModelFallback(
  ai: GoogleGenAI,
  contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'],
  responseSchema: Record<string, unknown>,
  context = 'generate'
) {
  try {
    return await callGeminiWithRetry(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      3,
      `${context}:gemini-4-hydrogen`
    );
  } catch (err) {
    if (!isQuotaError(err)) {
      throw err;
    }
    logGemini(
      'warn',
      context,
      'gemini-4-hydrogen 요청 한도 도달로 gemini-3.1-flash-lite로 자동 전환합니다.',
      summarizeError(err)
    );
    return await callGeminiWithRetry(
      () =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents,
          config: {
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      3,
      `${context}:gemini-3.1-flash-lite`
    );
  }
}

const DETECT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    hasClothing: { type: Type.BOOLEAN },
    message: { type: Type.STRING },
    overallStyle: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          label: { type: Type.STRING },
          category: { type: Type.STRING },
          color: { type: Type.STRING },
          confidence: { type: Type.STRING },
          box2d: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
          },
        },
        required: ['id', 'label', 'category', 'color', 'confidence', 'box2d'],
      },
    },
  },
  required: ['hasClothing', 'message', 'overallStyle', 'items'],
};

const ANALYZE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    matchStatus: { type: Type.STRING },
    matchSummary: { type: Type.STRING },
    dataLimitations: { type: Type.STRING },
    product: {
      type: Type.OBJECT,
      properties: {
        brand: { type: Type.STRING },
        brandKo: { type: Type.STRING },
        name: { type: Type.STRING },
        styleCode: { type: Type.STRING },
        styleCodeVerified: { type: Type.BOOLEAN },
        category: { type: Type.STRING },
        color: { type: Type.STRING },
        material: { type: Type.STRING },
        fit: { type: Type.STRING },
        season: { type: Type.STRING },
        estimatedRetailPrice: { type: Type.INTEGER },
        priceVerified: { type: Type.BOOLEAN },
        description: { type: Type.STRING },
        styleKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'brand',
        'brandKo',
        'name',
        'styleCode',
        'styleCodeVerified',
        'category',
        'color',
        'material',
        'fit',
        'season',
        'estimatedRetailPrice',
        'priceVerified',
        'description',
        'styleKeywords',
      ],
    },
    offers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          storeName: { type: Type.STRING },
          storeType: { type: Type.STRING },
          originalPrice: { type: Type.INTEGER },
          discountRate: { type: Type.INTEGER },
          salePrice: { type: Type.INTEGER },
          shippingFee: { type: Type.INTEGER },
          shippingText: { type: Type.STRING },
          stockStatus: { type: Type.STRING },
          priceNote: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: [
          'storeName',
          'storeType',
          'originalPrice',
          'discountRate',
          'salePrice',
          'shippingFee',
          'shippingText',
          'stockStatus',
          'priceNote',
          'url',
        ],
      },
    },
    similarStyles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          tier: { type: Type.STRING },
          brand: { type: Type.STRING },
          name: { type: Type.STRING },
          category: { type: Type.STRING },
          estimatedPrice: { type: Type.INTEGER },
          priceComparisonText: { type: Type.STRING },
          matchReason: { type: Type.STRING },
          keyDetail: { type: Type.STRING },
          storeName: { type: Type.STRING },
        },
        required: [
          'id',
          'tier',
          'brand',
          'name',
          'category',
          'estimatedPrice',
          'priceComparisonText',
          'matchReason',
          'keyDetail',
          'storeName',
        ],
      },
    },
  },
  required: ['matchStatus', 'matchSummary', 'dataLimitations', 'product', 'offers', 'similarStyles'],
};

const FASHION_SEARCH_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: { type: Type.STRING },
    summary: { type: Type.STRING },
    marketInsights: { type: Type.ARRAY, items: { type: Type.STRING } },
    highlightedItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          brand: { type: Type.STRING },
          name: { type: Type.STRING },
          priceRange: { type: Type.STRING },
          storeName: { type: Type.STRING },
          note: { type: Type.STRING },
        },
        required: ['brand', 'name', 'priceRange', 'storeName', 'note'],
      },
    },
  },
  required: ['headline', 'summary', 'marketInsights', 'highlightedItems'],
};

async function parseOrStructureJson<T>(
  ai: GoogleGenAI,
  rawText: string,
  responseSchema: SchemaNode,
  context = 'parse'
): Promise<T> {
  let rawParsed: unknown;
  try {
    rawParsed = extractJsonBlock(rawText, context);
  } catch (initialParseErr) {
    logGemini('warn', context, '1차 JSON 파싱 실패로 스키마 기반 JSON 재구조화를 시도합니다.', {
      error: initialParseErr instanceof Error ? initialParseErr.message : String(initialParseErr),
      responseLength: rawText.length,
    });

    const structured = await generateJsonWithModelFallback(
      ai,
      `다음 패션 리서치 원문을 지정된 JSON 스키마에 정확히 맞춰 한국어로 구조화하세요. 원문에 없는 URL이나 확인되지 않은 품번은 지어내지 마세요.\n\n[원문]\n${rawText}`,
      responseSchema as unknown as Record<string, unknown>,
      `${context}:restructure`
    );

    const restructuredText = (structured.text ?? '').trim();
    try {
      rawParsed = extractJsonBlock(restructuredText, `${context}:restructure`);
    } catch (finalParseErr) {
      logGemini('error', context, 'JSON 재구조화 후 최종 파싱에도 실패했습니다.', {
        error: finalParseErr instanceof Error ? finalParseErr.message : String(finalParseErr),
        responseLength: restructuredText.length,
        preview: getTextPreview(restructuredText),
      });
      throw new Error('AI 응답의 JSON 형식을 해석하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }

  const validated = validateByJsonSchema<T>(
    rawParsed,
    responseSchema,
    context,
    (message, meta) => logGemini('warn', context, message, meta)
  );
  return validated.data;
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: isGeminiKeyConfigured(),
  });
});

// REQ-01 Step 1: Fast Garment Region Detection (Bounding Boxes)
app.post('/api/vision/detect', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: '분석할 이미지 데이터가 비어 있습니다. 이미지를 다시 등록해 주세요.' });
      return;
    }

    const ai = getGeminiClient();
    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    const safeMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

    const response = await generateJsonWithModelFallback(
      ai,
      {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: cleanBase64,
            },
          },
          {
            text:
              '이 사진에서 착용 중이거나 진열된 주요 의류 및 패션 아이템(아우터, 상의, 하의, 가방, 신발, 액세서리)을 최대 5개까지 탐지하세요. ' +
              '각 아이템의 바운딩 박스 좌표 [ymin, xmin, ymax, xmax]는 0~1000 정규화 정수로 정확히 반환하세요. ' +
              '만약 사진에 의류나 패션 아이템이 전혀 없다면 hasClothing을 false로 설정하고 한국어로 이유를 설명하세요.',
          },
        ],
      },
      DETECT_RESPONSE_SCHEMA,
      'vision/detect'
    );

    const parsed = await parseOrStructureJson<{
      hasClothing?: boolean;
      message?: string;
      overallStyle?: string;
      items?: Array<{
        id: string;
        label: string;
        category: string;
        color: string;
        confidence: string;
        box2d: number[];
      }>;
    }>(ai, response.text ?? '', DETECT_RESPONSE_SCHEMA, 'vision/detect');

    const normalizedItems = (Array.isArray(parsed.items) ? parsed.items : [])
      .filter(
        (item) =>
          isPlainObject(item) &&
          Array.isArray(item.box2d) &&
          item.box2d.length === 4 &&
          item.box2d.every((coord) => typeof coord === 'number' && Number.isFinite(coord))
      )
      .map((item, idx) => {
        const [rawYmin, rawXmin, rawYmax, rawXmax] = item.box2d;
        const ymin = Math.max(0, Math.min(950, Math.round(rawYmin)));
        const xmin = Math.max(0, Math.min(950, Math.round(rawXmin)));
        const ymax = Math.max(ymin + 40, Math.min(1000, Math.round(rawYmax)));
        const xmax = Math.max(xmin + 40, Math.min(1000, Math.round(rawXmax)));
        return {
          id: item.id || `item-${idx + 1}`,
          label: item.label || '의류 아이템',
          category: item.category || '의류',
          color: item.color || '',
          confidence: item.confidence === 'high' ? 'high' : 'medium',
          box2d: [ymin, xmin, ymax, xmax] as [number, number, number, number],
        };
      });

    const hasClothing =
      typeof parsed.hasClothing === 'boolean'
        ? parsed.hasClothing && normalizedItems.length > 0
        : normalizedItems.length > 0;

    res.json({
      hasClothing,
      message:
        parsed.message ||
        (normalizedItems.length > 0 ? '의류 영역을 자동으로 인식했습니다.' : '사진에서 의류를 찾지 못했습니다.'),
      overallStyle: parsed.overallStyle || '컨템포러리 캐주얼',
      items: normalizedItems,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const formatted = formatErrorResponse(err);
    logGemini('error', 'vision/detect', '의류 영역 탐지 요청 실패', {
      status: formatted.status,
      elapsedMs: Date.now() - startedAt,
      ...summarizeError(err),
    });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// REQ-01 Step 2 + REQ-02 + REQ-03: Vision Identification + Grounded Price Comparison + Similar & Budget Styles
app.post('/api/vision/analyze', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const {
      croppedImageBase64,
      fullImageBase64,
      mimeType,
      selectedCategory,
      selectedLabel,
      persona,
      forceSimilarMode,
    } = req.body as {
      croppedImageBase64?: string;
      fullImageBase64?: string;
      mimeType?: string;
      selectedCategory?: string;
      selectedLabel?: string;
      persona?: 'sns_style' | 'smart_value';
      forceSimilarMode?: boolean;
    };

    if (!croppedImageBase64 || typeof croppedImageBase64 !== 'string') {
      res.status(400).json({ error: '분석할 의류 영역 이미지가 필요합니다.' });
      return;
    }

    const ai = getGeminiClient();
    const safeMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';
    const cleanCropped = croppedImageBase64.includes(',') ? croppedImageBase64.split(',')[1] : croppedImageBase64;

    const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [
      { inlineData: { mimeType: safeMime, data: cleanCropped } },
    ];

    if (fullImageBase64 && fullImageBase64 !== croppedImageBase64) {
      const cleanFull = fullImageBase64.includes(',') ? fullImageBase64.split(',')[1] : fullImageBase64;
      parts.push({ inlineData: { mimeType: safeMime, data: cleanFull } });
    }

    const personaNote =
      persona === 'smart_value'
        ? '사용자는 [스마트 가성비 탐색형]입니다. 판매처별 할인·배송비 비교와 합리적인 가격대의 유사 스타일(가성비 대안)을 특히 충실하게 제안하세요.'
        : '사용자는 [SNS 스타일 탐색형]입니다. 정확한 브랜드·제품명·품번 식별과 신뢰할 수 있는 국내 주요 판매처 정보를 우선적으로 제공하세요.';

    const similarInstruction = forceSimilarMode
      ? '사용자가 유사 스타일 중심 재검색을 요청했습니다. matchStatus를 "partial"로 두고 가장 유사한 국내외 실존 브랜드 제품과 가성비 대안을 풍부하게 제시하세요.'
      : '사진 속 의류가 특정 실제 브랜드/모델과 강하게 일치하면 matchStatus를 "exact"로, 디자인·소재 특징 기반 유력 후보/유사 모델이면 "partial"로, 의류가 전혀 아니거나 식별 불가능하면 "not_found"로 설정하세요.';

    const imageParts = parts.slice();
    const buildAnalyzePrompt = (useWebSearch: boolean) => `당신은 한국 패션 커머스 전문 AI 비전 애널리스트입니다.
첫 번째 이미지는 사용자가 선택한 의류 영역 크롭이며${fullImageBase64 ? ', 두 번째 이미지는 전체 착장 참고 이미지입니다' : ''}.
선택된 힌트: 카테고리="${selectedCategory || '미지정'}", 라벨="${selectedLabel || '미지정'}".
${personaNote}
${similarInstruction}

${useWebSearch ? 'Google Search를 활용하여' : '패션 비전 지식과 국내 리테일 시세 지식을 바탕으로'} 실제 국내외 패션 브랜드(예: 무신사 스탠다드, 던스트, 아미, 르메르, 코스, 아크테릭스, 살로몬, 포터, 마뗑킴, 인사일런스, 쿠어, 렉토, 띠어리, 폴로 랄프로렌, 자라, 아르켓 등)와 실존하는 상품군·시세를 분석하세요.

중요 원칙 (PRD 4.5 준수):
- 실제 확인되지 않은 품번(styleCode)이나 실시간 재고·가격을 확정 사실처럼 단정하지 말고, 추정/참고 정보인 경우 styleCodeVerified: false, priceVerified: false로 표기하고 dataLimitations에 명확히 안내하세요.
- 한국 주요 온라인 판매처(무신사, 29CM, W컨셉, SSF샵, KREAM, 공식 브랜드몰, 네이버 쇼핑 등) 기준 4~5개 판매처 비교 정보를 구성하세요. 가격은 원(KRW) 정수.
- 유사 스타일(similar) 3개 + 가성비 대안(budget_pick) 3개, 총 6개의 실제 브랜드 기반 추천 아이템을 제시하세요.
${useWebSearch ? `
반드시 아래 JSON 스키마만 \`\`\`json 코드 블록으로 반환하세요 (다른 설명 문구 금지):
\`\`\`json
{
  "matchStatus": "exact" | "partial" | "not_found",
  "matchSummary": "한 줄 인식 결과 요약",
  "dataLimitations": "가격·품번·재고 확인 범위 안내 (제한적인 경우 구체적 명시, 모두 확인 시 빈 문자열)",
  "product": {
    "brand": "영문/원어 브랜드명",
    "brandKo": "한글 브랜드명",
    "name": "상품명 (한국어)",
    "styleCode": "확인된 품번 또는 '미확인 (판매처 확인 필요)'",
    "styleCodeVerified": true | false,
    "category": "아우터 | 상의 | 하의 | 가방 | 신발 | 액세서리",
    "color": "색상",
    "material": "추정/확인 소재",
    "fit": "실루엣 및 핏",
    "season": "추천 시즌 (예: 26 F/W)",
    "estimatedRetailPrice": 289000,
    "priceVerified": true | false,
    "description": "아이템의 디테일과 스타일링 포인트 2문장 설명",
    "styleKeywords": ["미니멀", "성수룩", "울코트"]
  },
  "offers": [
    {
      "storeName": "판매처명 (예: 29CM)",
      "storeType": "공식몰 | 편집샵 | 리셀 | 오픈마켓",
      "originalPrice": 289000,
      "discountRate": 15,
      "salePrice": 245650,
      "shippingFee": 0,
      "shippingText": "무료배송",
      "stockStatus": "in_stock" | "low_stock" | "sold_out" | "check_required",
      "priceNote": "쿠폰 적용 시 추가 할인 가능 / 참고 시세 등",
      "url": "실제 검색된 상품 URL이 있으면 입력, 없으면 빈 문자열"
    }
  ],
  "similarStyles": [
    {
      "id": "sim-1",
      "tier": "similar" | "budget_pick",
      "brand": "브랜드명",
      "name": "추천 상품명",
      "category": "카테고리",
      "estimatedPrice": 129000,
      "priceComparisonText": "원본 대비 약 55% 절약",
      "matchReason": "동일한 더블 브레스티드 라펠과 드롭 숄더 실루엣",
      "keyDetail": "울 블렌드 · 차콜 그레이",
      "storeName": "무신사"
    }
  ]
}
\`\`\`` : '- url 필드는 빈 문자열("")로 두고, matchStatus는 "exact" | "partial" | "not_found", stockStatus는 "in_stock" | "low_stock" | "sold_out" | "check_required", similarStyles[].tier는 "similar" | "budget_pick"만 사용하세요.'}`;

    let response;
    let usedSearchFallback = false;

    if (shouldAttemptGoogleSearch()) {
      try {
        response = await callGeminiWithRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: { parts: [...imageParts, { text: buildAnalyzePrompt(true) }] },
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                tools: [{ googleSearch: {} }],
              },
            }),
          1,
          'vision/analyze:googleSearch'
        );
      } catch (searchErr) {
        if (isQuotaError(searchErr)) {
          logGemini(
            'warn',
            'vision/analyze',
            'Google Search 그라운딩 한도 초과(429)로 스키마 기반 AI 비전 분석으로 전환합니다.',
            summarizeError(searchErr)
          );
          markGoogleSearchQuotaExceeded();
          usedSearchFallback = true;
        } else if (isRetryableError(searchErr)) {
          logGemini(
            'warn',
            'vision/analyze',
            'Google Search 그라운딩 일시 오류로 스키마 기반 AI 비전 분석으로 전환합니다.',
            summarizeError(searchErr)
          );
          usedSearchFallback = true;
        } else {
          throw searchErr;
        }
      }
    } else {
      usedSearchFallback = true;
    }

    if (usedSearchFallback || !response) {
      usedSearchFallback = true;
      response = await generateJsonWithModelFallback(
        ai,
        { parts: [...imageParts, { text: buildAnalyzePrompt(false) }] },
        ANALYZE_RESPONSE_SCHEMA,
        'vision/analyze'
      );
    }

    const rawText = response.text ?? '';
    const parsed = await parseOrStructureJson<{
      matchStatus?: 'exact' | 'partial' | 'not_found';
      matchSummary?: string;
      dataLimitations?: string;
      product?: {
        brand?: string;
        brandKo?: string;
        name?: string;
        styleCode?: string;
        styleCodeVerified?: boolean;
        category?: string;
        color?: string;
        material?: string;
        fit?: string;
        season?: string;
        estimatedRetailPrice?: number;
        priceVerified?: boolean;
        description?: string;
        styleKeywords?: string[];
      };
      offers?: Array<{
        storeName?: string;
        storeType?: string;
        originalPrice?: number;
        discountRate?: number;
        salePrice?: number;
        shippingFee?: number;
        shippingText?: string;
        stockStatus?: 'in_stock' | 'low_stock' | 'sold_out' | 'check_required';
        priceNote?: string;
        url?: string;
      }>;
      similarStyles?: Array<{
        id?: string;
        tier?: 'similar' | 'budget_pick';
        brand?: string;
        name?: string;
        category?: string;
        estimatedPrice?: number;
        priceComparisonText?: string;
        matchReason?: string;
        keyDetail?: string;
        storeName?: string;
      }>;
    }>(ai, rawText, ANALYZE_RESPONSE_SCHEMA, 'vision/analyze');

    const groundingSources = extractGroundingSources(response);

    const productBrand = parsed.product?.brand || '미확인 브랜드';
    const productName = parsed.product?.name || selectedLabel || '의류 아이템';
    const searchKeyword = `${productBrand !== '미확인 브랜드' ? productBrand : ''} ${productName}`.trim();

    const sanitizedOffers = (Array.isArray(parsed.offers) ? parsed.offers : [])
      .filter((offer) => isPlainObject(offer))
      .map((offer, idx) => {
      const storeName = offer.storeName || '네이버 쇼핑';
      const hasValidExternalUrl =
        typeof offer.url === 'string' &&
        (offer.url.startsWith('https://') || offer.url.startsWith('http://')) &&
        groundingSources.some((src) => src.uri === offer.url);

      const matchedGrounded = !hasValidExternalUrl
        ? groundingSources.find((src) =>
            src.title.toLowerCase().includes(storeName.toLowerCase()) ||
            src.uri.toLowerCase().includes(storeName.toLowerCase().replace(/\s+/g, ''))
          )
        : undefined;

      const salePrice = Number(offer.salePrice) || Number(offer.originalPrice) || 0;
      const originalPrice = Number(offer.originalPrice) || salePrice;
      const discountRate =
        typeof offer.discountRate === 'number'
          ? Math.max(0, Math.min(95, Math.round(offer.discountRate)))
          : originalPrice > salePrice && originalPrice > 0
            ? Math.round(((originalPrice - salePrice) / originalPrice) * 100)
            : 0;
      const shippingFee = typeof offer.shippingFee === 'number' ? Math.max(0, offer.shippingFee) : 0;

      return {
        id: `offer-${idx + 1}`,
        storeName,
        storeType: offer.storeType || '온라인 판매처',
        originalPrice,
        discountRate,
        salePrice,
        shippingFee,
        shippingText: offer.shippingText || (shippingFee === 0 ? '무료배송' : `배송비 ${shippingFee.toLocaleString('ko-KR')}원`),
        stockStatus: (['in_stock', 'low_stock', 'sold_out', 'check_required'].includes(offer.stockStatus || '')
          ? offer.stockStatus
          : 'check_required') as 'in_stock' | 'low_stock' | 'sold_out' | 'check_required',
        priceNote: offer.priceNote || '판매처 상세 페이지에서 최종 혜택 확인',
        url: hasValidExternalUrl
          ? (offer.url as string)
          : matchedGrounded?.uri || buildShoppingSearchUrl(storeName, searchKeyword),
        isGroundedSource: Boolean(hasValidExternalUrl || matchedGrounded),
      };
    });

    const sanitizedSimilar = (Array.isArray(parsed.similarStyles) ? parsed.similarStyles : [])
      .filter((sim) => isPlainObject(sim))
      .map((sim, idx) => {
      const storeName = sim.storeName || '무신사';
      const simBrand = sim.brand || '국내 컨템포러리';
      const simName = sim.name || '유사 스타일 아이템';
      return {
        id: sim.id || `sim-${idx + 1}`,
        tier: (sim.tier === 'budget_pick' ? 'budget_pick' : 'similar') as 'similar' | 'budget_pick',
        brand: simBrand,
        name: simName,
        category: sim.category || parsed.product?.category || selectedCategory || '의류',
        estimatedPrice: Number(sim.estimatedPrice) || 0,
        priceComparisonText: sim.priceComparisonText || '유사 디자인 추천',
        matchReason: sim.matchReason || '비슷한 실루엣과 컬러 톤을 갖춘 대안 아이템입니다.',
        keyDetail: sim.keyDetail || '데일리 스타일링 추천',
        storeName,
        searchUrl: buildShoppingSearchUrl(storeName, `${simBrand} ${simName}`),
      };
    });

    const styleCodeVerified = usedSearchFallback ? false : Boolean(parsed.product?.styleCodeVerified);
    const priceVerified = usedSearchFallback ? false : Boolean(parsed.product?.priceVerified);
    const baseLimitation =
      parsed.dataLimitations ||
      (!styleCodeVerified || !priceVerified
        ? 'AI 비전 분석 기반 참고 정보입니다. 정확한 품번·실시간 재고 및 최종 판매가는 구매 전 판매처 상세 페이지에서 확인해 주세요.'
        : '');
    const normalizedMatchStatus =
      parsed.matchStatus === 'exact' || parsed.matchStatus === 'partial' || parsed.matchStatus === 'not_found'
        ? parsed.matchStatus
        : 'partial';

    res.json({
      matchStatus: normalizedMatchStatus,
      matchSummary: parsed.matchSummary || '이미지 특징을 기반으로 가장 유사한 브랜드와 판매처를 분석했습니다.',
      dataLimitations: baseLimitation,
      product: {
        brand: productBrand,
        brandKo: parsed.product?.brandKo || productBrand,
        name: productName,
        styleCode: parsed.product?.styleCode || '미확인 (판매처 확인 필요)',
        styleCodeVerified,
        category: parsed.product?.category || selectedCategory || '의류',
        color: parsed.product?.color || '미확인',
        material: parsed.product?.material || '상세 페이지 확인 필요',
        fit: parsed.product?.fit || '레귤러 핏',
        season: parsed.product?.season || '사계절',
        estimatedRetailPrice: Number(parsed.product?.estimatedRetailPrice) || 0,
        priceVerified,
        description: parsed.product?.description || '이미지 비전 분석으로 도출된 주요 의류 특징입니다.',
        styleKeywords: Array.isArray(parsed.product?.styleKeywords)
          ? parsed.product.styleKeywords.filter((kw): kw is string => typeof kw === 'string' && kw.trim().length > 0).slice(0, 5)
          : [],
      },
      offers: sanitizedOffers,
      similarStyles: sanitizedSimilar,
      groundingSources,
      searchMode: usedSearchFallback ? 'ai_analysis' : 'google_search',
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const formatted = formatErrorResponse(err);
    logGemini('error', 'vision/analyze', '의류 상세 분석 요청 실패', {
      status: formatted.status,
      elapsedMs: Date.now() - startedAt,
      ...summarizeError(err),
    });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Real-Time Fashion Trend & Price Search (Google Search Grounding via gemini-4-hydrogen)
app.post('/api/search/fashion', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const { query } = req.body as { query?: string };
    const cleanQuery = typeof query === 'string' ? query.trim() : '';
    if (!cleanQuery) {
      res.status(400).json({ error: '검색할 브랜드명, 상품명 또는 패션 트렌드 키워드를 입력해 주세요.' });
      return;
    }

    const cacheKey = `${getApiKeyTag()}::${cleanQuery.toLowerCase()}`;
    const cached = fashionSearchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        ...cached.payload,
        elapsedMs: Math.max(10, Date.now() - startedAt),
      });
      return;
    }

    const ai = getGeminiClient();

    const buildSearchPrompt = (useWebSearch: boolean) => `당신은 한국 패션 커머스 및 최신 트렌드 리서치 전문가입니다.
사용자 검색어: "${cleanQuery}"

${useWebSearch ? 'Google Search를 활용하여' : '한국 패션 커머스 및 브랜드 시세 지식을 바탕으로'} 최신 한국 패션 시장 정보, 실제 브랜드·인기 제품군, 온라인 참고 시세 및 주요 구매처 동향을 조사하세요.
확인되지 않은 가격이나 품번은 확정 사실처럼 쓰지 말고 참고 가격대로 안내하세요.
marketInsights는 정확히 3개의 핵심 인사이트로, highlightedItems는 4개의 대표 상품으로 구성하세요.
${useWebSearch ? `
반드시 아래 JSON 형식만 \`\`\`json 코드 블록으로 반환하세요:
\`\`\`json
{
  "headline": "최신 검색 결과 핵심 한 줄 요약",
  "summary": "최신 패션 트렌드 및 가격 동향 요약 (2~3문장)",
  "marketInsights": [
    "핵심 포인트 1 (예: 주요 인기 컬러/실루엣)",
    "핵심 포인트 2 (예: 온라인 주요 입점처 및 할인 동향)",
    "핵심 포인트 3 (예: 오프라인 시착 추천 상권)"
  ],
  "highlightedItems": [
    {
      "brand": "실제 브랜드명",
      "name": "인기 상품명",
      "priceRange": "약 189,000원 ~ 229,000원",
      "storeName": "무신사",
      "note": "특징 또는 인기 이유 한 줄"
    }
  ]
}
\`\`\`` : ''}`;

    let response;
    let usedSearchFallback = false;

    if (shouldAttemptGoogleSearch()) {
      try {
        response = await callGeminiWithRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: buildSearchPrompt(true),
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                tools: [{ googleSearch: {} }],
              },
            }),
          1,
          'search/fashion:googleSearch'
        );
      } catch (searchErr) {
        if (isQuotaError(searchErr)) {
          logGemini(
            'warn',
            'search/fashion',
            'Google Search 그라운딩 한도 초과(429)로 스키마 기반 AI 검색으로 전환합니다.',
            summarizeError(searchErr)
          );
          markGoogleSearchQuotaExceeded();
          usedSearchFallback = true;
        } else if (isRetryableError(searchErr)) {
          logGemini(
            'warn',
            'search/fashion',
            'Google Search 그라운딩 일시 오류로 스키마 기반 AI 검색으로 전환합니다.',
            summarizeError(searchErr)
          );
          usedSearchFallback = true;
        } else {
          throw searchErr;
        }
      }
    } else {
      usedSearchFallback = true;
    }

    if (usedSearchFallback || !response) {
      usedSearchFallback = true;
      response = await generateJsonWithModelFallback(
        ai,
        buildSearchPrompt(false),
        FASHION_SEARCH_RESPONSE_SCHEMA,
        'search/fashion'
      );
    }

    const parsed = await parseOrStructureJson<{
      headline?: string;
      summary?: string;
      marketInsights?: string[];
      highlightedItems?: Array<{
        brand?: string;
        name?: string;
        priceRange?: string;
        storeName?: string;
        note?: string;
      }>;
    }>(ai, response.text ?? '{}', FASHION_SEARCH_RESPONSE_SCHEMA, 'search/fashion');

    const groundingSources = extractGroundingSources(response);

    const highlightedItems = (Array.isArray(parsed.highlightedItems) ? parsed.highlightedItems : [])
      .filter((item) => isPlainObject(item))
      .slice(0, 4)
      .map((item, idx) => {
      const brand = item.brand || '트렌드 브랜드';
      const name = item.name || cleanQuery;
      const storeName = item.storeName || '네이버 쇼핑';
      return {
        id: `trend-item-${idx + 1}`,
        brand,
        name,
        priceRange: item.priceRange || '판매처 확인 필요',
        storeName,
        note: item.note || 'AI 패션 리서치 추천 아이템',
        searchUrl: buildShoppingSearchUrl(storeName, `${brand} ${name}`),
      };
    });

    const marketInsights = Array.isArray(parsed.marketInsights)
      ? parsed.marketInsights.filter((insight): insight is string => typeof insight === 'string' && insight.trim().length > 0).slice(0, 3)
      : [];

    const payload = {
      query: cleanQuery,
      headline: parsed.headline || `"${cleanQuery}" 패션 트렌드 브리핑`,
      summary: parsed.summary || 'AI 패션 리서치 결과를 바탕으로 요약한 트렌드 동향입니다.',
      marketInsights,
      highlightedItems,
      groundingSources,
      searchMode: usedSearchFallback ? 'ai_analysis' : 'google_search',
      elapsedMs: Date.now() - startedAt,
    };

    if (fashionSearchCache.size >= 50) {
      const firstKey = fashionSearchCache.keys().next().value;
      if (firstKey) fashionSearchCache.delete(firstKey);
    }
    fashionSearchCache.set(cacheKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      payload,
    });

    res.json(payload);
  } catch (err) {
    const formatted = formatErrorResponse(err);
    logGemini('error', 'search/fashion', '패션 트렌드 검색 요청 실패', {
      status: formatted.status,
      elapsedMs: Date.now() - startedAt,
      ...summarizeError(err),
    });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {
          server: httpServer,
        },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    logGemini('info', 'startup', `Fashion Scanner server running on http://0.0.0.0:${PORT}`, {
      geminiConfigured: isGeminiKeyConfigured(),
      endpoints: [
        'GET /api/health',
        'POST /api/vision/detect',
        'POST /api/vision/analyze',
        'POST /api/search/fashion',
      ],
    });
  });
}

startServer();
