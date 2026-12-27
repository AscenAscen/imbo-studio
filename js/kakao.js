// 카카오 지도 — 불러오기 · 단지 찾기 · 지금 있는 곳의 지역 알아내기
import { KAKAO_JS_KEY } from "./kakao-key.js";
import { nowCode } from "./regions.js";

let ready = null;
export function loadKakao() {
  if (window.kakao && window.kakao.maps && window.kakao.maps.LatLng) return Promise.resolve();
  if (!ready) ready = new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(KAKAO_JS_KEY)}&libraries=services&autoload=false`;
    s.onload = () => { if (window.kakao && window.kakao.maps) window.kakao.maps.load(ok); else { ready = null; bad(new Error("카카오 지도를 불러오지 못했어요")); } };
    s.onerror = () => { ready = null; bad(new Error("카카오 지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요")); };
    document.head.appendChild(s);
  });
  return ready;
}
export const K = () => window.kakao.maps;
export const okStatus = (st) => st === K().services.Status.OK;

// 단지 이름으로 찾기 → { name, addr, lat, lng } | null
export async function findApt(q) {
  await loadKakao();
  return new Promise((ok) => new (K().services.Places)().keywordSearch(q, (res, st) => {
    if (!okStatus(st) || !res.length) return ok(null);
    const p = res.find((x) => /아파트/.test(x.category_name)) || res[0];
    ok({ name: p.place_name, addr: p.road_address_name || p.address_name, lat: +p.y, lng: +p.x });
  }));
}
// 좌표 → { code: 시군구 5자리(지금 코드), dong: 동 이름 } | null
export async function regionAt(lat, lng) {
  await loadKakao();
  return new Promise((ok) => new (K().services.Geocoder)().coord2RegionCode(lng, lat, (res, st) => {
    if (!okStatus(st) || !res.length) return ok(null);
    const b = res.find((x) => x.region_type === "B") || res[0], h = res.find((x) => x.region_type === "H");
    const code = nowCode(String(b.code || "").slice(0, 5));
    ok(code ? { code, dong: (b.region_3depth_name || (h && h.region_3depth_name) || "").trim() } : null);
  }));
}
// 지금 있는 곳 (휴대폰 위치 허용이 필요)
export async function whereAmI() {
  if (!navigator.geolocation) throw new Error("이 기기에서는 현재 위치를 쓸 수 없어요");
  const pos = await new Promise((ok, bad) => navigator.geolocation.getCurrentPosition(ok, (e) => bad(new Error(e.code === 1 ? "위치 사용을 허용해 주세요 (브라우저 주소창 옆 🔒 → 위치)" : "현재 위치를 찾지 못했어요")),
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }));
  const r = await regionAt(pos.coords.latitude, pos.coords.longitude);
  if (!r) throw new Error("현재 위치의 지역을 알아내지 못했어요");
  return r;
}
// 지도를 지역 가운데로
export function centerOn(map, address) {
  new (K().services.Geocoder)().addressSearch(address, (r, st) => { if (okStatus(st) && r[0]) map.setCenter(new (K().LatLng)(r[0].y, r[0].x)); });
}
