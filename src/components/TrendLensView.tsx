import { useMemo, useState } from 'react';
import { ExternalLink, Globe, Loader2, ScanLine, Search } from 'lucide-react';
import { CURATED_TREND_LOOKS, TREND_KEYWORDS } from '../data/catalog';
import type { FashionSearchBriefing, TrendLook } from '../types/fashion';
import { validateFashionSearchResponse } from '../utils/geminiResponseValidator';
import { OfflineStoreMap } from './OfflineStoreMap';

interface TrendLensViewProps {
  defaultDistrictId: string;
  onScanTrendLook: (look: TrendLook) => void;
}

const QUICK_SEARCH_PROMPTS = [
  '2026 성수동 인기 아우터 트렌드',
  '살로몬 XT-6 국내 시세',
  '르메르 크루아상백 가격 비교',
  '아크테릭스 베타 재킷 구매처',
];

export function TrendLensView({
  defaultDistrictId,
  onScanTrendLook,
}: TrendLensViewProps) {
  const [selectedKeyword, setSelectedKeyword] = useState<string>('전체');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Real-Time Google Search Grounded Fashion Briefing state
  const [searchInput, setSearchInput] = useState<string>('');
  const [briefing, setBriefing] = useState<FashionSearchBriefing | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const filteredLooks = useMemo(() => {
    if (selectedKeyword === '전체') return CURATED_TREND_LOOKS;
    return CURATED_TREND_LOOKS.filter((look) =>
      look.keywords.includes(selectedKeyword)
    );
  }, [selectedKeyword]);

  const runLiveFashionSearch = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setSearchInput(trimmed);
    setIsSearching(true);
    setSearchError(null);

    try {
      const res = await fetch('/api/search/fashion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });
      const rawData = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(rawData?.error || '실시간 패션 검색 중 오류가 발생했습니다.');
      }
      const validatedBriefing = validateFashionSearchResponse(
        rawData,
        trimmed,
        'client:search/fashion'
      );
      setBriefing(validatedBriefing);
    } catch (err) {
      setSearchError(
        err instanceof Error
          ? err.message
          : 'Google 검색 기반 트렌드 정보를 불러오지 못했습니다.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14 space-y-14">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-zinc-500">
          트렌드 렌즈 · AI 패션 시세 브리핑 및 인기 착장 큐레이션
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111113] mt-2 text-balance">
          지금 가장 많이 스캔되는 인기 착장과 실시간 시세
        </h1>
        <p className="mt-3 text-sm sm:text-base text-zinc-600 leading-relaxed">
          브랜드 시세와 최신 스타일 트렌드를 바로 확인하거나, 마음에 드는 착장을 선택해 AI 렌즈로 개별 의류를 스캔하세요.
        </p>
      </div>

      {/* Fashion Trend & Price Search Module */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#1D4ED8] inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>AI 패션 트렌드 · 시세 검색</span>
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#111113] mt-0.5">
              브랜드 · 아이템 최신 시세 및 트렌드 검색
            </h2>
          </div>
          <span className="text-xs text-zinc-500">
            브랜드·주요 편집샵 기준 요약 제공
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLiveFashionSearch(searchInput);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="예: 2026 성수동 인기 아우터, 살로몬 XT-6 최저가, 아미 가디건 시세"
            aria-label="실시간 패션 검색어 입력"
            className="flex-1 px-4 py-3 min-h-[46px] text-sm bg-zinc-50 border border-zinc-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#1D4ED8]"
          />
          <button
            type="submit"
            disabled={isSearching || !searchInput.trim()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[#111113] hover:bg-zinc-800 disabled:opacity-40 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSearching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>검색 중...</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                <span>실시간 검색</span>
              </>
            )}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-zinc-500 mr-1">추천 검색:</span>
          {QUICK_SEARCH_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => runLiveFashionSearch(prompt)}
              className="px-3 py-1.5 min-h-[34px] text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {searchError && (
          <p className="text-xs font-medium text-rose-700">{searchError}</p>
        )}

        {briefing && (
          <div className="pt-6 border-t border-zinc-200 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <span className="font-semibold text-[#111113]">
                  "{briefing.query}" 검색 브리핑
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {(briefing.elapsedMs / 1000).toFixed(1)}초
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {briefing.searchMode === 'google_search' && briefing.groundingSources.length > 0
                    ? `Google 검색 출처 ${briefing.groundingSources.length}건 연동`
                    : 'AI 패션 분석 참고 시세'}
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-[#111113]">
                {briefing.headline}
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                {briefing.summary}
              </p>
            </div>

            {briefing.marketInsights.length > 0 && (
              <ul className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-zinc-700">
                {briefing.marketInsights.map((insight, i) => (
                  <li
                    key={i}
                    className="p-3.5 bg-zinc-50 border border-zinc-200/80 rounded-lg leading-relaxed"
                  >
                    <span className="font-mono-num font-semibold text-[#1D4ED8] mr-1.5">
                      0{i + 1}.
                    </span>
                    {insight}
                  </li>
                ))}
              </ul>
            )}

            {briefing.highlightedItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {briefing.highlightedItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 border border-zinc-200 rounded-xl flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#1D4ED8]">
                        {item.brand}
                      </p>
                      <p className="text-sm font-bold text-[#111113] leading-snug">
                        {item.name}
                      </p>
                      <p className="text-xs text-zinc-500 leading-relaxed">
                        {item.note}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-zinc-100 space-y-2">
                      <p className="text-xs font-mono-num font-semibold text-[#111113]">
                        {item.priceRange}
                      </p>
                      <a
                        href={item.searchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 hover:text-[#1D4ED8]"
                      >
                        <span>{item.storeName} 확인</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {briefing.groundingSources.length > 0 && (
              <div className="pt-3 border-t border-zinc-100">
                <p className="text-xs font-semibold text-zinc-700">
                  Google 검색 출처 ({briefing.groundingSources.length})
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-500">
                  {briefing.groundingSources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[#111113] underline underline-offset-4"
                    >
                      <span className="truncate max-w-[220px]">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Popular Trend Keywords & Curated Lookbook Gallery */}
      <div>
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {TREND_KEYWORDS.map((keyword) => {
            const isActive = selectedKeyword === keyword;
            return (
              <button
                key={keyword}
                type="button"
                onClick={() => setSelectedKeyword(keyword)}
                className={`px-4 py-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#111113] text-white border-[#111113]'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400 hover:text-[#111113]'
                }`}
              >
                {keyword}
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {filteredLooks.map((look) => {
            const hasImgError = failedImages[look.id];
            return (
              <article
                key={look.id}
                className="group bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 hover:border-zinc-400"
              >
                <div>
                  <div className="relative aspect-[3/4] bg-zinc-100 overflow-hidden">
                    {hasImgError ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-100 text-zinc-500">
                        <ScanLine className="w-8 h-8 mb-2 text-zinc-400" />
                        <p className="text-sm font-semibold text-zinc-700">
                          {look.title}
                        </p>
                      </div>
                    ) : (
                      <img
                        src={look.imageUrl}
                        alt={look.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [look.id]: true,
                          }))
                        }
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    )}
                  </div>

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-zinc-500">
                      <span>{look.district}</span>
                      <span aria-hidden="true">·</span>
                      <span>{look.styleCategory}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{look.scanCountText}</span>
                    </div>

                    <h2 className="font-display text-lg font-bold text-[#111113] leading-snug">
                      {look.title}
                    </h2>

                    <p className="text-xs text-zinc-500 leading-relaxed">
                      인식 가능 아이템: {look.featuredItems.join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2">
                  <button
                    type="button"
                    onClick={() => onScanTrendLook(look)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#111113] hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    <ScanLine className="w-4 h-4" />
                    <span>이 착장 AI 렌즈로 스캔</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Direct O2O Offline Store Explorer powered by Google Maps Platform */}
      <OfflineStoreMap
        brand={briefing?.highlightedItems[0]?.brand || '무신사 엠프티'}
        brandKo={briefing?.highlightedItems[0]?.brand || '패션 편집샵'}
        category="패션 매장"
        productName={briefing?.query || '인기 패션 브랜드'}
        defaultDistrictId={defaultDistrictId}
      />
    </section>
  );
}
