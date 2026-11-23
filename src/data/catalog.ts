import type { FashionDistrict, TrendLook, WardrobeFolder } from '../types/fashion';

export const FASHION_DISTRICTS: FashionDistrict[] = [
  { id: 'seongsu', name: '성수동', label: '성수 · 서울숲', lat: 37.5446, lng: 127.0567 },
  { id: 'gangnam', name: '강남·신사', label: '강남 · 신사 가로수길', lat: 37.5205, lng: 127.0227 },
  { id: 'hannam', name: '한남·이태원', label: '한남 · 이태원', lat: 37.5347, lng: 127.0025 },
  { id: 'yeouido', name: '여의도', label: '여의도 · 더현대 서울', lat: 37.5259, lng: 126.9284 },
  { id: 'myeongdong', name: '명동·을지로', label: '명동 · 을지로', lat: 37.5636, lng: 126.9827 },
  { id: 'hongdae', name: '홍대·연남', label: '홍대 · 연남', lat: 37.5563, lng: 126.9236 },
];

export const TREND_KEYWORDS: string[] = [
  '전체',
  '성수 미니멀',
  '고프코어 쉘',
  '오피스 블레이저',
  '한남 니트',
  '레더 블루종',
  '와이드 데님',
  '로퍼 · 더비',
];

export const CURATED_TREND_LOOKS: TrendLook[] = [
  {
    id: 'look-seongsu-trench',
    title: '성수동 오버사이즈 차콜 울 코트 레이어드',
    district: '성수동',
    styleCategory: '미니멀 컨템포러리',
    season: 'F/W 에디토리얼',
    imageUrl: '/src/assets/images/look_seongsu_trench_1795404342932.jpg',
    featuredItems: ['더블 울 코트', '아이보리 캐시미어 니트', '와이드 핀턱 슬랙스', '블랙 레더 숄더백'],
    keywords: ['성수 미니멀', '로퍼 · 더비'],
    scanCountText: '이번 주 스캔 1,420회',
  },
  {
    id: 'look-gorpcore-shell',
    title: '도심형 슬레이트 블루 테크니컬 쉘 & 카고',
    district: '성수 · 여의도',
    styleCategory: '고프코어 스트리트',
    season: 'F/W 에디토리얼',
    imageUrl: '/src/assets/images/look_gorpcore_shell_1795404343424.jpg',
    featuredItems: ['방수 테크니컬 쉘 재킷', '립스탑 카고 팬츠', '실버 트레일 스니커즈', '나일론 메신저백'],
    keywords: ['고프코어 쉘'],
    scanCountText: '이번 주 스캔 1,180회',
  },
  {
    id: 'look-minimal-blazer',
    title: '오트밀 테일러드 블레이저 & 셀비지 데님',
    district: '강남 · 신사',
    styleCategory: '오피스 미니멀',
    season: 'F/W 에디토리얼',
    imageUrl: '/src/assets/images/look_minimal_blazer_1795404342411.jpg',
    featuredItems: ['오트밀 울 블레이저', '블랙 립 터틀넥', '생지 스트레이트 데님', '페블 레더 토트백'],
    keywords: ['오피스 블레이저', '와이드 데님', '로퍼 · 더비'],
    scanCountText: '이번 주 스캔 980회',
  },
  {
    id: 'look-knit-cardigan',
    title: '한남동 브러시드 네이비 가디건 & 옥스퍼드 셔츠',
    district: '한남동',
    styleCategory: '아메카지 캐주얼',
    season: 'F/W 에디토리얼',
    imageUrl: '/src/assets/images/look_knit_cardigan_1795404343588.jpg',
    featuredItems: ['브러시드 울 가디건', '스트라이프 옥스퍼드 셔츠', '베이지 와이드 치노', '스웨이드 스니커즈'],
    keywords: ['한남 니트'],
    scanCountText: '이번 주 스캔 870회',
  },
  {
    id: 'look-leather-bomber',
    title: '크롭 에스프레소 레더 플라이트 블루종 룩',
    district: '홍대 · 연남',
    styleCategory: '어반 스트리트',
    season: 'F/W 에디토리얼',
    imageUrl: '/src/assets/images/look_leather_bomber_1795404343940.jpg',
    featuredItems: ['크롭 레더 블루종', '헤비웨이트 그레이 후디', '워시드 와이드 데님', '청키 더비 슈즈'],
    keywords: ['레더 블루종', '와이드 데님', '로퍼 · 더비'],
    scanCountText: '이번 주 스캔 1,090회',
  },
];

export const DEFAULT_WARDROBE_FOLDERS: WardrobeFolder[] = [
  { id: 'wishlist', name: '위시리스트' },
  { id: 'outerwear', name: '가을·겨울 아우터' },
  { id: 'budget', name: '가성비 픽' },
];
