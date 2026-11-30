export type NavTab = 'lens' | 'trends' | 'wardrobe' | 'mypage';

export type UserPersona = 'sns_style' | 'smart_value';

export type ScanStage = 'idle' | 'error' | 'detecting' | 'selecting' | 'analyzing' | 'result';

export type Box2D = [number, number, number, number]; // [ymin, xmin, ymax, xmax] in 0..1000

export interface DetectedGarment {
  id: string;
  label: string;
  category: string;
  color: string;
  confidence: 'high' | 'medium';
  box2d: Box2D;
}

export interface DetectResponse {
  hasClothing: boolean;
  message: string;
  overallStyle: string;
  items: DetectedGarment[];
  elapsedMs: number;
}

export interface ProductInfo {
  brand: string;
  brandKo: string;
  name: string;
  styleCode: string;
  styleCodeVerified: boolean;
  category: string;
  color: string;
  material: string;
  fit: string;
  season: string;
  estimatedRetailPrice: number;
  priceVerified: boolean;
  description: string;
  styleKeywords: string[];
}

export interface StoreOffer {
  id: string;
  storeName: string;
  storeType: string;
  originalPrice: number;
  discountRate: number;
  salePrice: number;
  shippingFee: number;
  shippingText: string;
  stockStatus: 'in_stock' | 'low_stock' | 'sold_out' | 'check_required';
  priceNote: string;
  url: string;
  isGroundedSource: boolean;
}

export interface SimilarStyleItem {
  id: string;
  tier: 'similar' | 'budget_pick';
  brand: string;
  name: string;
  category: string;
  estimatedPrice: number;
  priceComparisonText: string;
  matchReason: string;
  keyDetail: string;
  storeName: string;
  searchUrl: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface FashionAnalysisResult {
  id: string;
  createdAt: string;
  fullImageUrl: string;
  croppedImageUrl: string;
  selectedBox: Box2D;
  matchStatus: 'exact' | 'partial' | 'not_found';
  matchSummary: string;
  dataLimitations: string;
  product: ProductInfo;
  offers: StoreOffer[];
  similarStyles: SimilarStyleItem[];
  groundingSources: GroundingSource[];
  searchMode?: 'google_search' | 'ai_analysis';
  elapsedMs: number;
}

export interface OfflineStore {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distanceKm: number;
  rating?: number;
  userRatingCount?: number;
  phone?: string;
  weekdayDescriptions?: string[];
  isOpenNow?: boolean;
  googleMapsUri: string;
}

export interface FashionSearchBriefing {
  query: string;
  headline: string;
  summary: string;
  marketInsights: string[];
  highlightedItems: Array<{
    id: string;
    brand: string;
    name: string;
    priceRange: string;
    storeName: string;
    note: string;
    searchUrl: string;
  }>;
  groundingSources: GroundingSource[];
  searchMode?: 'google_search' | 'ai_analysis';
  elapsedMs: number;
}

export interface WardrobeFolder {
  id: string;
  name: string;
}

export interface SavedWardrobeItem {
  id: string;
  folderId: string;
  savedAt: string;
  type: 'scanned' | 'similar';
  brand: string;
  name: string;
  category: string;
  styleCode?: string;
  lowestPrice: number;
  imageUrl?: string;
  purchaseUrl: string;
  storeName: string;
  analysisSnapshot?: FashionAnalysisResult;
}

export interface UserPreferences {
  persona: UserPersona;
  defaultDistrictId: string;
  preferredSize: string;
  notifications: {
    priceDrop: boolean;
    restock: boolean;
    nearbyPopup: boolean;
  };
}

export interface FashionDistrict {
  id: string;
  name: string;
  label: string;
  lat: number;
  lng: number;
}

export interface TrendLook {
  id: string;
  title: string;
  district: string;
  styleCategory: string;
  season: string;
  imageUrl: string;
  featuredItems: string[];
  keywords: string[];
  scanCountText: string;
}
