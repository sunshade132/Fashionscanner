import { useCallback, useEffect, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Clock,
  ExternalLink,
  LocateFixed,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { FASHION_DISTRICTS } from '../data/catalog';
import type { FashionDistrict, OfflineStore } from '../types/fashion';

interface OfflineStoreMapProps {
  brand: string;
  brandKo: string;
  category: string;
  productName: string;
  defaultDistrictId: string;
}

const RAW_MAPS_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined
)?.trim();

const GOOGLE_MAPS_API_KEY =
  RAW_MAPS_API_KEY && RAW_MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY'
    ? RAW_MAPS_API_KEY
    : '';

function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

interface StoreMarkerProps {
  store: OfflineStore;
  index: number;
  isSelected: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
}

function StoreAdvancedMarker({
  store,
  index,
  isSelected,
  onSelect,
  onCloseInfo,
}: StoreMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: store.lat, lng: store.lng }}
        zIndex={isSelected ? 500 : 100 + index}
        title={store.name}
        onClick={onSelect}
      >
        <div
          className={`flex items-center justify-center rounded-lg font-mono-num text-xs font-bold text-white border-2 border-white shadow-md transition-transform duration-150 ${
            isSelected
              ? 'w-9 h-9 bg-[#1D4ED8] scale-110'
              : 'w-7 h-7 bg-[#111113] hover:scale-105'
          }`}
        >
          {index + 1}
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onCloseInfo}>
          <div className="p-1 space-y-1.5 text-[#111113]">
            <p className="text-sm font-bold leading-snug">{store.name}</p>
            <p className="text-xs text-zinc-600 leading-relaxed">{store.address}</p>
            <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono-num">
              <span className="text-[#1D4ED8] font-semibold">{store.distanceKm}km</span>
              {typeof store.rating === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    ★ {store.rating.toFixed(1)}
                    {store.userRatingCount ? ` (${store.userRatingCount})` : ''}
                  </span>
                </>
              )}
            </div>
            <a
              href={store.googleMapsUri}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              <span>Google Maps에서 경로 보기</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface GoogleMapsStoreWorkspaceProps {
  searchQuery: string;
  userCoords: { lat: number; lng: number; label: string };
  stores: OfflineStore[];
  selectedStoreId: string | null;
  onStoresLoaded: (stores: OfflineStore[]) => void;
  onSelectStore: (storeId: string | null) => void;
  onLoadingChange: (loading: boolean) => void;
  onErrorChange: (error: string | null) => void;
  retryCounter: number;
}

function GoogleMapsStoreWorkspace({
  searchQuery,
  userCoords,
  stores,
  selectedStoreId,
  onStoresLoaded,
  onSelectStore,
  onLoadingChange,
  onErrorChange,
  retryCounter,
}: GoogleMapsStoreWorkspaceProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const apiStatus = useApiLoadingStatus();

  const runPlacesSearch = useCallback(async () => {
    if (!placesLib) return;
    onLoadingChange(true);
    onErrorChange(null);

    try {
      const request: google.maps.places.SearchByTextRequest = {
        textQuery: searchQuery,
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'rating',
          'userRatingCount',
          'regularOpeningHours',
          'nationalPhoneNumber',
          'googleMapsURI',
        ],
        locationBias: {
          center: { lat: userCoords.lat, lng: userCoords.lng },
          radius: 6000,
        },
        maxResultCount: 8,
        language: 'ko',
        region: 'KR',
      };

      const { places } = await placesLib.Place.searchByText(request);
      const mapped: OfflineStore[] = (places ?? [])
        .filter((place) => Boolean(place.location))
        .map((place, idx) => {
          const loc = place.location!;
          const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
          const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
          const name = place.displayName || '오프라인 패션 매장';
          return {
            id: place.id || `place-${idx + 1}`,
            name,
            address: place.formattedAddress || '주소 정보 확인 필요',
            lat,
            lng,
            distanceKm: calculateDistanceKm(userCoords.lat, userCoords.lng, lat, lng),
            rating: typeof place.rating === 'number' ? place.rating : undefined,
            userRatingCount:
              typeof place.userRatingCount === 'number'
                ? place.userRatingCount
                : undefined,
            phone: place.nationalPhoneNumber || undefined,
            weekdayDescriptions:
              place.regularOpeningHours?.weekdayDescriptions || undefined,
            googleMapsUri:
              place.googleMapsURI ||
              `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`,
          };
        })
        .sort((a, b) => a.distanceKm - b.distanceKm);

      onStoresLoaded(mapped);
      onSelectStore(mapped[0]?.id ?? null);
    } catch {
      onStoresLoaded([]);
      onErrorChange(
        '주변 매장 정보를 불러오지 못했습니다. 네트워크 상태나 Google Maps Platform Places API 설정을 확인해 주세요.'
      );
    } finally {
      onLoadingChange(false);
    }
  }, [
    placesLib,
    searchQuery,
    userCoords.lat,
    userCoords.lng,
    onLoadingChange,
    onErrorChange,
    onStoresLoaded,
    onSelectStore,
  ]);

  useEffect(() => {
    if (placesLib) {
      runPlacesSearch();
    }
  }, [placesLib, runPlacesSearch, retryCounter]);

  useEffect(() => {
    if (!map) return;
    if (selectedStoreId) {
      const selected = stores.find((s) => s.id === selectedStoreId);
      if (selected) {
        map.panTo({ lat: selected.lat, lng: selected.lng });
        const currentZoom = map.getZoom() ?? 13;
        if (currentZoom < 14) {
          map.setZoom(14);
        }
        return;
      }
    }
    map.panTo({ lat: userCoords.lat, lng: userCoords.lng });
    map.setZoom(13);
  }, [map, selectedStoreId, stores, userCoords.lat, userCoords.lng]);

  if (
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="h-full min-h-[360px] flex flex-col items-center justify-center p-6 text-center bg-zinc-50 space-y-3">
        <MapPin className="w-7 h-7 text-zinc-400" />
        <p className="text-sm font-semibold text-[#111113]">
          Google Maps 지도를 초기화하지 못했습니다
        </p>
        <p className="text-xs text-zinc-600 max-w-sm leading-relaxed">
          Maps JavaScript API 및 Places API(New)가 활성화되어 있는지 확인해 주세요. 아래 링크에서 Google Maps로 바로 검색할 수 있습니다.
        </p>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchQuery)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#111113] text-white text-xs font-semibold rounded-lg hover:bg-zinc-800 transition-colors"
        >
          <span>Google Maps에서 매장 검색</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  return (
    <GoogleMap
      defaultCenter={{ lat: userCoords.lat, lng: userCoords.lng }}
      defaultZoom={13}
      mapId="DEMO_MAP_ID"
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      className="w-full h-full"
      onClick={() => onSelectStore(null)}
    >
      {/* Current Reference Location Marker */}
      <AdvancedMarker
        position={{ lat: userCoords.lat, lng: userCoords.lng }}
        title={`기준 위치: ${userCoords.label}`}
        zIndex={50}
      >
        <div className="w-4 h-4 rounded-full bg-[#1D4ED8] border-[3px] border-white shadow-md" />
      </AdvancedMarker>

      {/* Places API (New) Store Markers */}
      {stores.map((store, index) => (
        <StoreAdvancedMarker
          key={store.id}
          store={store}
          index={index}
          isSelected={store.id === selectedStoreId}
          onSelect={() => onSelectStore(store.id)}
          onCloseInfo={() => onSelectStore(null)}
        />
      ))}
    </GoogleMap>
  );
}

export function OfflineStoreMap({
  brand,
  brandKo,
  category,
  productName,
  defaultDistrictId,
}: OfflineStoreMapProps) {
  const initialDistrict =
    FASHION_DISTRICTS.find((d) => d.id === defaultDistrictId) || FASHION_DISTRICTS[0];

  const defaultBrandLabel =
    brandKo && brandKo !== '미확인 브랜드'
      ? brandKo
      : brand && brand !== '미확인 브랜드'
        ? brand
        : category || '패션 편집샵';

  const [selectedDistrict, setSelectedDistrict] =
    useState<FashionDistrict>(initialDistrict);
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
    label: string;
  }>({
    lat: initialDistrict.lat,
    lng: initialDistrict.lng,
    label: initialDistrict.name,
  });
  const [customKeyword, setCustomKeyword] = useState<string>(defaultBrandLabel);
  const [activeKeyword, setActiveKeyword] = useState<string>(defaultBrandLabel);
  const [stores, setStores] = useState<OfflineStore[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState<number>(0);

  useEffect(() => {
    setCustomKeyword(defaultBrandLabel);
    setActiveKeyword(defaultBrandLabel);
  }, [defaultBrandLabel, productName]);

  const searchQuery = `${activeKeyword} 매장 ${userCoords.label === '내 현재 위치' ? '' : userCoords.label}`.trim();

  const handleUseCurrentLocation = () => {
    setGeoMessage(null);
    if (!navigator.geolocation) {
      setGeoMessage(
        '현재 브라우저에서 위치 조회를 지원하지 않아 선택한 상권 기준으로 안내합니다.'
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: '내 현재 위치',
        });
        setGeoMessage('현재 위치 기준으로 가까운 취급 매장을 다시 검색합니다.');
      },
      () => {
        setGeoMessage(
          '위치 권한이 허용되지 않았습니다. 아래 주요 서울 패션 상권을 선택해 확인해 주세요.'
        );
      },
      { timeout: 6000 }
    );
  };

  const handleSelectDistrict = (district: FashionDistrict) => {
    setSelectedDistrict(district);
    setGeoMessage(null);
    setUserCoords({
      lat: district.lat,
      lng: district.lng,
      label: district.name,
    });
  };

  const handleSubmitKeyword = () => {
    const trimmed = customKeyword.trim();
    if (!trimmed) return;
    setActiveKeyword(trimmed);
  };

  const googleMapsFallbackSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    searchQuery
  )}`;

  return (
    <section id="offline-stores" className="pt-12 border-t border-zinc-200">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-zinc-500">
            Google Maps Platform · Places API 기반 인근 오프라인 매장 안내
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111113] mt-1">
            주변 오프라인 취급 매장
          </h2>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-[#111113] bg-white border border-zinc-200 hover:border-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
        >
          <LocateFixed className="w-4 h-4 text-[#1D4ED8]" />
          <span>내 현재 위치로 재검색</span>
        </button>
      </div>

      {/* Brand/Store Search Bar + District Switcher */}
      <div className="mt-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {FASHION_DISTRICTS.map((district) => {
            const isActive =
              userCoords.label === district.name ||
              (userCoords.label !== '내 현재 위치' &&
                selectedDistrict.id === district.id);
            return (
              <button
                key={district.id}
                type="button"
                onClick={() => handleSelectDistrict(district)}
                className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#111113] text-white border-[#111113]'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400 hover:text-[#111113]'
                }`}
              >
                {district.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={customKeyword}
            onChange={(e) => setCustomKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmitKeyword();
            }}
            placeholder="브랜드 또는 편집샵 검색"
            aria-label="오프라인 매장 브랜드 검색"
            className="w-full sm:w-52 px-3 py-2 min-h-[38px] text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          />
          <button
            type="button"
            onClick={handleSubmitKeyword}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#111113] hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>매장 검색</span>
          </button>
        </div>
      </div>

      {geoMessage && <p className="mt-3 text-xs text-zinc-600">{geoMessage}</p>}

      {/* Map + Store List Split */}
      {!GOOGLE_MAPS_API_KEY ? (
        <div className="mt-6 bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8]">
              <MapPin className="w-4 h-4" />
              <span>Google Maps Platform 연동 준비 완료</span>
            </div>
            <h3 className="font-display text-lg font-bold text-[#111113]">
              Google Maps API 키를 활성화하면 실시간 인터랙티브 지도가 표시됩니다
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
              환경 설정에서 Google Maps Platform(<span className="font-mono-num">VITE_GOOGLE_MAPS_API_KEY</span>)을 활성화하면 이 영역에 Google Maps 지도와 Places API 기반 실제 주변 매장 핀·영업시간·평점이 실시간으로 연동됩니다.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            <a
              href={googleMapsFallbackSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[#111113] hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Google Maps에서 "{activeKeyword}" 매장 보기</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Interactive Google Map */}
          <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-zinc-200 h-[360px] lg:h-[480px] bg-zinc-100">
            <APIProvider
              apiKey={GOOGLE_MAPS_API_KEY}
              libraries={['places', 'marker', 'geometry']}
              language="ko"
              region="KR"
            >
              <GoogleMapsStoreWorkspace
                searchQuery={searchQuery}
                userCoords={userCoords}
                stores={stores}
                selectedStoreId={selectedStoreId}
                onStoresLoaded={setStores}
                onSelectStore={setSelectedStoreId}
                onLoadingChange={setLoading}
                onErrorChange={setError}
                retryCounter={retryCounter}
              />
            </APIProvider>

            {loading && (
              <div className="absolute inset-0 z-10 bg-white/75 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
                <div className="px-4 py-2.5 bg-white border border-zinc-200 rounded-lg shadow-sm text-xs font-medium text-zinc-700">
                  {userCoords.label} 주변 "{activeKeyword}" 오프라인 매장을 검색 중입니다...
                </div>
              </div>
            )}
          </div>

          {/* Synchronized Places API (New) Store List */}
          <div className="lg:col-span-5 flex flex-col">
            {error ? (
              <div className="p-6 bg-white border border-zinc-200 rounded-xl space-y-3">
                <p className="text-sm font-semibold text-[#111113]">
                  매장 정보를 불러오지 못했습니다
                </p>
                <p className="text-xs text-zinc-600 leading-relaxed">{error}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRetryCounter((c) => c + 1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#111113] rounded-lg hover:bg-zinc-800 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>다시 시도</span>
                  </button>
                  <a
                    href={googleMapsFallbackSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[#111113] bg-white border border-zinc-300 rounded-lg hover:border-[#111113]"
                  >
                    <span>Google Maps 열기</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ) : loading && stores.length === 0 ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="p-4 bg-white border border-zinc-200 rounded-xl animate-pulse space-y-2.5"
                  >
                    <div className="h-3 w-24 bg-zinc-200 rounded" />
                    <div className="h-4 w-48 bg-zinc-200 rounded" />
                    <div className="h-3 w-full bg-zinc-100 rounded" />
                  </div>
                ))}
              </div>
            ) : stores.length === 0 ? (
              <div className="p-6 bg-white border border-zinc-200 rounded-xl space-y-3">
                <p className="text-sm font-semibold text-[#111113]">
                  선택한 지역에서 "{activeKeyword}" 매장을 찾지 못했습니다
                </p>
                <p className="text-xs text-zinc-600 leading-relaxed">
                  다른 상권(성수, 강남, 여의도 등)을 선택하거나 편집샵 이름(예: 무신사 엠프티, 29CM, 비이커)으로 검색해 보세요.
                </p>
                <div className="flex flex-wrap gap-2">
                  {['무신사 엠프티', '29CM 성수', '더현대 서울'].map((alt) => (
                    <button
                      key={alt}
                      type="button"
                      onClick={() => {
                        setCustomKeyword(alt);
                        setActiveKeyword(alt);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
                    >
                      {alt} 찾기
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl bg-white overflow-hidden max-h-[480px] overflow-y-auto">
                {stores.map((store, idx) => {
                  const isSelected = store.id === selectedStoreId;
                  const todayHours = store.weekdayDescriptions?.[0];

                  return (
                    <div
                      key={store.id}
                      onClick={() => setSelectedStoreId(store.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedStoreId(store.id);
                        }
                      }}
                      className={`p-4 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#1D4ED8]/5' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono-num">
                            <span className="font-semibold text-[#111113]">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#1D4ED8] font-semibold">
                              {store.distanceKm}km
                            </span>
                            {typeof store.rating === 'number' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 text-zinc-700">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                  {store.rating.toFixed(1)}
                                  {store.userRatingCount
                                    ? ` (${store.userRatingCount})`
                                    : ''}
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-[#111113] mt-1 truncate">
                            {store.name}
                          </h3>
                        </div>
                      </div>

                      <p className="mt-1.5 text-xs text-zinc-600 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                        <span>{store.address}</span>
                      </p>

                      {(todayHours || store.phone) && (
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                          {todayHours && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-zinc-400" />
                              <span className="truncate max-w-[220px]">{todayHours}</span>
                            </span>
                          )}
                          {store.phone && (
                            <span className="inline-flex items-center gap-1 font-mono-num">
                              <Phone className="w-3.5 h-3.5 text-zinc-400" />
                              <span>{store.phone}</span>
                            </span>
                          )}
                        </div>
                      )}

                      <p className="mt-2 text-xs text-zinc-500">
                        오프라인 개별 사이즈 재고는 방문 전 매장 유선 확인이 필요합니다.
                      </p>

                      <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center gap-3">
                        <a
                          href={store.googleMapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#111113] hover:text-[#1D4ED8] transition-colors"
                        >
                          <span>Google Maps 길찾기</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <p className="mt-3 text-[11px] text-zinc-500 leading-relaxed">
        오프라인 매장 위치 및 장소 정보는 Google Maps Platform을 통해 제공되며{' '}
        <a
          href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-zinc-800"
        >
          Google Maps 최종 사용자 약관
        </a>
        이 적용됩니다. 매장별 실시간 재고는 방문 전 확인을 권장합니다.
      </p>
    </section>
  );
}
