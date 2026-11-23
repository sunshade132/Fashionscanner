import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Clock, ExternalLink, LocateFixed, MapPin, Phone, RefreshCw } from 'lucide-react';
import { FASHION_DISTRICTS } from '../data/catalog';
import type { FashionDistrict, GroundingSource, OfflineStore } from '../types/fashion';

interface OfflineStoreMapProps {
  brand: string;
  brandKo: string;
  category: string;
  productName: string;
  defaultDistrictId: string;
}

const TRANSPARENT_TILE_FALLBACK =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const STORE_TYPE_LABEL: Record<OfflineStore['storeType'], string> = {
  flagship: '브랜드 플래그십',
  department: '백화점 입점',
  select_shop: '편집샵 취급',
};

const STOCK_GUIDANCE_LABEL: Record<OfflineStore['stockGuidance'], string> = {
  likely_available: '취급 유력 · 사이즈 확인 권장',
  visit_confirm: '방문 전 재고 확인 필요',
  call_required: '유선 문의 필수',
};

export function OfflineStoreMap({
  brand,
  brandKo,
  category,
  productName,
  defaultDistrictId,
}: OfflineStoreMapProps) {
  const initialDistrict =
    FASHION_DISTRICTS.find((d) => d.id === defaultDistrictId) || FASHION_DISTRICTS[0];

  const [selectedDistrict, setSelectedDistrict] = useState<FashionDistrict>(initialDistrict);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number; label: string }>({
    lat: initialDistrict.lat,
    lng: initialDistrict.lng,
    label: initialDistrict.name,
  });
  const [stores, setStores] = useState<OfflineStore[]>([]);
  const [sources, setSources] = useState<GroundingSource[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const fetchNearbyStores = async (lat: number, lng: number, districtLabel: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/stores/nearby', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand,
          brandKo,
          category,
          productName,
          district: districtLabel,
          lat,
          lng,
        }),
      });
      const data = (await res.json()) as {
        stores?: OfflineStore[];
        groundingSources?: GroundingSource[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || '주변 오프라인 매장 정보를 불러오지 못했습니다.');
      }
      const fetchedStores = data.stores ?? [];
      setStores(fetchedStores);
      setSources(data.groundingSources ?? []);
      setSelectedStoreId(fetchedStores[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '오프라인 매장 조회 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNearbyStores(userCoords.lat, userCoords.lng, userCoords.label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand, category, userCoords.lat, userCoords.lng]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [userCoords.lat, userCoords.lng],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
      errorTileUrl: TRANSPARENT_TILE_FALLBACK,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = layerGroup;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update map markers & viewport whenever stores or selection change
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    // User reference point marker
    const userIcon = L.divIcon({
      className: 'custom-user-pin',
      html: `<div style="width:16px;height:16px;border-radius:9999px;background:#1D4ED8;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(29,78,216,0.45);"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    L.marker([userCoords.lat, userCoords.lng], { icon: userIcon })
      .bindTooltip(`기준 위치: ${userCoords.label}`, { direction: 'top', offset: [0, -8] })
      .addTo(layer);

    const bounds: Array<[number, number]> = [[userCoords.lat, userCoords.lng]];

    stores.forEach((store, index) => {
      const isActive = store.id === selectedStoreId;
      bounds.push([store.lat, store.lng]);

      const storeIcon = L.divIcon({
        className: 'custom-store-pin',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:${isActive ? 34 : 28}px;height:${isActive ? 34 : 28}px;border-radius:8px;background:${isActive ? '#1D4ED8' : '#111113'};color:#FFFFFF;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;border:2px solid #FFFFFF;box-shadow:0 4px 12px rgba(17,17,19,0.22);transition:transform 150ms;">${index + 1}</div>`,
        iconSize: [isActive ? 34 : 28, isActive ? 34 : 28],
        iconAnchor: [isActive ? 17 : 14, isActive ? 17 : 14],
      });

      const marker = L.marker([store.lat, store.lng], {
        icon: storeIcon,
        zIndexOffset: isActive ? 500 : 100,
      });

      marker.on('click', () => {
        setSelectedStoreId(store.id);
      });
      marker.bindTooltip(`${index + 1}. ${store.name} (${store.distanceKm}km)`, {
        direction: 'top',
        offset: [0, -14],
      });
      marker.addTo(layer);
    });

    if (stores.length > 0 && selectedStoreId) {
      const activeStore = stores.find((s) => s.id === selectedStoreId);
      if (activeStore) {
        map.flyTo([activeStore.lat, activeStore.lng], 14, { duration: 0.45 });
      }
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    } else {
      map.setView([userCoords.lat, userCoords.lng], 13);
    }
  }, [stores, selectedStoreId, userCoords]);

  const handleUseCurrentLocation = () => {
    setGeoMessage(null);
    if (!navigator.geolocation) {
      setGeoMessage('이 브라우저에서는 위치 조회를 지원하지 않아 상권 선택 기준으로 안내합니다.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: '내 현재 위치',
        });
        setGeoMessage('현재 위치 기준으로 가까운 취급 매장을 다시 정렬했습니다.');
      },
      () => {
        setGeoMessage('위치 권한이 허용되지 않았습니다. 아래 주요 패션 상권을 선택해 매장을 확인해 주세요.');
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

  return (
    <section id="offline-stores" className="pt-12 border-t border-zinc-200">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-zinc-500">
            O2O 오프라인 매장 연동 · 직접 시착 가능한 인근 매장 안내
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

      {/* District Switcher Bar (Interactive Filter Control Buttons) */}
      <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1">
        {FASHION_DISTRICTS.map((district) => {
          const isActive =
            userCoords.label === district.name ||
            (userCoords.label !== '내 현재 위치' && selectedDistrict.id === district.id);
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

      {geoMessage && (
        <p className="mt-3 text-xs text-zinc-600">{geoMessage}</p>
      )}

      {/* Map + Store List Split */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Interactive Leaflet Map */}
        <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-zinc-200 min-h-[340px] lg:min-h-[460px] bg-zinc-100">
          <div ref={mapContainerRef} className="w-full h-[340px] lg:h-full min-h-[340px]" />
          {loading && (
            <div className="absolute inset-0 z-[400] bg-white/75 backdrop-blur-[2px] flex items-center justify-center">
              <div className="px-4 py-2.5 bg-white border border-zinc-200 rounded-lg shadow-sm text-xs font-medium text-zinc-700">
                {userCoords.label} 주변 {brandKo || brand} 취급 매장을 찾고 있습니다...
              </div>
            </div>
          )}
        </div>

        {/* Store List */}
        <div className="lg:col-span-5 flex flex-col">
          {error ? (
            <div className="p-6 bg-white border border-zinc-200 rounded-xl space-y-3">
              <p className="text-sm font-semibold text-[#111113]">매장 정보를 불러오지 못했습니다</p>
              <p className="text-xs text-zinc-600 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => fetchNearbyStores(userCoords.lat, userCoords.lng, userCoords.label)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-[#111113] rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>다시 시도</span>
              </button>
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
            <div className="p-6 bg-white border border-zinc-200 rounded-xl text-sm text-zinc-600">
              선택한 상권 주변에서 확인된 매장이 없습니다. 다른 상권(성수, 강남, 여의도 등)을 선택해 보세요.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl bg-white overflow-hidden max-h-[460px] overflow-y-auto">
              {stores.map((store, idx) => {
                const isSelected = store.id === selectedStoreId;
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
                        <div className="flex items-center gap-2 text-xs text-zinc-500">
                          <span className="font-mono-num font-semibold text-[#111113]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{STORE_TYPE_LABEL[store.storeType]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-[#1D4ED8] font-medium">
                            {store.distanceKm}km
                          </span>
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

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{store.hours}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Phone className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{store.phone}</span>
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-zinc-600">
                      <span className="font-semibold text-zinc-800">
                        {STOCK_GUIDANCE_LABEL[store.stockGuidance]}
                      </span>
                      {' — '}
                      {store.stockNote}
                    </p>

                    <div className="mt-3 flex items-center gap-3 pt-2 border-t border-zinc-100">
                      <a
                        href={store.naverMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#111113] hover:text-[#1D4ED8] transition-colors"
                      >
                        <span>네이버 지도 길찾기</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <span className="text-zinc-300" aria-hidden="true">|</span>
                      <a
                        href={store.kakaoMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 hover:text-[#111113] transition-colors"
                      >
                        <span>카카오맵 보기</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="mt-2.5 text-[11px] text-zinc-500 leading-relaxed">
            오프라인 매장의 개별 색상·사이즈 실시간 재고는 변동될 수 있으므로 방문 전 유선 확인을 권장합니다.
          </p>
          {sources.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-400">
              <span>매장 참고 출처:</span>
              {sources.slice(0, 3).map((src) => (
                <a
                  key={src.uri}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-zinc-700 truncate max-w-[180px]"
                >
                  {src.title}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
