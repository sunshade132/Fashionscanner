import type {
  Box2D,
  DetectedGarment,
  DetectResponse,
  FashionAnalysisResult,
  FashionSearchBriefing,
  GroundingSource,
  ProductInfo,
  SimilarStyleItem,
  StoreOffer,
} from '../types/fashion';

export interface SchemaNode {
  type: string;
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
  required?: string[];
}

export interface ValidationReport<T> {
  data: T;
  isValid: boolean;
  missingRequired: string[];
  typeMismatches: string[];
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function coerceNumericValue(value: unknown, integerOnly: boolean): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return integerOnly ? Math.round(value) : value;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[,\s원₩]/g, '').trim();
    if (cleaned && /^-?\d+(\.\d+)?$/.test(cleaned)) {
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed)) {
        return integerOnly ? Math.round(parsed) : parsed;
      }
    }
  }
  return null;
}

function logSchemaWarning(
  context: string,
  missingRequired: string[],
  typeMismatches: string[],
  customLogger?: (message: string, meta: Record<string, unknown>) => void
): void {
  const message =
    'Gemini 응답 데이터의 필수 필드 누락 또는 형식 불일치가 감지되어 안전한 대체값을 적용하고 유효한 데이터를 유지합니다.';
  const meta = {
    missingRequiredCount: missingRequired.length,
    missingRequired: missingRequired.slice(0, 15),
    typeMismatchCount: typeMismatches.length,
    typeMismatches: typeMismatches.slice(0, 15),
  };

  if (customLogger) {
    customLogger(message, meta);
    return;
  }
  console.warn(`[GeminiValidator:${context}] ${message}`, meta);
}

function sanitizeNodeBySchema(
  value: unknown,
  schema: SchemaNode,
  pathStr: string,
  missingRequired: string[],
  typeMismatches: string[]
): unknown {
  const nodeType = String(schema.type).toUpperCase();

  if (nodeType === 'OBJECT') {
    if (!isPlainObject(value)) {
      typeMismatches.push(
        `${pathStr} (expected OBJECT, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value})`
      );
      const fallbackObj: Record<string, unknown> = {};
      if (schema.properties) {
        for (const reqKey of schema.required ?? []) {
          missingRequired.push(pathStr === '$' ? reqKey : `${pathStr}.${reqKey}`);
          const propSchema = schema.properties[reqKey];
          const propType = String(propSchema?.type ?? '').toUpperCase();
          if (propType === 'ARRAY') fallbackObj[reqKey] = [];
          else if (propType === 'OBJECT') fallbackObj[reqKey] = {};
        }
      }
      return fallbackObj;
    }

    const result: Record<string, unknown> = { ...value };
    const properties = schema.properties ?? {};
    const requiredSet = new Set(schema.required ?? []);

    for (const reqKey of requiredSet) {
      const propPath = pathStr === '$' ? reqKey : `${pathStr}.${reqKey}`;
      const propValue = value[reqKey];
      if (propValue === undefined || propValue === null) {
        missingRequired.push(propPath);
        const propSchema = properties[reqKey];
        const propType = String(propSchema?.type ?? '').toUpperCase();
        if (propType === 'ARRAY') result[reqKey] = [];
        else if (propType === 'OBJECT') result[reqKey] = {};
      }
    }

    for (const [key, propSchema] of Object.entries(properties)) {
      const propValue = value[key];
      if (propValue === undefined || propValue === null) {
        continue;
      }
      const propPath = pathStr === '$' ? key : `${pathStr}.${key}`;
      result[key] = sanitizeNodeBySchema(
        propValue,
        propSchema,
        propPath,
        missingRequired,
        typeMismatches
      );
    }

    return result;
  }

  if (nodeType === 'ARRAY') {
    if (!Array.isArray(value)) {
      typeMismatches.push(`${pathStr} (expected ARRAY, got ${typeof value})`);
      return [];
    }
    if (!schema.items) {
      return value;
    }
    return value
      .map((item, idx) =>
        sanitizeNodeBySchema(
          item,
          schema.items!,
          `${pathStr}[${idx}]`,
          missingRequired,
          typeMismatches
        )
      )
      .filter((item) => item !== undefined && item !== null);
  }

  if (nodeType === 'STRING') {
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') {
      typeMismatches.push(`${pathStr} (expected STRING, coerced from ${typeof value})`);
      return String(value);
    }
    typeMismatches.push(`${pathStr} (expected STRING, got ${typeof value})`);
    return '';
  }

  if (nodeType === 'INTEGER' || nodeType === 'NUMBER') {
    const integerOnly = nodeType === 'INTEGER';
    const numeric = coerceNumericValue(value, integerOnly);
    if (numeric !== null) {
      if (typeof value !== 'number') {
        typeMismatches.push(`${pathStr} (expected ${nodeType}, coerced from ${typeof value})`);
      }
      return numeric;
    }
    typeMismatches.push(`${pathStr} (expected ${nodeType}, got ${typeof value})`);
    return undefined;
  }

  if (nodeType === 'BOOLEAN') {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const lower = value.trim().toLowerCase();
      if (lower === 'true') {
        typeMismatches.push(`${pathStr} (expected BOOLEAN, coerced from string)`);
        return true;
      }
      if (lower === 'false') {
        typeMismatches.push(`${pathStr} (expected BOOLEAN, coerced from string)`);
        return false;
      }
    }
    typeMismatches.push(`${pathStr} (expected BOOLEAN, got ${typeof value})`);
    return undefined;
  }

  return value;
}

export function validateByJsonSchema<T>(
  rawData: unknown,
  schema: SchemaNode,
  context: string,
  customLogger?: (message: string, meta: Record<string, unknown>) => void
): ValidationReport<T> {
  const missingRequired: string[] = [];
  const typeMismatches: string[] = [];

  const sanitized = sanitizeNodeBySchema(
    rawData,
    schema,
    '$',
    missingRequired,
    typeMismatches
  ) as T;

  const isValid = missingRequired.length === 0 && typeMismatches.length === 0;
  if (!isValid) {
    logSchemaWarning(context, missingRequired, typeMismatches, customLogger);
  }

  return {
    data: sanitized,
    isValid,
    missingRequired,
    typeMismatches,
  };
}

function readString(
  obj: Record<string, unknown>,
  key: string,
  fallback: string,
  pathPrefix: string,
  missingRequired: string[],
  required = true
): string {
  const val = obj[key];
  if (typeof val === 'string' && val.trim().length > 0) {
    return val.trim();
  }
  if (required) {
    missingRequired.push(pathPrefix ? `${pathPrefix}.${key}` : key);
  }
  return fallback;
}

function readNumber(
  obj: Record<string, unknown>,
  key: string,
  fallback: number,
  pathPrefix: string,
  missingRequired: string[],
  typeMismatches: string[],
  required = true
): number {
  const raw = obj[key];
  if (raw === undefined || raw === null) {
    if (required) {
      missingRequired.push(pathPrefix ? `${pathPrefix}.${key}` : key);
    }
    return fallback;
  }
  const coerced = coerceNumericValue(raw, true);
  if (coerced !== null) {
    if (typeof raw !== 'number') {
      typeMismatches.push(`${pathPrefix ? `${pathPrefix}.${key}` : key} (coerced to number)`);
    }
    return coerced;
  }
  typeMismatches.push(`${pathPrefix ? `${pathPrefix}.${key}` : key} (invalid number)`);
  return fallback;
}

function sanitizeGroundingSources(raw: unknown): GroundingSource[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isPlainObject)
    .map((item) => {
      const uri = typeof item.uri === 'string' ? item.uri.trim() : '';
      const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : uri;
      return uri ? { title, uri } : null;
    })
    .filter((src): src is GroundingSource => src !== null);
}

export function validateDetectResponse(raw: unknown, context = 'client:vision/detect'): DetectResponse {
  const missingRequired: string[] = [];
  const typeMismatches: string[] = [];
  const root = isPlainObject(raw) ? raw : {};

  if (!isPlainObject(raw)) {
    typeMismatches.push('$ (expected OBJECT)');
  }

  const rawItems = Array.isArray(root.items) ? root.items : [];
  if (!Array.isArray(root.items)) {
    missingRequired.push('items');
  }

  const items: DetectedGarment[] = rawItems
    .filter(isPlainObject)
    .map((item, idx): DetectedGarment | null => {
      const rawBox = item.box2d;
      if (!Array.isArray(rawBox) || rawBox.length !== 4) {
        typeMismatches.push(`items[${idx}].box2d (expected 4-number tuple)`);
        return null;
      }
      const nums = rawBox.map((n) => coerceNumericValue(n, true));
      if (nums.some((n) => n === null)) {
        typeMismatches.push(`items[${idx}].box2d (non-numeric coordinate)`);
        return null;
      }
      const [rawYmin, rawXmin, rawYmax, rawXmax] = nums as [number, number, number, number];
      const ymin = Math.max(0, Math.min(950, rawYmin));
      const xmin = Math.max(0, Math.min(950, rawXmin));
      const ymax = Math.max(ymin + 40, Math.min(1000, rawYmax));
      const xmax = Math.max(xmin + 40, Math.min(1000, rawXmax));

      return {
        id: readString(item, 'id', `item-${idx + 1}`, `items[${idx}]`, missingRequired, false),
        label: readString(item, 'label', '의류 아이템', `items[${idx}]`, missingRequired),
        category: readString(item, 'category', '의류', `items[${idx}]`, missingRequired),
        color: readString(item, 'color', '', `items[${idx}]`, missingRequired, false),
        confidence: item.confidence === 'high' ? 'high' : 'medium',
        box2d: [ymin, xmin, ymax, xmax] as Box2D,
      };
    })
    .filter((item): item is DetectedGarment => item !== null);

  let hasClothing: boolean;
  if (typeof root.hasClothing === 'boolean') {
    hasClothing = root.hasClothing && items.length > 0;
  } else {
    missingRequired.push('hasClothing');
    hasClothing = items.length > 0;
  }

  const message = readString(
    root,
    'message',
    items.length > 0 ? '의류 영역을 자동으로 인식했습니다.' : '사진에서 의류를 찾지 못했습니다.',
    '',
    missingRequired,
    false
  );
  const overallStyle = readString(root, 'overallStyle', '컨템포러리 캐주얼', '', missingRequired, false);
  const elapsedMs = readNumber(root, 'elapsedMs', 0, '', missingRequired, typeMismatches, false);

  if (missingRequired.length > 0 || typeMismatches.length > 0) {
    logSchemaWarning(context, missingRequired, typeMismatches);
  }

  return {
    hasClothing,
    message,
    overallStyle,
    items,
    elapsedMs: Math.max(0, elapsedMs),
  };
}

export type AnalysisApiPayload = Omit<
  FashionAnalysisResult,
  'id' | 'createdAt' | 'fullImageUrl' | 'croppedImageUrl' | 'selectedBox'
>;

export function validateAnalysisResponse(
  raw: unknown,
  context = 'client:vision/analyze'
): AnalysisApiPayload {
  const missingRequired: string[] = [];
  const typeMismatches: string[] = [];
  const root = isPlainObject(raw) ? raw : {};

  if (!isPlainObject(raw)) {
    typeMismatches.push('$ (expected OBJECT)');
  }

  const rawMatchStatus = root.matchStatus;
  const matchStatus: FashionAnalysisResult['matchStatus'] =
    rawMatchStatus === 'exact' || rawMatchStatus === 'partial' || rawMatchStatus === 'not_found'
      ? rawMatchStatus
      : (missingRequired.push('matchStatus'), 'partial');

  const matchSummary = readString(
    root,
    'matchSummary',
    '이미지 특징을 기반으로 가장 유사한 브랜드와 판매처를 분석했습니다.',
    '',
    missingRequired
  );
  const dataLimitations = typeof root.dataLimitations === 'string' ? root.dataLimitations.trim() : '';

  const rawProduct = isPlainObject(root.product) ? root.product : (missingRequired.push('product'), {});
  const brand = readString(rawProduct, 'brand', '미확인 브랜드', 'product', missingRequired);
  const product: ProductInfo = {
    brand,
    brandKo: readString(rawProduct, 'brandKo', brand, 'product', missingRequired, false),
    name: readString(rawProduct, 'name', '의류 아이템', 'product', missingRequired),
    styleCode: readString(
      rawProduct,
      'styleCode',
      '미확인 (판매처 확인 필요)',
      'product',
      missingRequired,
      false
    ),
    styleCodeVerified: Boolean(rawProduct.styleCodeVerified),
    category: readString(rawProduct, 'category', '의류', 'product', missingRequired, false),
    color: readString(rawProduct, 'color', '미확인', 'product', missingRequired, false),
    material: readString(rawProduct, 'material', '상세 페이지 확인 필요', 'product', missingRequired, false),
    fit: readString(rawProduct, 'fit', '레귤러 핏', 'product', missingRequired, false),
    season: readString(rawProduct, 'season', '사계절', 'product', missingRequired, false),
    estimatedRetailPrice: Math.max(
      0,
      readNumber(rawProduct, 'estimatedRetailPrice', 0, 'product', missingRequired, typeMismatches, false)
    ),
    priceVerified: Boolean(rawProduct.priceVerified),
    description: readString(
      rawProduct,
      'description',
      '이미지 비전 분석으로 도출된 주요 의류 특징입니다.',
      'product',
      missingRequired,
      false
    ),
    styleKeywords: Array.isArray(rawProduct.styleKeywords)
      ? rawProduct.styleKeywords
          .filter((kw): kw is string => typeof kw === 'string' && kw.trim().length > 0)
          .slice(0, 5)
      : [],
  };

  if (!Array.isArray(root.offers)) {
    missingRequired.push('offers');
  }
  const offers: StoreOffer[] = (Array.isArray(root.offers) ? root.offers : [])
    .filter(isPlainObject)
    .map((offer, idx): StoreOffer => {
      const storeName = readString(offer, 'storeName', '네이버 쇼핑', `offers[${idx}]`, missingRequired);
      const salePrice = Math.max(
        0,
        readNumber(offer, 'salePrice', 0, `offers[${idx}]`, missingRequired, typeMismatches)
      );
      const originalPrice = Math.max(
        salePrice,
        readNumber(offer, 'originalPrice', salePrice, `offers[${idx}]`, missingRequired, typeMismatches, false)
      );
      const shippingFee = Math.max(
        0,
        readNumber(offer, 'shippingFee', 0, `offers[${idx}]`, missingRequired, typeMismatches, false)
      );
      const rawDiscount = readNumber(
        offer,
        'discountRate',
        originalPrice > salePrice && originalPrice > 0
          ? Math.round(((originalPrice - salePrice) / originalPrice) * 100)
          : 0,
        `offers[${idx}]`,
        missingRequired,
        typeMismatches,
        false
      );
      const stockStatus: StoreOffer['stockStatus'] =
        offer.stockStatus === 'in_stock' ||
        offer.stockStatus === 'low_stock' ||
        offer.stockStatus === 'sold_out' ||
        offer.stockStatus === 'check_required'
          ? offer.stockStatus
          : 'check_required';

      const url = readString(
        offer,
        'url',
        `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(`${product.brand} ${product.name}`)}`,
        `offers[${idx}]`,
        missingRequired,
        false
      );

      return {
        id: readString(offer, 'id', `offer-${idx + 1}`, `offers[${idx}]`, missingRequired, false),
        storeName,
        storeType: readString(offer, 'storeType', '온라인 판매처', `offers[${idx}]`, missingRequired, false),
        originalPrice,
        discountRate: Math.max(0, Math.min(95, rawDiscount)),
        salePrice,
        shippingFee,
        shippingText: readString(
          offer,
          'shippingText',
          shippingFee === 0 ? '무료배송' : `배송비 ${shippingFee.toLocaleString('ko-KR')}원`,
          `offers[${idx}]`,
          missingRequired,
          false
        ),
        stockStatus,
        priceNote: readString(
          offer,
          'priceNote',
          '판매처 상세 페이지에서 최종 혜택 확인',
          `offers[${idx}]`,
          missingRequired,
          false
        ),
        url,
        isGroundedSource: Boolean(offer.isGroundedSource),
      };
    });

  if (!Array.isArray(root.similarStyles)) {
    missingRequired.push('similarStyles');
  }
  const similarStyles: SimilarStyleItem[] = (Array.isArray(root.similarStyles) ? root.similarStyles : [])
    .filter(isPlainObject)
    .map((sim, idx): SimilarStyleItem => {
      const simBrand = readString(sim, 'brand', '국내 컨템포러리', `similarStyles[${idx}]`, missingRequired);
      const simName = readString(sim, 'name', '유사 스타일 아이템', `similarStyles[${idx}]`, missingRequired);
      const storeName = readString(sim, 'storeName', '무신사', `similarStyles[${idx}]`, missingRequired, false);
      return {
        id: readString(sim, 'id', `sim-${idx + 1}`, `similarStyles[${idx}]`, missingRequired, false),
        tier: sim.tier === 'budget_pick' ? 'budget_pick' : 'similar',
        brand: simBrand,
        name: simName,
        category: readString(sim, 'category', product.category, `similarStyles[${idx}]`, missingRequired, false),
        estimatedPrice: Math.max(
          0,
          readNumber(sim, 'estimatedPrice', 0, `similarStyles[${idx}]`, missingRequired, typeMismatches, false)
        ),
        priceComparisonText: readString(
          sim,
          'priceComparisonText',
          '유사 디자인 추천',
          `similarStyles[${idx}]`,
          missingRequired,
          false
        ),
        matchReason: readString(
          sim,
          'matchReason',
          '비슷한 실루엣과 컬러 톤을 갖춘 대안 아이템입니다.',
          `similarStyles[${idx}]`,
          missingRequired,
          false
        ),
        keyDetail: readString(sim, 'keyDetail', '데일리 스타일링 추천', `similarStyles[${idx}]`, missingRequired, false),
        storeName,
        searchUrl: readString(
          sim,
          'searchUrl',
          `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(`${simBrand} ${simName}`)}`,
          `similarStyles[${idx}]`,
          missingRequired,
          false
        ),
      };
    });

  const groundingSources = sanitizeGroundingSources(root.groundingSources);
  const searchMode =
    root.searchMode === 'google_search' || root.searchMode === 'ai_analysis'
      ? root.searchMode
      : 'ai_analysis';
  const elapsedMs = Math.max(0, readNumber(root, 'elapsedMs', 0, '', missingRequired, typeMismatches, false));

  if (missingRequired.length > 0 || typeMismatches.length > 0) {
    logSchemaWarning(context, missingRequired, typeMismatches);
  }

  return {
    matchStatus,
    matchSummary,
    dataLimitations,
    product,
    offers,
    similarStyles,
    groundingSources,
    searchMode,
    elapsedMs,
  };
}

export function validateFashionSearchResponse(
  raw: unknown,
  fallbackQuery: string,
  context = 'client:search/fashion'
): FashionSearchBriefing {
  const missingRequired: string[] = [];
  const typeMismatches: string[] = [];
  const root = isPlainObject(raw) ? raw : {};

  if (!isPlainObject(raw)) {
    typeMismatches.push('$ (expected OBJECT)');
  }

  const query = readString(root, 'query', fallbackQuery, '', missingRequired, false);
  const headline = readString(
    root,
    'headline',
    `"${query}" 패션 트렌드 브리핑`,
    '',
    missingRequired
  );
  const summary = readString(
    root,
    'summary',
    'AI 패션 리서치 결과를 바탕으로 요약한 트렌드 동향입니다.',
    '',
    missingRequired
  );

  if (!Array.isArray(root.marketInsights)) {
    missingRequired.push('marketInsights');
  }
  const marketInsights = (Array.isArray(root.marketInsights) ? root.marketInsights : [])
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, 3);

  if (!Array.isArray(root.highlightedItems)) {
    missingRequired.push('highlightedItems');
  }
  const highlightedItems = (Array.isArray(root.highlightedItems) ? root.highlightedItems : [])
    .filter(isPlainObject)
    .slice(0, 4)
    .map((item, idx) => {
      const brand = readString(item, 'brand', '트렌드 브랜드', `highlightedItems[${idx}]`, missingRequired);
      const name = readString(item, 'name', query, `highlightedItems[${idx}]`, missingRequired);
      const storeName = readString(
        item,
        'storeName',
        '네이버 쇼핑',
        `highlightedItems[${idx}]`,
        missingRequired,
        false
      );
      return {
        id: readString(item, 'id', `trend-item-${idx + 1}`, `highlightedItems[${idx}]`, missingRequired, false),
        brand,
        name,
        priceRange: readString(
          item,
          'priceRange',
          '판매처 확인 필요',
          `highlightedItems[${idx}]`,
          missingRequired,
          false
        ),
        storeName,
        note: readString(
          item,
          'note',
          'AI 패션 리서치 추천 아이템',
          `highlightedItems[${idx}]`,
          missingRequired,
          false
        ),
        searchUrl: readString(
          item,
          'searchUrl',
          `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(`${brand} ${name}`)}`,
          `highlightedItems[${idx}]`,
          missingRequired,
          false
        ),
      };
    });

  const groundingSources = sanitizeGroundingSources(root.groundingSources);
  const searchMode =
    root.searchMode === 'google_search' || root.searchMode === 'ai_analysis'
      ? root.searchMode
      : 'ai_analysis';
  const elapsedMs = Math.max(0, readNumber(root, 'elapsedMs', 0, '', missingRequired, typeMismatches, false));

  if (missingRequired.length > 0 || typeMismatches.length > 0) {
    logSchemaWarning(context, missingRequired, typeMismatches);
  }

  return {
    query,
    headline,
    summary,
    marketInsights,
    highlightedItems,
    groundingSources,
    searchMode,
    elapsedMs,
  };
}
