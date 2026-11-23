import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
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

function extractJsonBlock(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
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

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function formatErrorResponse(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; statusCode?: number; message?: string };
  const rawMessage = errorObj?.message || '알 수 없는 오류가 발생했습니다.';
  const status = errorObj?.statusCode || errorObj?.status || 500;

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API 키 인증에 실패했습니다. Settings > Secrets 패널에서 GEMINI_API_KEY를 확인해 주세요.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: '요청 한도를 초과했습니다. 잠시 후 다시 시도하거나 Settings > Secrets에서 API 키를 확인해 주세요.',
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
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
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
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
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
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
    };

    const normalizedItems = (parsed.items ?? [])
      .filter((item) => Array.isArray(item.box2d) && item.box2d.length === 4)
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

    res.json({
      hasClothing: Boolean(parsed.hasClothing) && normalizedItems.length > 0,
      message: parsed.message || (normalizedItems.length > 0 ? '의류 영역을 자동으로 인식했습니다.' : '사진에서 의류를 찾지 못했습니다.'),
      overallStyle: parsed.overallStyle || '컨템포러리 캐주얼',
      items: normalizedItems,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const formatted = formatErrorResponse(err);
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

    parts.push({
      text: `당신은 한국 패션 커머스 전문 AI 비전 애널리스트입니다.
첫 번째 이미지는 사용자가 선택한 의류 영역 크롭이며${fullImageBase64 ? ', 두 번째 이미지는 전체 착장 참고 이미지입니다' : ''}.
선택된 힌트: 카테고리="${selectedCategory || '미지정'}", 라벨="${selectedLabel || '미지정'}".
${personaNote}
${similarInstruction}

Google Search를 활용하여 실제 국내외 패션 브랜드(예: 무신사 스탠다드, 던스트, 아미, 르메르, 코스, 아크테릭스, 살로몬, 포터, 마뗑킴, 인사일런스, 쿠어, 렉토, 띠어리, 폴로 랄프로렌, 자라, 아르켓 등)와 실존하는 상품군·시세를 조사하세요.

중요 원칙 (PRD 4.5 준수):
- 실제 확인되지 않은 품번(styleCode)이나 실시간 재고·가격을 확정 사실처럼 단정하지 말고, 추정/참고 정보인 경우 styleCodeVerified: false, priceVerified: false로 표기하고 dataLimitations에 명확히 안내하세요.
- 한국 주요 온라인 판매처(무신사, 29CM, W컨셉, SSF샵, KREAM, 공식 브랜드몰, 네이버 쇼핑 등) 기준 4~5개 판매처 비교 정보를 구성하세요. 가격은 원(KRW) 정수.
- 유사 스타일(similar) 3개 + 가성비 대안(budget_pick) 3개, 총 6개의 실제 브랜드 기반 추천 아이템을 제시하세요.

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
\`\`\``,
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ googleSearch: {} }],
      },
    });

    const rawText = response.text ?? '';
    const parsed = extractJsonBlock(rawText) as {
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
    };

    const groundingSources = extractGroundingSources(response);

    const productBrand = parsed.product?.brand || '미확인 브랜드';
    const productName = parsed.product?.name || selectedLabel || '의류 아이템';
    const searchKeyword = `${productBrand !== '미확인 브랜드' ? productBrand : ''} ${productName}`.trim();

    const sanitizedOffers = (parsed.offers ?? []).map((offer, idx) => {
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

    const sanitizedSimilar = (parsed.similarStyles ?? []).map((sim, idx) => {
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

    res.json({
      matchStatus: parsed.matchStatus || 'partial',
      matchSummary: parsed.matchSummary || '이미지 특징을 기반으로 가장 유사한 브랜드와 판매처를 분석했습니다.',
      dataLimitations:
        parsed.dataLimitations ||
        (!parsed.product?.styleCodeVerified || !parsed.product?.priceVerified
          ? '일부 품번·실시간 재고 및 판매가는 검색 시점 기준 참고 정보이며, 구매 전 판매처 상세 페이지 확인이 필요합니다.'
          : ''),
      product: {
        brand: productBrand,
        brandKo: parsed.product?.brandKo || productBrand,
        name: productName,
        styleCode: parsed.product?.styleCode || '미확인 (판매처 확인 필요)',
        styleCodeVerified: Boolean(parsed.product?.styleCodeVerified),
        category: parsed.product?.category || selectedCategory || '의류',
        color: parsed.product?.color || '미확인',
        material: parsed.product?.material || '상세 페이지 확인 필요',
        fit: parsed.product?.fit || '레귤러 핏',
        season: parsed.product?.season || '사계절',
        estimatedRetailPrice: Number(parsed.product?.estimatedRetailPrice) || 0,
        priceVerified: Boolean(parsed.product?.priceVerified),
        description: parsed.product?.description || '이미지 비전 분석으로 도출된 주요 의류 특징입니다.',
        styleKeywords: Array.isArray(parsed.product?.styleKeywords) ? parsed.product.styleKeywords.slice(0, 5) : [],
      },
      offers: sanitizedOffers,
      similarStyles: sanitizedSimilar,
      groundingSources,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const formatted = formatErrorResponse(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// REQ-04: Nearby Offline Fashion Store Discovery (Grounded via Gemini Google Search + Distance Calculation)
app.post('/api/stores/nearby', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const { brand, brandKo, category, productName, district, lat, lng } = req.body as {
      brand?: string;
      brandKo?: string;
      category?: string;
      productName?: string;
      district?: string;
      lat?: number;
      lng?: number;
    };

    const userLat = typeof lat === 'number' && !Number.isNaN(lat) ? lat : 37.5446;
    const userLng = typeof lng === 'number' && !Number.isNaN(lng) ? lng : 127.0567;
    const districtName = district || '성수동';
    const targetBrand = brandKo || brand || '컨템포러리 패션';

    const ai = getGeminiClient();

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `당신은 한국 오프라인 패션 매장 O2O 안내 전문가입니다.
사용자 기준 위치: ${districtName} (위도 ${userLat.toFixed(4)}, 경도 ${userLng.toFixed(4)}).
찾고 있는 브랜드/아이템: 브랜드="${targetBrand}" (${brand || ''}), 카테고리="${category || '의류'}", 제품="${productName || ''}".

Google Search를 사용해 실제 한국 서울/수도권(특히 ${districtName} 인근 및 접근 가능한 주요 상권)에 존재하는 오프라인 매장 5곳을 찾아주세요.
- 해당 브랜드의 실제 플래그십 스토어, 백화점 입점 매장(더현대 서울, 신세계 강남, 롯데백화점 본점, 갤러리아 등), 또는 해당 브랜드를 취급하거나 동일 카테고리를 직접 입어볼 수 있는 대표 편집샵(무신사 엠프티 성수, 29CM 성수, 비이커 한남/성수, 웍스아웃, 카시나, EQL 성수 등)을 우선 선정하세요.
- 각 매장의 실제 도로명 주소와 정확한 위도(lat), 경도(lng), 영업시간, 대표 전화번호(확인 불가 시 "매장 문의")를 조사하세요.
- 오프라인 실시간 개별 사이즈 재고는 확정할 수 없으므로 stockNote에 방문 전 확인 필요 여부를 정직하게 안내하세요.

반드시 아래 JSON 형식만 \`\`\`json 코드 블록으로 반환하세요:
\`\`\`json
{
  "stores": [
    {
      "id": "store-1",
      "name": "매장 공식 명칭",
      "storeType": "flagship" | "department" | "select_shop",
      "address": "실제 도로명 주소",
      "district": "상권명 (예: 성수, 강남, 한남)",
      "lat": 37.5445,
      "lng": 127.0560,
      "hours": "11:00 - 20:00",
      "phone": "02-0000-0000 또는 매장 문의",
      "stockGuidance": "likely_available" | "visit_confirm" | "call_required",
      "stockNote": "브랜드 취급 매장 · 개별 사이즈 재고는 방문 전 확인 권장",
      "handlingNote": "해당 브랜드 직영 플래그십 / 주요 시즌 라인 입점 등"
    }
  ]
}
\`\`\``,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ googleSearch: {} }],
      },
    });

    const parsed = extractJsonBlock(response.text ?? '{}') as {
      stores?: Array<{
        id?: string;
        name?: string;
        storeType?: 'flagship' | 'department' | 'select_shop';
        address?: string;
        district?: string;
        lat?: number;
        lng?: number;
        hours?: string;
        phone?: string;
        stockGuidance?: 'likely_available' | 'visit_confirm' | 'call_required';
        stockNote?: string;
        handlingNote?: string;
      }>;
    };

    const groundingSources = extractGroundingSources(response);

    const stores = (parsed.stores ?? [])
      .filter((s) => s.name && typeof s.lat === 'number' && typeof s.lng === 'number')
      .map((s, idx) => {
        const sLat = Number(s.lat);
        const sLng = Number(s.lng);
        const distanceKm = haversineKm(userLat, userLng, sLat, sLng);
        const encodedName = encodeURIComponent(s.name || '');
        return {
          id: s.id || `store-${idx + 1}`,
          name: s.name || '오프라인 취급 매장',
          storeType: (['flagship', 'department', 'select_shop'].includes(s.storeType || '')
            ? s.storeType
            : 'select_shop') as 'flagship' | 'department' | 'select_shop',
          address: s.address || '서울특별시',
          district: s.district || districtName,
          lat: sLat,
          lng: sLng,
          distanceKm,
          hours: s.hours || '11:00 - 20:00 (방문 전 확인 권장)',
          phone: s.phone || '매장 문의',
          stockGuidance: (['likely_available', 'visit_confirm', 'call_required'].includes(s.stockGuidance || '')
            ? s.stockGuidance
            : 'visit_confirm') as 'likely_available' | 'visit_confirm' | 'call_required',
          stockNote: s.stockNote || '오프라인 실시간 재고 정보는 제한적입니다. 방문 전 유선 확인을 권장합니다.',
          handlingNote: s.handlingNote || `${targetBrand} 및 유사 스타일 취급 매장`,
          naverMapUrl: `https://map.naver.com/p/search/${encodedName}`,
          kakaoMapUrl: `https://map.kakao.com/link/search/${encodedName}`,
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);

    res.json({
      stores,
      groundingSources,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const formatted = formatErrorResponse(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Fashion Scanner server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
