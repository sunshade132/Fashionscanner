import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Crop,
  ExternalLink,
  FolderPlus,
  ImagePlus,
  Info,
  MapPin,
  RefreshCw,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import type {
  FashionAnalysisResult,
  SavedWardrobeItem,
  SimilarStyleItem,
  StoreOffer,
  UserPersona,
  WardrobeFolder,
} from '../types/fashion';
import { formatKrw } from '../utils/imageUtils';
import { OfflineStoreMap } from './OfflineStoreMap';

interface AnalysisResultViewProps {
  result: FashionAnalysisResult;
  persona: UserPersona;
  defaultDistrictId: string;
  folders: WardrobeFolder[];
  savedItems: SavedWardrobeItem[];
  onSaveItem: (item: SavedWardrobeItem) => void;
  onRemoveItem: (id: string) => void;
  onCreateFolder: (name: string) => WardrobeFolder | null;
  onEditRegion: () => void;
  onNewImage: () => void;
  onRetrySimilarMode: () => void;
  isRetrying: boolean;
}

const STOCK_DISPLAY: Record<
  StoreOffer['stockStatus'],
  { label: string; textClass: string; Icon: typeof CheckCircle2 }
> = {
  in_stock: { label: '재고 있음', textClass: 'text-emerald-700', Icon: CheckCircle2 },
  low_stock: { label: '품절 임박', textClass: 'text-amber-700', Icon: Clock },
  sold_out: { label: '품절', textClass: 'text-rose-700', Icon: XCircle },
  check_required: { label: '판매처 확인 필요', textClass: 'text-zinc-600', Icon: Info },
};

export function AnalysisResultView({
  result,
  persona,
  defaultDistrictId,
  folders,
  savedItems,
  onSaveItem,
  onRemoveItem,
  onCreateFolder,
  onEditRegion,
  onNewImage,
  onRetrySimilarMode,
  isRetrying,
}: AnalysisResultViewProps) {
  const [showFullOutfit, setShowFullOutfit] = useState(false);
  const [sortBy, setSortBy] = useState<'lowest' | 'discount'>('lowest');
  const [onlyFreeShipping, setOnlyFreeShipping] = useState(false);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [similarFilter, setSimilarFilter] = useState<'all' | 'similar' | 'budget_pick'>(
    persona === 'smart_value' ? 'budget_pick' : 'all'
  );
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const primaryItemId = `scan-${result.id}`;
  const isPrimarySaved = savedItems.some((item) => item.id === primaryItemId);

  const sortedOffers = useMemo(() => {
    let list = [...result.offers];
    if (onlyFreeShipping) {
      list = list.filter((o) => o.shippingFee === 0);
    }
    if (onlyInStock) {
      list = list.filter((o) => o.stockStatus === 'in_stock' || o.stockStatus === 'low_stock');
    }
    if (sortBy === 'lowest') {
      list.sort((a, b) => a.salePrice + a.shippingFee - (b.salePrice + b.shippingFee));
    } else {
      list.sort((a, b) => b.discountRate - a.discountRate);
    }
    return list;
  }, [result.offers, onlyFreeShipping, onlyInStock, sortBy]);

  const lowestOffer = useMemo(() => {
    const valid = result.offers.filter((o) => o.salePrice > 0);
    if (valid.length === 0) return result.offers[0] ?? null;
    return [...valid].sort(
      (a, b) => a.salePrice + a.shippingFee - (b.salePrice + b.shippingFee)
    )[0];
  }, [result.offers]);

  const allOffersSoldOut =
    result.offers.length > 0 && result.offers.every((o) => o.stockStatus === 'sold_out');
  const isHighPrice =
    (lowestOffer?.salePrice || result.product.estimatedRetailPrice || 0) >= 250000;

  const filteredSimilar = useMemo(() => {
    if (similarFilter === 'all') return result.similarStyles;
    return result.similarStyles.filter((item) => item.tier === similarFilter);
  }, [result.similarStyles, similarFilter]);

  const handleSavePrimaryToFolder = (folderId: string) => {
    const folder = folders.find((f) => f.id === folderId);
    onSaveItem({
      id: primaryItemId,
      folderId,
      savedAt: new Date().toISOString(),
      type: 'scanned',
      brand: result.product.brand,
      name: result.product.name,
      category: result.product.category,
      styleCode: result.product.styleCode,
      lowestPrice: lowestOffer?.salePrice || result.product.estimatedRetailPrice || 0,
      imageUrl: result.croppedImageUrl,
      purchaseUrl: lowestOffer?.url || `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(`${result.product.brand} ${result.product.name}`)}`,
      storeName: lowestOffer?.storeName || '네이버 쇼핑',
      analysisSnapshot: result,
    });
    setShowFolderPicker(false);
    setSaveNotice(`"${folder?.name || '위시리스트'}" 폴더에 저장했습니다.`);
    setTimeout(() => setSaveNotice(null), 3000);
  };

  const handleCreateAndSave = () => {
    const created = onCreateFolder(newFolderName);
    if (created) {
      setNewFolderName('');
      handleSavePrimaryToFolder(created.id);
    }
  };

  const handleToggleSimilarSave = (sim: SimilarStyleItem) => {
    const simId = `similar-${result.id}-${sim.id}`;
    const alreadySaved = savedItems.some((item) => item.id === simId);
    if (alreadySaved) {
      onRemoveItem(simId);
      return;
    }
    const targetFolder = sim.tier === 'budget_pick' && folders.some((f) => f.id === 'budget')
      ? 'budget'
      : folders[0]?.id || 'wishlist';
    onSaveItem({
      id: simId,
      folderId: targetFolder,
      savedAt: new Date().toISOString(),
      type: 'similar',
      brand: sim.brand,
      name: sim.name,
      category: sim.category,
      lowestPrice: sim.estimatedPrice,
      purchaseUrl: sim.searchUrl,
      storeName: sim.storeName,
    });
  };

  // PRD §4.2 & §4.5 Branch: Search Failed / Not Found (Never a dead-end screen)
  if (result.matchStatus === 'not_found') {
    return (
      <section className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-5">
              <div className="aspect-[3/4] rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200">
                <img
                  src={result.croppedImageUrl}
                  alt="인식 실패한 선택 영역"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="md:col-span-7 space-y-5">
              <div>
                <p className="text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" />
                  <span>정확한 일치 상품을 찾지 못했습니다</span>
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111113] mt-2 text-balance">
                  선택한 영역을 조정하거나 유사 스타일로 재검색해 보세요
                </h1>
                <p className="text-sm text-zinc-600 mt-3 leading-relaxed">
                  {result.matchSummary ||
                    '의류가 가려져 있거나 해상도가 낮아 정확한 브랜드 및 품번을 확인하기 어렵습니다. 영역을 다시 지정하거나 다른 사진으로 시도해 보세요.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={onEditRegion}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[#111113] text-white text-sm font-semibold rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Crop className="w-4 h-4" />
                  <span>의류 영역 다시 선택</span>
                </button>
                <button
                  type="button"
                  onClick={onRetrySimilarMode}
                  disabled={isRetrying}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
                  <span>{isRetrying ? '유사 스타일 탐색 중...' : '유사 스타일로 재검색'}</span>
                </button>
                <button
                  type="button"
                  onClick={onNewImage}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-white text-zinc-700 border border-zinc-200 hover:border-zinc-400 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>다른 이미지로 변경</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <article className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12 space-y-12">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-zinc-200">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <span className="font-semibold text-[#111113]">
            {result.matchStatus === 'exact' ? '일치 상품 분석 완료' : '유력 상품 및 스타일 분석 완료'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{result.product.category}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">
            분석 소요 {(result.elapsedMs / 1000).toFixed(1)}초
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEditRegion}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crop className="w-3.5 h-3.5" />
            <span>영역 수정</span>
          </button>
          <button
            type="button"
            onClick={onNewImage}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>새 사진 스캔</span>
          </button>
        </div>
      </div>

      {/* Contiguous Purchase & Product Identification Module */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Garment Visual Preview */}
        <div className="lg:col-span-5 space-y-3">
          <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200">
            <img
              src={showFullOutfit ? result.fullImageUrl : result.croppedImageUrl}
              alt={`${result.product.brand} ${result.product.name}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain bg-zinc-100"
            />
          </div>
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>{showFullOutfit ? '전체 착장 원본 이미지' : '스캔된 의류 선택 영역'}</span>
            <button
              type="button"
              onClick={() => setShowFullOutfit((prev) => !prev)}
              className="font-semibold text-[#111113] hover:text-[#1D4ED8] underline underline-offset-4 cursor-pointer"
            >
              {showFullOutfit ? '선택 영역만 보기' : '전체 착장 보기'}
            </button>
          </div>
        </div>

        {/* Right: Identified Brand, Model, Style Code, Lowest Price, Primary & Optional Save CTAs */}
        <div className="lg:col-span-7 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-500">
              <span className="text-[#1D4ED8]">{result.product.brand}</span>
              {result.product.brandKo && result.product.brandKo !== result.product.brand && (
                <>
                  <span aria-hidden="true">/</span>
                  <span>{result.product.brandKo}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{result.product.season}</span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111113] mt-2 text-balance">
              {result.product.name}
            </h1>

            <p className="mt-3 text-sm text-zinc-600 leading-relaxed">
              {result.product.description}
            </p>
          </div>

          {/* Structured Key Attributes — Clean hairline specification list */}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-zinc-200 text-xs">
            <div>
              <dt className="text-zinc-500">품번 (Style Code)</dt>
              <dd className="font-mono-num font-semibold text-[#111113] mt-1 break-all">
                {result.product.styleCode}
              </dd>
              {!result.product.styleCodeVerified && (
                <span className="text-[11px] text-zinc-400">확인 제한적</span>
              )}
            </div>
            <div>
              <dt className="text-zinc-500">색상</dt>
              <dd className="font-semibold text-[#111113] mt-1">{result.product.color}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">소재</dt>
              <dd className="font-semibold text-[#111113] mt-1">{result.product.material}</dd>
            </div>
            <div>
              <dt className="text-zinc-500">실루엣 · 핏</dt>
              <dd className="font-semibold text-[#111113] mt-1">{result.product.fit}</dd>
            </div>
          </dl>

          {/* Honest Data Limitation Disclosure (PRD §4.5) */}
          {result.dataLimitations && (
            <div className="p-4 bg-zinc-100/80 border border-zinc-200 rounded-xl flex items-start gap-2.5 text-xs text-zinc-700 leading-relaxed">
              <Info className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-[#111113]">정보 확인 안내: </span>
                {result.dataLimitations}
              </div>
            </div>
          )}

          {/* Price Summary & Contiguous Primary CTAs */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-500">
                  {lowestOffer
                    ? `온라인 최저가 기준 (${lowestOffer.storeName})`
                    : '예상 리테일 가격대'}
                </p>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className="font-display font-mono-num text-3xl font-bold text-[#111113]">
                    {formatKrw(lowestOffer?.salePrice || result.product.estimatedRetailPrice)}
                  </span>
                  {lowestOffer && lowestOffer.discountRate > 0 && (
                    <span className="font-mono-num text-base font-bold text-[#1D4ED8]">
                      {lowestOffer.discountRate}% 할인
                    </span>
                  )}
                  {lowestOffer && lowestOffer.originalPrice > lowestOffer.salePrice && (
                    <span className="font-mono-num text-sm text-zinc-400 line-through">
                      {formatKrw(lowestOffer.originalPrice)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs text-zinc-500">
                <a
                  href="#price-compare"
                  className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-[#111113] underline underline-offset-4"
                >
                  <span>판매처 {result.offers.length}곳 비교</span>
                  <ArrowDown className="w-3 h-3" />
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="#offline-stores"
                  className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-[#111113] underline underline-offset-4"
                >
                  <MapPin className="w-3 h-3" />
                  <span>주변 오프라인 매장</span>
                </a>
              </div>
            </div>

            {/* Action Buttons: External Purchase Link + Optional Save to Wardrobe */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {lowestOffer && (
                <a
                  href={lowestOffer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[48px] bg-[#111113] hover:bg-zinc-800 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>{lowestOffer.storeName} 구매처 이동</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (isPrimarySaved) {
                      onRemoveItem(primaryItemId);
                    } else {
                      setShowFolderPicker((prev) => !prev);
                    }
                  }}
                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[48px] text-sm font-semibold rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                    isPrimarySaved
                      ? 'bg-[#1D4ED8]/8 text-[#1D4ED8] border-[#1D4ED8]/30 hover:bg-[#1D4ED8]/15'
                      : 'bg-white text-[#111113] border-zinc-300 hover:border-[#111113]'
                  }`}
                >
                  {isPrimarySaved ? (
                    <>
                      <BookmarkCheck className="w-4 h-4" />
                      <span>마이 옷장 저장됨</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4" />
                      <span>마이 옷장에 저장</span>
                    </>
                  )}
                </button>

                {showFolderPicker && !isPrimarySaved && (
                  <div className="absolute right-0 mt-2 w-64 bg-white border border-zinc-200 rounded-xl shadow-lg p-3 z-20 space-y-2">
                    <p className="text-xs font-semibold text-zinc-700 px-1">저장할 스크랩 폴더 선택</p>
                    <div className="space-y-1">
                      {folders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => handleSavePrimaryToFolder(folder.id)}
                          className="w-full text-left px-2.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                        >
                          {folder.name}
                        </button>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-zinc-100 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCreateAndSave();
                        }}
                        placeholder="새 폴더 이름"
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <button
                        type="button"
                        onClick={handleCreateAndSave}
                        disabled={!newFolderName.trim()}
                        aria-label="새 폴더 만들고 저장"
                        className="p-1.5 bg-[#111113] text-white rounded-lg disabled:opacity-40 cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {saveNotice && (
              <p className="text-xs font-medium text-[#1D4ED8]">{saveNotice}</p>
            )}

            {/* Persona 2 / High-Price / Sold-Out Branch Callout (PRD §4.2 & §4.4) */}
            {(allOffersSoldOut || isHighPrice || persona === 'smart_value') && (
              <div className="p-4 bg-white border border-zinc-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-zinc-600 leading-relaxed">
                  <span className="font-semibold text-[#111113]">
                    {allOffersSoldOut
                      ? '현재 주요 판매처 품절 상태입니다.'
                      : isHighPrice
                        ? '원본 상품이 고가대에 속합니다.'
                        : '스마트 가성비 탐색 모드 활성화'}
                  </span>{' '}
                  동일한 실루엣과 무드를 유지하면서 가격 부담을 낮춘 대안 아이템을 비교해 보세요.
                </div>
                <a
                  href="#similar-styles"
                  onClick={() => setSimilarFilter('budget_pick')}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                >
                  가성비 대안 바로 보기 →
                </a>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* REQ-02: Online Price Comparison Table */}
      <section id="price-compare" className="pt-12 border-t border-zinc-200">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-zinc-500">
              온라인 판매처별 가격 · 할인 · 배송비 · 재고 상태 비교
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111113] mt-1">
              온라인 가격 비교
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-zinc-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSortBy('lowest')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sortBy === 'lowest'
                    ? 'bg-white text-[#111113] shadow-xs'
                    : 'text-zinc-600 hover:text-[#111113]'
                }`}
              >
                최저가순
              </button>
              <button
                type="button"
                onClick={() => setSortBy('discount')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sortBy === 'discount'
                    ? 'bg-white text-[#111113] shadow-xs'
                    : 'text-zinc-600 hover:text-[#111113]'
                }`}
              >
                할인율순
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOnlyFreeShipping((prev) => !prev)}
              className={`px-3 py-2 min-h-[36px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                onlyFreeShipping
                  ? 'bg-[#111113] text-white border-[#111113]'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
              }`}
            >
              무료배송만
            </button>

            <button
              type="button"
              onClick={() => setOnlyInStock((prev) => !prev)}
              className={`px-3 py-2 min-h-[36px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                onlyInStock
                  ? 'bg-[#111113] text-white border-[#111113]'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
              }`}
            >
              구매 가능만
            </button>
          </div>
        </div>

        <div className="mt-6 bg-white border border-zinc-200 rounded-xl overflow-hidden">
          {sortedOffers.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-700">
                선택한 필터 조건에 맞는 판매처가 없습니다.
              </p>
              <button
                type="button"
                onClick={() => {
                  setOnlyFreeShipping(false);
                  setOnlyInStock(false);
                }}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
              >
                필터 초기화
              </button>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {sortedOffers.map((offer, index) => {
                const stock = STOCK_DISPLAY[offer.stockStatus];
                const StockIcon = stock.Icon;
                const isBest = index === 0 && sortBy === 'lowest';
                const totalPrice = offer.salePrice + offer.shippingFee;

                return (
                  <div
                    key={offer.id}
                    className={`p-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                      isBest ? 'bg-[#1D4ED8]/[0.03]' : 'hover:bg-zinc-50/70'
                    }`}
                  >
                    {/* Store Info */}
                    <div className="min-w-0 md:w-[28%]">
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <span>{offer.storeType}</span>
                        {isBest && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#1D4ED8]">최저가</span>
                          </>
                        )}
                      </div>
                      <p className="text-base font-bold text-[#111113] mt-0.5 truncate">
                        {offer.storeName}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1 line-clamp-1">{offer.priceNote}</p>
                    </div>

                    {/* Price & Discount */}
                    <div className="md:w-[26%]">
                      <div className="flex items-baseline gap-2">
                        {offer.discountRate > 0 && (
                          <span className="font-mono-num text-sm font-bold text-[#1D4ED8]">
                            {offer.discountRate}%
                          </span>
                        )}
                        <span className="font-mono-num text-lg font-bold text-[#111113]">
                          {formatKrw(offer.salePrice)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-zinc-500 mt-0.5 font-mono-num">
                        {offer.originalPrice > offer.salePrice && (
                          <span className="line-through text-zinc-400">
                            {formatKrw(offer.originalPrice)}
                          </span>
                        )}
                        <span>{offer.shippingText}</span>
                        {offer.shippingFee > 0 && (
                          <span className="text-zinc-400">
                            (합계 {formatKrw(totalPrice)})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Stock Status (Icon + Text, never hue-only) */}
                    <div className="md:w-[22%]">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${stock.textClass}`}
                      >
                        <StockIcon className="w-4 h-4 shrink-0" />
                        <span>{stock.label}</span>
                      </span>
                    </div>

                    {/* External Purchase Link */}
                    <div className="md:w-auto flex justify-end">
                      <a
                        href={offer.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[40px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          offer.stockStatus === 'sold_out'
                            ? 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                            : isBest
                              ? 'bg-[#111113] text-white hover:bg-zinc-800'
                              : 'bg-white text-[#111113] border border-zinc-300 hover:border-[#111113]'
                        }`}
                      >
                        <span>{offer.stockStatus === 'sold_out' ? '재입고 확인' : '구매처 이동'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* REQ-03: Similar Styles & Budget Alternatives */}
      <section id="similar-styles" className="pt-12 border-t border-zinc-200">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-zinc-500">
              동일 무드 대체 아이템 · 가격 부담을 낮춘 합리적 대안 비교
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111113] mt-1">
              유사 스타일 &amp; 가성비 대안
            </h2>
          </div>

          <div className="inline-flex items-center p-1 bg-zinc-100 rounded-lg self-start md:self-auto">
            {[
              { id: 'all' as const, label: `전체 (${result.similarStyles.length})` },
              {
                id: 'similar' as const,
                label: `유사 디자인 (${result.similarStyles.filter((s) => s.tier === 'similar').length})`,
              },
              {
                id: 'budget_pick' as const,
                label: `가성비 대안 (${result.similarStyles.filter((s) => s.tier === 'budget_pick').length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSimilarFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  similarFilter === tab.id
                    ? 'bg-white text-[#111113] shadow-xs'
                    : 'text-zinc-600 hover:text-[#111113]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredSimilar.map((sim) => {
            const simId = `similar-${result.id}-${sim.id}`;
            const isSaved = savedItems.some((item) => item.id === simId);
            return (
              <div
                key={sim.id}
                className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-5 hover:border-zinc-400 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                    <span className="font-semibold text-[#111113] truncate">{sim.brand}</span>
                    <span
                      className={`whitespace-nowrap shrink-0 font-medium ${
                        sim.tier === 'budget_pick' ? 'text-[#1D4ED8]' : 'text-zinc-500'
                      }`}
                    >
                      {sim.tier === 'budget_pick' ? '가성비 대안' : '유사 디자인'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-[#111113] leading-snug">{sim.name}</h3>
                    <p className="text-xs text-zinc-500 mt-1">{sim.keyDetail}</p>
                  </div>

                  <p className="text-xs text-zinc-600 leading-relaxed pt-2 border-t border-zinc-100">
                    {sim.matchReason}
                  </p>
                </div>

                <div className="space-y-3 pt-2 border-t border-zinc-100">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono-num text-lg font-bold text-[#111113]">
                      {formatKrw(sim.estimatedPrice)}
                    </span>
                    <span className="text-xs font-medium text-[#1D4ED8] truncate">
                      {sim.priceComparisonText}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={sim.searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[#111113] hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>{sim.storeName} 검색</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleToggleSimilarSave(sim)}
                      aria-label={isSaved ? '옷장에서 제거' : '마이 옷장에 저장'}
                      className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                        isSaved
                          ? 'bg-[#1D4ED8]/10 text-[#1D4ED8] border-[#1D4ED8]/30'
                          : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="w-4 h-4" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* REQ-04: Nearby Offline Stores O2O Map */}
      <OfflineStoreMap
        brand={result.product.brand}
        brandKo={result.product.brandKo}
        category={result.product.category}
        productName={result.product.name}
        defaultDistrictId={defaultDistrictId}
      />

      {/* Transparent Google Search Grounding Sources Footer */}
      {result.groundingSources.length > 0 && (
        <section className="pt-8 border-t border-zinc-200">
          <h3 className="text-xs font-semibold text-zinc-700">
            Google 검색 기반 참고 출처 ({result.groundingSources.length})
          </h3>
          <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-500">
            {result.groundingSources.map((source) => (
              <li key={source.uri}>
                <a
                  href={source.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[#111113] underline underline-offset-4"
                >
                  <span className="truncate max-w-[260px]">{source.title}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
