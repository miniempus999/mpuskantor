import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  Check,
  Compass,
  Crosshair,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  School,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  CAMPUS_CATALOG,
  CampusItem,
  SchoolInstance,
  SchoolJenjang,
  TeacherProfile,
  TimeOfDayMode,
} from '../types/school';
import { DISTRICT_SCHOOL_SLOTS, KecamatanDiorama3D } from './KecamatanDiorama3D';

const MAPS_API_KEY: string = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const DEFAULT_INDONESIA_CENTER = { lat: -2.5489, lng: 118.0149 };

interface DistrictMapModalProps {
  open: boolean;
  schools: SchoolInstance[];
  activeSchoolId: string;
  campusItems: CampusItem[];
  teachers: TeacherProfile[];
  canEditMap: boolean;
  clockHour?: number;
  timeMode?: TimeOfDayMode;
  onChangeTimeMode?: (mode: TimeOfDayMode) => void;
  onSelectSchool: (schoolId: string) => void;
  onUpdateSchoolLocation: (
    schoolId: string,
    patch: Partial<SchoolInstance>,
  ) => void;
  onSwapSchoolSlots?: (
    schoolAId: string,
    slotAId: string,
    schoolBId: string,
    slotBId: string,
  ) => void;
  onAddDiscoveredSchool?: (newSchool: SchoolInstance) => void;
  onUpdateCampusBuildingCoord?: (
    buildingId: string,
    lat: number,
    lng: number,
  ) => void;
  onFocusBuildingIn3D: (
    schoolId: string,
    buildingId: string,
    teacherId?: string,
  ) => void;
  onClose: () => void;
}

interface DiscoveredSchoolPlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  kecamatan?: string;
  kabupaten?: string;
}

interface RouteSummary {
  schoolId: string;
  schoolName: string;
  distanceKm: string;
  durationMinutes: number;
}

type PinMode =
  | { kind: 'idle' }
  | { kind: 'pin_school'; schoolId: string }
  | { kind: 'pin_building'; schoolId: string; buildingId: string; label: string };

const JENJANG_COLORS: Record<
  SchoolJenjang,
  { bg: string; border: string; glyph: string; badge: string }
> = {
  SD: {
    bg: '#e8634a',
    border: '#9f3320',
    glyph: '#ffffff',
    badge: 'bg-[#fdeee9] text-[#9f3320] border-[#f0c7bd]',
  },
  SMP: {
    bg: '#2563eb',
    border: '#1e3a8a',
    glyph: '#ffffff',
    badge: 'bg-[#eff6ff] text-[#1e40af] border-[#bfdbfe]',
  },
  SMA: {
    bg: '#385747',
    border: '#1e3529',
    glyph: '#ffffff',
    badge: 'bg-[#e8f3ec] text-[#224733] border-[#b6d3c1]',
  },
  SMK: {
    bg: '#7c3aed',
    border: '#4c1d95',
    glyph: '#ffffff',
    badge: 'bg-[#f5f3ff] text-[#5b21b6] border-[#ddd6fe]',
  },
};

function detectQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /(429|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|QuotaExceeded)/i.test(msg);
}

function projectCampusOffsetToLatLng(
  anchorLat: number,
  anchorLng: number,
  x: number,
  z: number,
): { lat: number; lng: number } {
  // Project 3D campus layout meters (~1.45m scale per unit) onto real coordinates
  const scaleMeters = 1.45;
  const dLat = (-z * scaleMeters) / 111320;
  const cosLat = Math.max(0.2, Math.cos((anchorLat * Math.PI) / 180));
  const dLng = (x * scaleMeters) / (111320 * cosLat);
  return {
    lat: Number((anchorLat + dLat).toFixed(7)),
    lng: Number((anchorLng + dLng).toFixed(7)),
  };
}

function extractKecamatanKabupaten(
  components?: google.maps.places.AddressComponent[] | null,
): { kecamatan: string; kabupaten: string } {
  let kecamatan = '';
  let kabupaten = '';
  if (Array.isArray(components)) {
    for (const c of components) {
      const types = c.types || [];
      if (!kecamatan && types.includes('administrative_area_level_3')) {
        kecamatan = c.longText || c.shortText || '';
      }
      if (!kabupaten && types.includes('administrative_area_level_2')) {
        kabupaten = c.longText || c.shortText || '';
      }
    }
  }
  return { kecamatan, kabupaten };
}

function inferJenjangFromName(name: string): SchoolJenjang {
  const upper = name.toUpperCase();
  if (/\bSMK\b/.test(upper)) return 'SMK';
  if (/\b(SMA|MA|MAN)\b/.test(upper)) return 'SMA';
  if (/\b(SMP|MTS|MTSN)\b/.test(upper)) return 'SMP';
  return 'SD';
}

function useAutocompleteSuggestions(inputString: string) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        includedRegionCodes: ['id'],
        language: 'id',
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (detectQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal memuat saran lokasi Google Maps.',
          );
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setError(null);
    setIsLoading(false);
  }, []);

  return { suggestions, isLoading, error, retry, resetSession };
}

interface SchoolMarkerProps {
  school: SchoolInstance;
  isActive: boolean;
  isSelected: boolean;
  teacherCount: number;
  onSelect: () => void;
  onCloseInfo: () => void;
  onShowBuildings: () => void;
  onEnter3D: () => void;
  onRequestRoute: () => void;
  onRepinSchool?: () => void;
}

function SchoolMapMarker({
  school,
  isActive,
  isSelected,
  teacherCount,
  onSelect,
  onCloseInfo,
  onShowBuildings,
  onEnter3D,
  onRequestRoute,
  onRepinSchool,
}: SchoolMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  if (typeof school.lat !== 'number' || typeof school.lng !== 'number') return null;

  const palette = JENJANG_COLORS[school.jenjang] || JENJANG_COLORS.SD;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: school.lat, lng: school.lng }}
        onClick={onSelect}
        title={`${school.namaSekolah} (${school.jenjang})`}
        zIndex={isSelected || isActive ? 40 : 25}
      >
        <div className="flex flex-col items-center -translate-y-1 cursor-pointer group">
          <div
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shadow-sm whitespace-nowrap mb-0.5 transition-transform group-hover:scale-105 ${
              isActive || isSelected
                ? 'bg-[#1e2230] text-white border-[#1e2230]'
                : 'bg-[#fffcf5] text-[#1e2230] border-[#cfc8b8]'
            }`}
          >
            {school.namaSekolah}
          </div>
          <Pin
            background={palette.bg}
            borderColor={palette.border}
            glyphColor={palette.glyph}
            glyphText={school.jenjang}
            scale={isSelected || isActive ? 1.25 : 1.05}
          />
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={290} onCloseClick={onCloseInfo}>
          <div className="p-1 text-[#1e2230] space-y-2">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${palette.badge}`}
                >
                  {school.jenjang}
                </span>
                {school.npsn && (
                  <span className="text-[10px] font-mono text-[#5c554b]">
                    NPSN {school.npsn}
                  </span>
                )}
              </div>
              <h4 className="mt-1 text-sm font-bold leading-snug">
                {school.namaSekolah}
              </h4>
              {school.kecamatan && (
                <p className="text-[11px] font-semibold text-[#385747]">
                  {school.kecamatan}
                  {school.kabupaten ? `, ${school.kabupaten}` : ''}
                </p>
              )}
              {school.alamat && (
                <p className="mt-0.5 text-[11px] text-[#5c554b] leading-snug">
                  {school.alamat}
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 text-[11px] text-[#4c453c] border-y border-[#e7e1d4] py-1.5">
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5 text-[#385747]" />
                {teacherCount} Guru
              </span>
              <span className="font-mono text-[10px] text-[#7a7266]">
                {school.lat.toFixed(5)}, {school.lng.toFixed(5)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onEnter3D}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#385747] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#2c4639]"
              >
                <Compass className="h-3 w-3" />
                Masuk 3D
              </button>
              <button
                type="button"
                onClick={onShowBuildings}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#cfc8b8] bg-[#faf6ed] px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f0e9db]"
              >
                <Building2 className="h-3 w-3 text-[#e8634a]" />
                Bangunan
              </button>
              <button
                type="button"
                onClick={onRequestRoute}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-1.5 text-[11px] font-semibold text-[#1d4ed8] hover:bg-[#dbeafe]"
              >
                <RouteIcon className="h-3 w-3" />
                Rute ke Sini
              </button>
              {onRepinSchool && (
                <button
                  type="button"
                  onClick={onRepinSchool}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#e3c794] bg-[#fef7e6] px-2.5 py-1.5 text-[11px] font-semibold text-[#7c4d0f] hover:bg-[#f9eccd]"
                >
                  <Crosshair className="h-3 w-3" />
                  Ubah Pin
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface BuildingMarkerProps {
  school: SchoolInstance;
  item: CampusItem;
  position: { lat: number; lng: number };
  teachersHere: TeacherProfile[];
  isSelected: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
  onEnterBuilding3D: (teacherId?: string) => void;
  onMoveBuildingPin: () => void;
}

function BuildingMapMarker({
  school,
  item,
  position,
  teachersHere,
  isSelected,
  canEdit,
  onSelect,
  onCloseInfo,
  onEnterBuilding3D,
  onMoveBuildingPin,
}: BuildingMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const catalogEntry = CAMPUS_CATALOG.find((c) => c.kind === item.kind);
  const isField = catalogEntry?.category === 'lapangan';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        onClick={onSelect}
        title={`${item.label} — ${school.namaSekolah}`}
        zIndex={isSelected ? 55 : 35}
      >
        <div
          className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow cursor-pointer transition-transform hover:scale-105 ${
            isSelected
              ? 'bg-[#e8634a] text-white border-[#9f3320]'
              : isField
                ? 'bg-[#e8f3ec] text-[#224733] border-[#385747]'
                : 'bg-white text-[#1e2230] border-[#385747]'
          }`}
        >
          <Building2 className="h-3 w-3 shrink-0" />
          <span className="whitespace-nowrap">{item.label}</span>
          {teachersHere.length > 0 && (
            <span className="rounded-full bg-[#385747] px-1 text-[9px] text-white">
              {teachersHere.length}
            </span>
          )}
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={290} onCloseClick={onCloseInfo}>
          <div className="p-1 text-[#1e2230] space-y-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#385747]">
                {school.namaSekolah}
              </p>
              <h4 className="text-sm font-bold">{item.label}</h4>
              {catalogEntry?.description && (
                <p className="text-[11px] text-[#5c554b] leading-snug">
                  {catalogEntry.description}
                </p>
              )}
            </div>

            {teachersHere.length > 0 ? (
              <div className="rounded-lg border border-[#e5dfd2] bg-[#faf6ed] p-2 space-y-1">
                <p className="text-[10px] font-bold text-[#385747]">
                  Guru di Bangunan Ini ({teachersHere.length}):
                </p>
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {teachersHere.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onEnterBuilding3D(t.id)}
                      className="flex w-full items-center justify-between rounded bg-white px-2 py-1 text-left text-[11px] border border-[#e5dfd2] hover:border-[#385747]"
                    >
                      <span className="font-semibold truncate">{t.name}</span>
                      <span className="text-[10px] text-[#5c554b] ml-1 shrink-0">
                        {t.subject}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[#7a7266] italic">
                Belum ada guru yang ditempatkan di ruangan/bangunan ini.
              </p>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onEnterBuilding3D(teachersHere[0]?.id)}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#385747] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#2c4639]"
              >
                <Compass className="h-3 w-3" />
                Lihat di Kampus 3D
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={onMoveBuildingPin}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#e3c794] bg-[#fef7e6] px-2 py-1.5 text-[11px] font-semibold text-[#7c4d0f] hover:bg-[#f9eccd]"
                  title="Klik posisi atap bangunan pada peta satelit"
                >
                  <Crosshair className="h-3 w-3" />
                  Geser
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface DiscoveredMarkerProps {
  place: DiscoveredSchoolPlace;
  isSelected: boolean;
  canEdit: boolean;
  activeSchoolName: string;
  onSelect: () => void;
  onCloseInfo: () => void;
  onLinkToActiveSchool: () => void;
  onAddNewSchool?: () => void;
}

function DiscoveredPlaceMarker({
  place,
  isSelected,
  canEdit,
  activeSchoolName,
  onSelect,
  onCloseInfo,
  onLinkToActiveSchool,
  onAddNewSchool,
}: DiscoveredMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: place.lat, lng: place.lng }}
        onClick={onSelect}
        title={place.name}
        zIndex={isSelected ? 45 : 15}
      >
        <Pin
          background="#f59e0b"
          borderColor="#92400e"
          glyphColor="#ffffff"
          scale={isSelected ? 1.15 : 0.9}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={280} onCloseClick={onCloseInfo}>
          <div className="p-1 text-[#1e2230] space-y-2">
            <div>
              <span className="inline-block rounded bg-[#fef3c7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400e]">
                Hasil Google Places
              </span>
              <h4 className="mt-1 text-sm font-bold leading-snug">{place.name}</h4>
              <p className="text-[11px] text-[#5c554b] leading-snug">{place.address}</p>
            </div>
            {canEdit && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={onLinkToActiveSchool}
                  className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-[#385747] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#2c4639]"
                >
                  <Check className="h-3 w-3" />
                  Tautkan ke {activeSchoolName.slice(0, 22)}
                </button>
                {onAddNewSchool && (
                  <button
                    type="button"
                    onClick={onAddNewSchool}
                    className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-[#cfc8b8] bg-[#faf6ed] px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2230] hover:bg-[#f0e9db]"
                  >
                    <Plus className="h-3 w-3" />
                    Tambah sebagai Sekolah Baru
                  </button>
                )}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface DistrictMapCanvasProps extends DistrictMapModalProps {
  selectedJenjang: 'ALL' | SchoolJenjang;
  pendingSlotId?: string | null;
  onClearPendingSlot?: () => void;
}

function DistrictMapInner({
  schools,
  activeSchoolId,
  campusItems,
  teachers,
  canEditMap,
  pendingSlotId,
  onClearPendingSlot,
  onSelectSchool,
  onUpdateSchoolLocation,
  onAddDiscoveredSchool,
  onUpdateCampusBuildingCoord,
  onFocusBuildingIn3D,
  onClose,
}: DistrictMapCanvasProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const loadingStatus = useApiLoadingStatus();

  const activeSchool =
    schools.find((s) => s.id === activeSchoolId) || schools[0];

  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('hybrid');
  const [searchInput, setSearchInput] = useState('');
  const [districtLabel, setDistrictLabel] = useState<string>(
    activeSchool?.kecamatan || '',
  );
  const [districtSearchCenter, setDistrictSearchCenter] = useState<{
    lat: number;
    lng: number;
  } | null>(
    typeof activeSchool?.lat === 'number' &&
      typeof activeSchool?.lng === 'number'
      ? { lat: activeSchool.lat, lng: activeSchool.lng }
      : null,
  );
  const [jenjangFilter, setJenjangFilter] = useState<'ALL' | SchoolJenjang>(
    'ALL',
  );
  const [showBuildingsLayer, setShowBuildingsLayer] = useState(true);
  const [focusedSchoolId, setFocusedSchoolId] = useState<string>(
    activeSchool?.id || '',
  );
  const [selectedSchoolInfoId, setSelectedSchoolInfoId] = useState<
    string | null
  >(null);
  const [selectedBuildingInfoId, setSelectedBuildingInfoId] = useState<
    string | null
  >(null);
  const [discoveredPlaces, setDiscoveredPlaces] = useState<
    DiscoveredSchoolPlace[]
  >([]);
  const [selectedDiscoveredId, setSelectedDiscoveredId] = useState<
    string | null
  >(null);
  const [searchingDistrictSchools, setSearchingDistrictSchools] =
    useState(false);
  const [pinMode, setPinMode] = useState<PinMode>({ kind: 'idle' });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [sidebarTab, setSidebarTab] = useState<
    'schools' | 'buildings' | 'teachers'
  >('schools');

  const routePolylineRef = useRef<google.maps.Polyline | null>(null);

  const {
    suggestions,
    isLoading: autocompleteLoading,
    error: autocompleteError,
    retry: retryAutocomplete,
    resetSession,
  } = useAutocompleteSuggestions(searchInput);

  // Clean up imperative polyline on unmount
  useEffect(() => {
    return () => {
      if (routePolylineRef.current) {
        routePolylineRef.current.setMap(null);
        routePolylineRef.current = null;
      }
    };
  }, []);

  const clearRoute = useCallback(() => {
    if (routePolylineRef.current) {
      routePolylineRef.current.setMap(null);
      routePolylineRef.current = null;
    }
    setRouteSummary(null);
  }, []);

  const pinnedSchools = useMemo(
    () =>
      schools.filter(
        (s) =>
          typeof s.lat === 'number' &&
          typeof s.lng === 'number' &&
          (jenjangFilter === 'ALL' || s.jenjang === jenjangFilter),
      ),
    [schools, jenjangFilter],
  );

  const filteredSchoolsList = useMemo(
    () =>
      schools.filter(
        (s) => jenjangFilter === 'ALL' || s.jenjang === jenjangFilter,
      ),
    [schools, jenjangFilter],
  );

  const initialCenter = useMemo(() => {
    if (
      typeof activeSchool?.lat === 'number' &&
      typeof activeSchool?.lng === 'number'
    ) {
      return { lat: activeSchool.lat, lng: activeSchool.lng };
    }
    const firstPinned = schools.find(
      (s) => typeof s.lat === 'number' && typeof s.lng === 'number',
    );
    if (firstPinned && firstPinned.lat !== undefined && firstPinned.lng !== undefined) {
      return { lat: firstPinned.lat, lng: firstPinned.lng };
    }
    return DEFAULT_INDONESIA_CENTER;
  }, [activeSchool, schools]);

  const initialZoom = useMemo(() => {
    const hasAnyPinned = schools.some(
      (s) => typeof s.lat === 'number' && typeof s.lng === 'number',
    );
    return hasAnyPinned ? 16 : 5;
  }, [schools]);

  // Buildings eligible for map display (buildings + sports fields, skip small props/paths)
  const mappableBuildings = useMemo(
    () =>
      campusItems.filter((item) => {
        const entry = CAMPUS_CATALOG.find((c) => c.kind === item.kind);
        return entry?.category === 'bangunan' || entry?.category === 'lapangan';
      }),
    [campusItems],
  );

  const focusedSchool =
    schools.find((s) => s.id === focusedSchoolId) || activeSchool;

  const focusedSchoolTeachers = useMemo(() => {
    if (!focusedSchool) return teachers;
    return teachers.filter(
      (t) => !t.schoolId || t.schoolId === focusedSchool.id,
    );
  }, [teachers, focusedSchool]);

  const buildingPositions = useMemo(() => {
    const positions: Record<string, { lat: number; lng: number }> = {};
    if (
      !focusedSchool ||
      typeof focusedSchool.lat !== 'number' ||
      typeof focusedSchool.lng !== 'number'
    ) {
      return positions;
    }
    for (const b of mappableBuildings) {
      if (typeof b.lat === 'number' && typeof b.lng === 'number') {
        positions[b.id] = { lat: b.lat, lng: b.lng };
      } else {
        positions[b.id] = projectCampusOffsetToLatLng(
          focusedSchool.lat,
          focusedSchool.lng,
          b.x,
          b.z,
        );
      }
    }
    return positions;
  }, [focusedSchool, mappableBuildings]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      setErrorMessage(null);
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'addressComponents',
          ],
        });
        resetSession();
        setSearchInput('');

        if (place.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          const { kecamatan, kabupaten } = extractKecamatanKabupaten(
            place.addressComponents,
          );
          const label =
            kecamatan || place.displayName || place.formattedAddress || 'Kecamatan';
          setDistrictLabel(label);
          setDistrictSearchCenter({ lat, lng });

          if (map) {
            if (place.viewport) {
              map.fitBounds(place.viewport);
            } else {
              map.panTo({ lat, lng });
              map.setZoom(15);
            }
          }
          setStatusMessage(
            `Peta dipusatkan ke ${label}${kabupaten ? ` (${kabupaten})` : ''}. Anda dapat mencari sekolah di area ini atau klik peta untuk memasang pin sekolah.`,
          );
        }
      } catch (err) {
        if (detectQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Gagal memuat detail lokasi dari Google Places.',
        );
      }
    },
    [placesLib, resetSession, map],
  );

  // Fallback / explicit geocode button via server proxy (zero CORS)
  const handleGeocodeDistrict = useCallback(async () => {
    const q = searchInput.trim();
    if (!q) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/maps/geocode?address=${encodeURIComponent(q)}`,
      );
      const data = (await res.json().catch(() => ({}))) as {
        quotaExceeded?: boolean;
        error?: string;
        results?: Array<{
          formattedAddress: string;
          placeId: string;
          lat: number;
          lng: number;
          kecamatan: string;
          kabupaten: string;
        }>;
      };
      if (res.status === 429 || data.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setErrorMessage(data.error || 'Kuota Geocoding tercapai.');
        return;
      }
      if (!res.ok) {
        setErrorMessage(data.error || 'Gagal mencari koordinat wilayah.');
        return;
      }
      const first = data.results?.[0];
      if (!first) {
        setStatusMessage(
          `Lokasi "${q}" tidak ditemukan. Coba tambah nama kecamatan/kabupaten.`,
        );
        return;
      }
      const label = first.kecamatan || first.formattedAddress || q;
      setDistrictLabel(label);
      setDistrictSearchCenter({ lat: first.lat, lng: first.lng });
      resetSession();
      if (map) {
        map.panTo({ lat: first.lat, lng: first.lng });
        map.setZoom(14);
      }
      setStatusMessage(
        `Berhasil menemukan ${first.formattedAddress}. Klik "Cari Sekolah di Kecamatan" untuk melihat sekolah sekitar.`,
      );
    } catch {
      setErrorMessage('Gagal terhubung ke layanan Geocoding server.');
    }
  }, [searchInput, map, resetSession]);

  const handleDiscoverDistrictSchools = useCallback(async () => {
    if (!placesLib) return;
    const center =
      districtSearchCenter ||
      (map?.getCenter()
        ? { lat: map.getCenter()!.lat(), lng: map.getCenter()!.lng() }
        : null);
    const queryText = districtLabel
      ? `Sekolah SD SMP SMA SMK di ${districtLabel}`
      : 'Sekolah SD SMP SMA SMK';
    setSearchingDistrictSchools(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await placesLib.Place.searchByText({
        textQuery: queryText,
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'addressComponents',
        ],
        language: 'id',
        region: 'ID',
        maxResultCount: 15,
        ...(center
          ? {
              locationBias: {
                center,
                radius: 5000,
              },
            }
          : {}),
      });
      const list: DiscoveredSchoolPlace[] = [];
      for (const p of response.places || []) {
        if (!p.location) continue;
        const { kecamatan, kabupaten } = extractKecamatanKabupaten(
          p.addressComponents,
        );
        list.push({
          id: p.id,
          name: p.displayName || 'Sekolah',
          address: p.formattedAddress || '',
          lat: p.location.lat(),
          lng: p.location.lng(),
          kecamatan,
          kabupaten,
        });
      }
      setDiscoveredPlaces(list);
      if (list.length === 0) {
        setStatusMessage(
          'Tidak ada sekolah terdeteksi di area ini. Cari nama kecamatan terlebih dahulu pada kolom pencarian.',
        );
      } else {
        setStatusMessage(
          `Ditemukan ${list.length} sekolah dari Google Places di sekitar ${districtLabel || 'area peta'}. Klik pin oranye untuk melihat atau menautkan sekolah.`,
        );
        if (map && list[0]) {
          map.panTo({ lat: list[0].lat, lng: list[0].lng });
          if ((map.getZoom() || 0) < 13) map.setZoom(14);
        }
      }
    } catch (err) {
      if (detectQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Gagal mencari daftar sekolah di kecamatan ini.',
      );
    } finally {
      setSearchingDistrictSchools(false);
    }
  }, [placesLib, districtLabel, districtSearchCenter, map]);

  const handleComputeRouteToSchool = useCallback(
    async (school: SchoolInstance) => {
      if (
        typeof school.lat !== 'number' ||
        typeof school.lng !== 'number' ||
        !routesLib ||
        !map
      ) {
        return;
      }
      if (!navigator.geolocation) {
        setErrorMessage('Browser tidak mendukung geolokasi untuk menentukan titik asal.');
        return;
      }
      setRouteBusy(true);
      setErrorMessage(null);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const origin = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          const destination = {
            lat: school.lat!,
            lng: school.lng!,
          };
          try {
            const response = await routesLib.Route.computeRoutes({
              origin,
              destination,
              travelMode: 'DRIVING',
              fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
            });
            const route = response.routes?.[0];
            if (!route || !route.path) {
              setErrorMessage('Rute menuju sekolah tidak ditemukan.');
              setRouteBusy(false);
              return;
            }

            if (routePolylineRef.current) {
              routePolylineRef.current.setMap(null);
            }
            const poly = new google.maps.Polyline({
              path: route.path,
              strokeColor: '#2563eb',
              strokeOpacity: 0.9,
              strokeWeight: 5,
              map,
            });
            routePolylineRef.current = poly;
            if (route.viewport) {
              map.fitBounds(route.viewport);
            }
            const km = ((route.distanceMeters || 0) / 1000).toFixed(1);
            const mins = Math.max(
              1,
              Math.round((route.durationMillis || 0) / 60000),
            );
            setRouteSummary({
              schoolId: school.id,
              schoolName: school.namaSekolah,
              distanceKm: km,
              durationMinutes: mins,
            });
          } catch (err) {
            if (detectQuotaError(err)) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            setErrorMessage(
              err instanceof Error
                ? err.message
                : 'Gagal menghitung rute menuju sekolah.',
            );
          } finally {
            setRouteBusy(false);
          }
        },
        () => {
          setRouteBusy(false);
          setErrorMessage(
            'Izin lokasi browser diperlukan untuk menampilkan rute dari posisi Anda saat ini.',
          );
        },
        { enableHighAccuracy: true, timeout: 10000 },
      );
    },
    [routesLib, map],
  );

  const handleMapClick = useCallback(
    async (ev: { detail?: { latLng?: google.maps.LatLngLiteral | null } }) => {
      const latLng = ev.detail?.latLng;
      if (!latLng || pinMode.kind === 'idle' || !canEditMap) return;

      if (pinMode.kind === 'pin_school') {
        const targetId = pinMode.schoolId;
        setPinMode({ kind: 'idle' });
        onUpdateSchoolLocation(targetId, {
          lat: latLng.lat,
          lng: latLng.lng,
        });
        setFocusedSchoolId(targetId);
        setSelectedSchoolInfoId(targetId);
        setStatusMessage(
          `Koordinat sekolah diperbarui (${latLng.lat.toFixed(5)}, ${latLng.lng.toFixed(5)}). Mengambil alamat kecamatan...`,
        );

        // Reverse geocode via server proxy (avoids CF1 browser CORS)
        try {
          const res = await fetch(
            `/api/maps/reverse?lat=${latLng.lat}&lng=${latLng.lng}`,
          );
          const data = (await res.json().catch(() => ({}))) as {
            quotaExceeded?: boolean;
            formattedAddress?: string;
            placeId?: string;
            kecamatan?: string;
            kabupaten?: string;
          };
          if (res.status === 429 || data.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          } else if (res.ok) {
            onUpdateSchoolLocation(targetId, {
              lat: latLng.lat,
              lng: latLng.lng,
              ...(data.formattedAddress ? { alamat: data.formattedAddress } : {}),
              ...(data.kecamatan ? { kecamatan: data.kecamatan } : {}),
              ...(data.kabupaten ? { kabupaten: data.kabupaten } : {}),
              ...(data.placeId ? { placeId: data.placeId } : {}),
            });
            if (data.kecamatan) setDistrictLabel(data.kecamatan);
            setStatusMessage(
              `Lokasi sekolah tersimpan: ${data.kecamatan || data.formattedAddress || 'Koordinat diperbarui'}.`,
            );
          }
        } catch {
          // Non-fatal; coordinate is already saved
        }
        return;
      }

      if (pinMode.kind === 'pin_building') {
        const { buildingId, label } = pinMode;
        setPinMode({ kind: 'idle' });
        onUpdateCampusBuildingCoord?.(buildingId, latLng.lat, latLng.lng);
        setSelectedBuildingInfoId(buildingId);
        setStatusMessage(
          `Pin bangunan "${label}" dipindahkan ke (${latLng.lat.toFixed(6)}, ${latLng.lng.toFixed(6)}).`,
        );
      }
    },
    [pinMode, canEditMap, onUpdateSchoolLocation, onUpdateCampusBuildingCoord],
  );

  const handleFocusSchoolOnMap = useCallback(
    (s: SchoolInstance) => {
      setFocusedSchoolId(s.id);
      onSelectSchool(s.id);
      setSelectedBuildingInfoId(null);
      if (typeof s.lat === 'number' && typeof s.lng === 'number' && map) {
        map.panTo({ lat: s.lat, lng: s.lng });
        map.setZoom(18);
        setSelectedSchoolInfoId(s.id);
      } else if (canEditMap) {
        setPinMode({ kind: 'pin_school', schoolId: s.id });
        setStatusMessage(
          `Sekolah "${s.namaSekolah}" belum memiliki pin. Cari kecamatan/sekolah di atas atau klik langsung pada peta untuk memasang pin.`,
        );
      }
    },
    [map, onSelectSchool, canEditMap],
  );

  const handleFocusBuildingOnMap = useCallback(
    (b: CampusItem) => {
      if (!focusedSchool || typeof focusedSchool.lat !== 'number') {
        if (canEditMap && focusedSchool) {
          setPinMode({ kind: 'pin_school', schoolId: focusedSchool.id });
        }
        setStatusMessage(
          'Pasang pin lokasi sekolah terlebih dahulu agar letak bangunan dapat dilihat di peta.',
        );
        return;
      }
      const pos = buildingPositions[b.id];
      if (!pos || !map) return;
      setShowBuildingsLayer(true);
      setSelectedSchoolInfoId(null);
      setSelectedBuildingInfoId(b.id);
      map.panTo(pos);
      map.setZoom(19);
    },
    [focusedSchool, buildingPositions, map, canEditMap],
  );

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
      {/* Left Explorer Sidebar */}
      <aside className="w-full lg:w-[370px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#ded8ca] bg-[#faf7f0] flex flex-col max-h-[42vh] lg:max-h-full overflow-hidden">
        {/* Search Kecamatan / Sekolah */}
        <div className="p-3 border-b border-[#e5dfd2] space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#7a7266]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleGeocodeDistrict();
                }
              }}
              placeholder="Cari Kecamatan / Nama Sekolah (mis. Kec. Coblong)..."
              className="w-full rounded-lg border border-[#cfc8b8] bg-white pl-8 pr-20 py-2 text-xs text-[#1e2230] placeholder:text-[#8c8375] focus:border-[#385747] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleGeocodeDistrict()}
              disabled={!searchInput.trim()}
              className="absolute right-1.5 top-1.5 rounded-md bg-[#385747] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2c4639] disabled:opacity-40"
            >
              Cari
            </button>

            {autocompleteLoading && (
              <p className="mt-1 text-[11px] text-[#5c554b] flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                Mencari saran lokasi Google Places...
              </p>
            )}
            {autocompleteError && (
              <div className="mt-1 flex items-center justify-between rounded border border-[#ebd0ca] bg-[#fdeee9] px-2 py-1 text-[11px] text-[#8b3a2b]">
                <span className="truncate">{autocompleteError}</span>
                <button
                  type="button"
                  onClick={retryAutocomplete}
                  className="ml-2 font-semibold underline shrink-0"
                >
                  Coba Lagi
                </button>
              </div>
            )}
            {suggestions.length > 0 && (
              <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-[#cfc8b8] bg-white shadow-md divide-y divide-[#efeae0] z-20">
                {suggestions.map((sug) => {
                  const pred = sug.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || pred.text.text}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(sug)}
                        className="flex w-full items-start gap-2 px-2.5 py-2 text-left text-xs hover:bg-[#eef5f0]"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e8634a]" />
                        <span className="text-[#1e2230] leading-snug">
                          {pred.text.text}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDiscoverDistrictSchools()}
              disabled={searchingDistrictSchools || !placesLib}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#385747] bg-[#e8f3ec] px-2.5 py-1.5 text-[11px] font-semibold text-[#224733] hover:bg-[#d8ebdf] disabled:opacity-50"
            >
              {searchingDistrictSchools ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Cari Sekolah di Area Peta</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBuildingsLayer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                showBuildingsLayer
                  ? 'border-[#e8634a] bg-[#fdeee9] text-[#9f3320]'
                  : 'border-[#cfc8b8] bg-white text-[#1e2230]'
              }`}
              title="Tampilkan pin bangunan di kampus sekolah"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Bangunan</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs: Sekolah Kecamatan / Bangunan Sekolah / Guru */}
        <div className="grid grid-cols-3 border-b border-[#e5dfd2] bg-[#f3efe6] text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setSidebarTab('schools')}
            className={`py-2 text-center border-b-2 transition-colors ${
              sidebarTab === 'schools'
                ? 'border-[#385747] bg-[#faf7f0] text-[#224733]'
                : 'border-transparent text-[#5c554b] hover:text-[#1e2230]'
            }`}
          >
            Sekolah ({filteredSchoolsList.length})
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('buildings')}
            className={`py-2 text-center border-b-2 transition-colors ${
              sidebarTab === 'buildings'
                ? 'border-[#385747] bg-[#faf7f0] text-[#224733]'
                : 'border-transparent text-[#5c554b] hover:text-[#1e2230]'
            }`}
          >
            Bangunan ({mappableBuildings.length})
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('teachers')}
            className={`py-2 text-center border-b-2 transition-colors ${
              sidebarTab === 'teachers'
                ? 'border-[#385747] bg-[#faf7f0] text-[#224733]'
                : 'border-transparent text-[#5c554b] hover:text-[#1e2230]'
            }`}
          >
            Guru ({focusedSchoolTeachers.length})
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {sidebarTab === 'schools' && (
            <>
              <div className="flex items-center gap-1 flex-wrap">
                {(['ALL', 'SD', 'SMP', 'SMA', 'SMK'] as const).map((jf) => (
                  <button
                    key={jf}
                    type="button"
                    onClick={() => setJenjangFilter(jf)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      jenjangFilter === jf
                        ? 'border-[#385747] bg-[#385747] text-white'
                        : 'border-[#cfc8b8] bg-white text-[#5c554b] hover:bg-[#f3efe6]'
                    }`}
                  >
                    {jf === 'ALL' ? 'Semua Jenjang' : jf}
                  </button>
                ))}
              </div>

              {filteredSchoolsList.map((s) => {
                const isPinned =
                  typeof s.lat === 'number' && typeof s.lng === 'number';
                const isFocused = s.id === focusedSchool?.id;
                const countTeachers = teachers.filter(
                  (t) => !t.schoolId || t.schoolId === s.id,
                ).length;
                const badgeCls =
                  JENJANG_COLORS[s.jenjang]?.badge || JENJANG_COLORS.SD.badge;

                return (
                  <div
                    key={s.id}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      isFocused
                        ? 'border-[#385747] bg-white shadow-sm'
                        : 'border-[#ded8ca] bg-[#fffcf5] hover:border-[#b7af9e]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleFocusSchoolOnMap(s)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${badgeCls}`}
                          >
                            {s.jenjang}
                          </span>
                          <span
                            className={`text-[10px] font-semibold ${
                              isPinned ? 'text-[#224733]' : 'text-[#b45309]'
                            }`}
                          >
                            {isPinned ? '● Terpetakan' : '○ Belum ada pin'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-bold text-[#1e2230] truncate">
                          {s.namaSekolah}
                        </p>
                        <p className="text-[11px] text-[#5c554b] truncate">
                          {s.kecamatan
                            ? `${s.kecamatan}${s.kabupaten ? `, ${s.kabupaten}` : ''}`
                            : s.alamat || `${countTeachers} guru terdaftar`}
                        </p>
                      </button>
                    </div>

                    <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleFocusSchoolOnMap(s)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#cfc8b8] bg-[#faf6ed] px-2 py-1 text-[11px] font-semibold text-[#1e2230] hover:bg-[#efe8da]"
                      >
                        <MapPin className="h-3 w-3 text-[#e8634a]" />
                        {isPinned ? 'Fokus Peta' : 'Lihat'}
                      </button>
                      {canEditMap && (
                        <button
                          type="button"
                          onClick={() => {
                            setPinMode({ kind: 'pin_school', schoolId: s.id });
                            setStatusMessage(
                              `Mode Pasang Pin aktif untuk "${s.namaSekolah}". Klik titik sekolah di Google Map.`,
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#e3c794] bg-[#fef7e6] px-2 py-1 text-[11px] font-semibold text-[#7c4d0f] hover:bg-[#f9eccd]"
                        >
                          <Crosshair className="h-3 w-3" />
                          {isPinned ? 'Ubah Pin' : 'Pasang Pin'}
                        </button>
                      )}
                      {isPinned && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSchool(s.id);
                            onClose();
                            onFocusBuildingIn3D(s.id, 'b-ruang-guru');
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-[#385747] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#2c4639]"
                        >
                          <Compass className="h-3 w-3" />
                          Kampus 3D
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {discoveredPlaces.length > 0 && (
                <div className="pt-2 border-t border-[#e5dfd2] space-y-2">
                  <p className="text-[11px] font-bold text-[#92400e]">
                    Hasil Pencarian Sekolah Google Maps ({discoveredPlaces.length})
                  </p>
                  {discoveredPlaces.map((dp) => (
                    <div
                      key={dp.id}
                      className="rounded-lg border border-[#f5d08a] bg-[#fffbeb] p-2 space-y-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDiscoveredId(dp.id);
                          map?.panTo({ lat: dp.lat, lng: dp.lng });
                          map?.setZoom(17);
                        }}
                        className="text-left w-full"
                      >
                        <p className="text-xs font-bold text-[#1e2230]">
                          {dp.name}
                        </p>
                        <p className="text-[11px] text-[#5c554b] leading-snug">
                          {dp.address}
                        </p>
                      </button>
                      {canEditMap && activeSchool && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateSchoolLocation(activeSchool.id, {
                                lat: dp.lat,
                                lng: dp.lng,
                                alamat: dp.address,
                                kecamatan: dp.kecamatan || districtLabel,
                                kabupaten: dp.kabupaten,
                                placeId: dp.id,
                              });
                              setFocusedSchoolId(activeSchool.id);
                              setSelectedSchoolInfoId(activeSchool.id);
                              setStatusMessage(
                                `${activeSchool.namaSekolah} ditautkan ke ${dp.name}.`,
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded bg-[#385747] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#2c4639]"
                          >
                            <Check className="h-3 w-3" />
                            Tautkan ke Sekolah Aktif
                          </button>
                          {onAddDiscoveredSchool && (
                            <button
                              type="button"
                              onClick={() => {
                                const newSchool: SchoolInstance = {
                                  id: `school-${Date.now()}`,
                                  namaSekolah: dp.name,
                                  npsn: '',
                                  jenjang: inferJenjangFromName(dp.name),
                                  kecamatan: dp.kecamatan || districtLabel,
                                  kabupaten: dp.kabupaten,
                                  alamat: dp.address,
                                  lat: dp.lat,
                                  lng: dp.lng,
                                  placeId: dp.id,
                                  ...(pendingSlotId ? { dioramaSlotId: pendingSlotId } : {}),
                                  workStart: '06:30',
                                  workEnd: '16:00',
                                  showTeachersAfterHours: true,
                                  studentCount: 24,
                                  uniformTeacher: 'auto',
                                  uniformPjok: 'pjok',
                                };
                                onAddDiscoveredSchool(newSchool);
                                onClearPendingSlot?.();
                                setFocusedSchoolId(newSchool.id);
                                setSelectedSchoolInfoId(newSchool.id);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#cfc8b8] bg-white px-2 py-1 text-[10px] font-semibold text-[#1e2230] hover:bg-[#f3efe6]"
                            >
                              <Plus className="h-3 w-3" />
                              {pendingSlotId ? 'Tempatkan ke Blok' : 'Buat Instansi'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {sidebarTab === 'buildings' && (
            <div className="space-y-2">
              <div className="rounded-lg border border-[#e5dfd2] bg-white p-2 text-[11px] text-[#4c453c]">
                <span className="font-bold text-[#1e2230]">
                  {focusedSchool?.namaSekolah}
                </span>
                {typeof focusedSchool?.lat === 'number' ? (
                  <p className="mt-0.5 text-[#385747]">
                    Klik nama bangunan untuk melihat posisinya di peta satelit atau masuk ke ruang 3D.
                  </p>
                ) : (
                  <p className="mt-0.5 text-[#b45309]">
                    Sekolah ini belum dipasangi pin di peta kecamatan.
                  </p>
                )}
              </div>

              {mappableBuildings.map((b) => {
                const teachersInB = focusedSchoolTeachers.filter(
                  (t) => t.buildingId === b.id,
                );
                const hasCustomPin =
                  typeof b.lat === 'number' && typeof b.lng === 'number';
                return (
                  <div
                    key={b.id}
                    className={`rounded-lg border p-2 transition-colors ${
                      selectedBuildingInfoId === b.id
                        ? 'border-[#e8634a] bg-[#fff5f2]'
                        : 'border-[#ded8ca] bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleFocusBuildingOnMap(b)}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-xs font-bold text-[#1e2230] truncate">
                          {b.label}
                        </p>
                        <p className="text-[10px] text-[#5c554b]">
                          {teachersInB.length > 0
                            ? teachersInB.map((t) => t.name.split(',')[0]).join(', ')
                            : hasCustomPin
                              ? 'Pin atap disesuaikan'
                              : 'Posisi otomatis dari denah kampus'}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleFocusBuildingOnMap(b)}
                          className="rounded border border-[#cfc8b8] bg-[#faf6ed] px-2 py-1 text-[10px] font-semibold text-[#1e2230] hover:bg-[#efe8da]"
                        >
                          Peta
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (focusedSchool) {
                              onClose();
                              onFocusBuildingIn3D(
                                focusedSchool.id,
                                b.id,
                                teachersInB[0]?.id,
                              );
                            }
                          }}
                          className="rounded bg-[#385747] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#2c4639]"
                        >
                          3D
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {sidebarTab === 'teachers' && (
            <div className="space-y-2">
              {focusedSchoolTeachers.map((t) => {
                const b = campusItems.find((c) => c.id === t.buildingId);
                return (
                  <div
                    key={t.id}
                    className="rounded-lg border border-[#ded8ca] bg-white p-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#1e2230] truncate">
                        {t.name}
                      </p>
                      <p className="text-[10px] text-[#5c554b] truncate">
                        {t.subject} · Bangunan: {b?.label || 'Ruang Guru'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {b && (
                        <button
                          type="button"
                          onClick={() => handleFocusBuildingOnMap(b)}
                          className="rounded border border-[#cfc8b8] bg-[#faf6ed] px-2 py-1 text-[10px] font-semibold text-[#1e2230] hover:bg-[#efe8da]"
                        >
                          Lihat Peta
                        </button>
                      )}
                      {focusedSchool && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onFocusBuildingIn3D(
                              focusedSchool.id,
                              t.buildingId,
                              t.id,
                            );
                          }}
                          className="rounded bg-[#385747] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#2c4639]"
                        >
                          3D
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Google Map Canvas */}
      <div className="relative flex-1 h-full min-h-[420px] bg-[#ece8de]">
        {loadingStatus === APILoadingStatus.LOADING && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#faf7f0]/80 text-xs font-semibold text-[#385747]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Memuat Peta Kecamatan Google Maps...
          </div>
        )}
        {(loadingStatus === APILoadingStatus.FAILED ||
          loadingStatus === APILoadingStatus.AUTH_FAILURE) && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-6 text-center bg-[#fffcf5]">
            <div className="max-w-md rounded-xl border border-[#ebd0ca] bg-[#fdeee9] p-4 text-xs text-[#8b3a2b] space-y-1.5">
              <p className="font-bold">Google Maps gagal dimuat</p>
              <p>
                Periksa koneksi internet atau konfigurasi kunci API Google Maps Platform pada aplikasi ini.
              </p>
            </div>
          </div>
        )}

        {/* Map Overlay Controls */}
        <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setMapTypeId((prev) =>
                  prev === 'hybrid' ? 'roadmap' : 'hybrid',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-[#fffcf5]/95 px-2.5 py-1.5 text-xs font-semibold text-[#1e2230] shadow hover:bg-white"
            >
              <Layers className="h-3.5 w-3.5 text-[#385747]" />
              {mapTypeId === 'hybrid' ? 'Mode Satelit' : 'Mode Peta Jalan'}
            </button>

            {pinnedSchools.length > 0 && map && (
              <button
                type="button"
                onClick={() => {
                  const bounds = new google.maps.LatLngBounds();
                  for (const s of pinnedSchools) {
                    if (typeof s.lat === 'number' && typeof s.lng === 'number') {
                      bounds.extend({ lat: s.lat, lng: s.lng });
                    }
                  }
                  if (pinnedSchools.length === 1 && pinnedSchools[0].lat !== undefined && pinnedSchools[0].lng !== undefined) {
                    map.panTo({
                      lat: pinnedSchools[0].lat,
                      lng: pinnedSchools[0].lng,
                    });
                    map.setZoom(16);
                  } else {
                    map.fitBounds(bounds, 60);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfc8b8] bg-[#fffcf5]/95 px-2.5 py-1.5 text-xs font-semibold text-[#1e2230] shadow hover:bg-white"
              >
                <School className="h-3.5 w-3.5 text-[#e8634a]" />
                Semua Sekolah ({pinnedSchools.length})
              </button>
            )}

            {activeSchool &&
              typeof activeSchool.lat === 'number' &&
              typeof activeSchool.lng === 'number' && (
                <button
                  type="button"
                  onClick={() => void handleComputeRouteToSchool(activeSchool)}
                  disabled={routeBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#bfdbfe] bg-[#eff6ff]/95 px-2.5 py-1.5 text-xs font-semibold text-[#1d4ed8] shadow hover:bg-white disabled:opacity-50"
                >
                  {routeBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Navigation className="h-3.5 w-3.5" />
                  )}
                  Rute dari Lokasi Saya
                </button>
              )}
          </div>

          {pinMode.kind !== 'idle' && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-[#e8634a] bg-[#fff5f2] px-3 py-1.5 text-xs font-bold text-[#9f3320] shadow">
              <Crosshair className="h-3.5 w-3.5 animate-pulse" />
              <span>
                {pinMode.kind === 'pin_school'
                  ? 'Klik titik lokasi sekolah di peta'
                  : `Klik posisi atap "${pinMode.label}" di peta`}
              </span>
              <button
                type="button"
                onClick={() => setPinMode({ kind: 'idle' })}
                className="rounded bg-white px-1.5 py-0.5 text-[10px] border border-[#e8634a]"
              >
                Batal
              </button>
            </div>
          )}
        </div>

        {/* Bottom Status / Route / Error Toasts */}
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-col items-start gap-1.5">
          {routeSummary && (
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-lg border border-[#93c5fd] bg-[#eff6ff] px-3 py-2 text-xs text-[#1e3a8a] shadow">
              <RouteIcon className="h-4 w-4 shrink-0" />
              <span>
                Rute ke <strong>{routeSummary.schoolName}</strong>:{' '}
                <strong>{routeSummary.distanceKm} km</strong> (~
                {routeSummary.durationMinutes} menit berkendara)
              </span>
              <button
                type="button"
                onClick={clearRoute}
                className="rounded p-0.5 hover:bg-[#dbeafe]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-[#ebd0ca] bg-[#fdeee9] px-3 py-2 text-xs font-medium text-[#8b3a2b] shadow">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="rounded p-0.5 hover:bg-[#f9dcd3]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {statusMessage && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-[#cfc8b8] bg-[#fffcf5]/95 px-3 py-2 text-xs font-medium text-[#1e2230] shadow max-w-xl">
              <MapPin className="h-3.5 w-3.5 text-[#385747] shrink-0" />
              <span>{statusMessage}</span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="rounded p-0.5 hover:bg-[#f3efe6]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <Map
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={initialCenter}
          defaultZoom={initialZoom}
          mapTypeId={mapTypeId}
          gestureHandling="greedy"
          streetViewControl={true}
          fullscreenControl={false}
          mapTypeControl={false}
          onClick={handleMapClick}
          style={{ width: '100%', height: '100%' }}
        >
          {/* School Markers in District */}
          {pinnedSchools.map((s) => {
            const countTeachers = teachers.filter(
              (t) => !t.schoolId || t.schoolId === s.id,
            ).length;
            return (
              <SchoolMapMarker
                key={s.id}
                school={s}
                isActive={s.id === activeSchool?.id}
                isSelected={selectedSchoolInfoId === s.id}
                teacherCount={countTeachers}
                onSelect={() => {
                  setFocusedSchoolId(s.id);
                  setSelectedBuildingInfoId(null);
                  setSelectedSchoolInfoId(s.id);
                  onSelectSchool(s.id);
                }}
                onCloseInfo={() => setSelectedSchoolInfoId(null)}
                onShowBuildings={() => {
                  setShowBuildingsLayer(true);
                  setSidebarTab('buildings');
                  setSelectedSchoolInfoId(null);
                  if (typeof s.lat === 'number' && typeof s.lng === 'number') {
                    map?.panTo({ lat: s.lat, lng: s.lng });
                    map?.setZoom(19);
                  }
                }}
                onEnter3D={() => {
                  onSelectSchool(s.id);
                  onClose();
                  onFocusBuildingIn3D(s.id, 'b-ruang-guru');
                }}
                onRequestRoute={() => void handleComputeRouteToSchool(s)}
                onRepinSchool={
                  canEditMap
                    ? () => {
                        setSelectedSchoolInfoId(null);
                        setPinMode({ kind: 'pin_school', schoolId: s.id });
                      }
                    : undefined
                }
              />
            );
          })}

          {/* Building Markers for Focused School */}
          {showBuildingsLayer &&
            focusedSchool &&
            typeof focusedSchool.lat === 'number' &&
            typeof focusedSchool.lng === 'number' &&
            mappableBuildings.map((b) => {
              const pos = buildingPositions[b.id];
              if (!pos) return null;
              const teachersHere = focusedSchoolTeachers.filter(
                (t) => t.buildingId === b.id,
              );
              return (
                <BuildingMapMarker
                  key={b.id}
                  school={focusedSchool}
                  item={b}
                  position={pos}
                  teachersHere={teachersHere}
                  isSelected={selectedBuildingInfoId === b.id}
                  canEdit={canEditMap}
                  onSelect={() => {
                    setSelectedSchoolInfoId(null);
                    setSelectedBuildingInfoId(b.id);
                  }}
                  onCloseInfo={() => setSelectedBuildingInfoId(null)}
                  onEnterBuilding3D={(teacherId) => {
                    onClose();
                    onFocusBuildingIn3D(focusedSchool.id, b.id, teacherId);
                  }}
                  onMoveBuildingPin={() => {
                    setSelectedBuildingInfoId(null);
                    setPinMode({
                      kind: 'pin_building',
                      schoolId: focusedSchool.id,
                      buildingId: b.id,
                      label: b.label,
                    });
                  }}
                />
              );
            })}

          {/* Discovered Places from District Search */}
          {discoveredPlaces.map((dp) => (
            <DiscoveredPlaceMarker
              key={dp.id}
              place={dp}
              isSelected={selectedDiscoveredId === dp.id}
              canEdit={canEditMap}
              activeSchoolName={activeSchool?.namaSekolah || 'Sekolah Aktif'}
              onSelect={() => setSelectedDiscoveredId(dp.id)}
              onCloseInfo={() => setSelectedDiscoveredId(null)}
              onLinkToActiveSchool={() => {
                if (!activeSchool) return;
                onUpdateSchoolLocation(activeSchool.id, {
                  lat: dp.lat,
                  lng: dp.lng,
                  alamat: dp.address,
                  kecamatan: dp.kecamatan || districtLabel,
                  kabupaten: dp.kabupaten,
                  placeId: dp.id,
                });
                setSelectedDiscoveredId(null);
                setFocusedSchoolId(activeSchool.id);
                setSelectedSchoolInfoId(activeSchool.id);
              }}
              onAddNewSchool={
                onAddDiscoveredSchool
                  ? () => {
                      const newSchool: SchoolInstance = {
                        id: `school-${Date.now()}`,
                        namaSekolah: dp.name,
                        npsn: '',
                        jenjang: inferJenjangFromName(dp.name),
                        kecamatan: dp.kecamatan || districtLabel,
                        kabupaten: dp.kabupaten,
                        alamat: dp.address,
                        lat: dp.lat,
                        lng: dp.lng,
                        placeId: dp.id,
                        ...(pendingSlotId ? { dioramaSlotId: pendingSlotId } : {}),
                        workStart: '06:30',
                        workEnd: '16:00',
                        showTeachersAfterHours: true,
                        studentCount: 24,
                        uniformTeacher: 'auto',
                        uniformPjok: 'pjok',
                      };
                      onAddDiscoveredSchool(newSchool);
                      onClearPendingSlot?.();
                      setSelectedDiscoveredId(null);
                      setFocusedSchoolId(newSchool.id);
                      setSelectedSchoolInfoId(newSchool.id);
                    }
                  : undefined
              }
            />
          ))}
        </Map>
      </div>
    </div>
  );
}

export function DistrictMapModal(props: DistrictMapModalProps) {
  const [viewMode, setViewMode] = useState<'diorama' | 'google'>('diorama');
  const [pendingSlotId, setPendingSlotId] = useState<string | null>(null);

  if (!props.open) return null;

  const activeSchool =
    props.schools.find((s) => s.id === props.activeSchoolId) || props.schools[0];
  const kecamatanTitle = activeSchool?.kecamatan
    ? activeSchool.kecamatan.toUpperCase()
    : 'KECAMATAN';
  const pendingSlot = pendingSlotId
    ? DISTRICT_SCHOOL_SLOTS.find((sl) => sl.id === pendingSlotId) || null
    : null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#1e2230]/65 p-2 sm:p-4">
      <div className="flex h-[93vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border-2 border-[#d4cec0] bg-[#fffcf5] shadow-2xl">
        {/* Header with Lego-accented Kecamatan Title & Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5dfd2] bg-[#faf6ed] px-4 py-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {/* Subtle 2x2 Brick Corner Accent */}
            <div
              aria-hidden="true"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#dc2626] p-1.5 shadow-xs shrink-0"
            >
              <span className="h-2 w-2 rounded-full bg-[#f87171] ring-1 ring-[#991b1b]/50" />
              <span className="h-2 w-2 rounded-full bg-[#f87171] ring-1 ring-[#991b1b]/50" />
              <span className="h-2 w-2 rounded-full bg-[#f87171] ring-1 ring-[#991b1b]/50" />
              <span className="h-2 w-2 rounded-full bg-[#f87171] ring-1 ring-[#991b1b]/50" />
            </div>

            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-extrabold tracking-tight text-[#1e2230] truncate">
                PETA SEKOLAH {kecamatanTitle} · {props.schools.length} INSTANSI TERDAFTAR
              </h2>
              <p className="text-[11px] text-[#5c554b] truncate">
                {viewMode === 'diorama'
                  ? 'Peta interaktif jalan raya, bunderan, simpangan, jembatan & kavling blok sekolah. Klik blok kosong untuk menambah sekolah atau klik gedung untuk masuk kampus.'
                  : pendingSlot
                    ? `Mode Satelit Google Maps — pilih sekolah untuk ditempatkan ke ${pendingSlot.code} (${pendingSlot.zone}).`
                    : 'Mode Satelit Google Maps — cari kecamatan, pasang pin atap bangunan, dan hitung rute.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center rounded-lg border border-[#cfc8b8] bg-[#f0ebe0] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setPendingSlotId(null);
                  setViewMode('diorama');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                  viewMode === 'diorama'
                    ? 'bg-[#385747] text-white shadow-xs'
                    : 'text-[#5c554b] hover:text-[#1e2230]'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>Diorama 3D Kecamatan</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('google')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                  viewMode === 'google'
                    ? 'bg-[#385747] text-white shadow-xs'
                    : 'text-[#5c554b] hover:text-[#1e2230]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Google Maps Satelit</span>
              </button>
            </div>

            <button
              type="button"
              onClick={props.onClose}
              aria-label="Tutup Peta Kecamatan"
              className="rounded-lg border border-[#cfc8b8] bg-white p-1.5 text-[#5c554b] hover:bg-[#f3efe6] hover:text-[#1e2230]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {viewMode === 'diorama' ? (
          <KecamatanDiorama3D
            schools={props.schools}
            activeSchoolId={props.activeSchoolId}
            campusItems={props.campusItems}
            teachers={props.teachers}
            canEditMap={props.canEditMap}
            clockHour={props.clockHour}
            timeMode={props.timeMode}
            onChangeTimeMode={props.onChangeTimeMode}
            onSelectSchool={props.onSelectSchool}
            onEnterSchool3D={(schoolId, buildingId) => {
              props.onSelectSchool(schoolId);
              props.onClose();
              props.onFocusBuildingIn3D(schoolId, buildingId || 'b-ruang-guru');
            }}
            onSwitchToGoogleMaps={(schoolId, targetSlotId) => {
              if (schoolId) props.onSelectSchool(schoolId);
              setPendingSlotId(targetSlotId || null);
              setViewMode('google');
            }}
            onAssignSchoolSlot={(schoolId, slotId) => {
              props.onUpdateSchoolLocation(schoolId, { dioramaSlotId: slotId });
            }}
            onSwapSchoolSlots={props.onSwapSchoolSlots}
            onAddSchoolToBlock={props.onAddDiscoveredSchool}
          />
        ) : !MAPS_API_KEY ? (
          <div className="flex flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-md rounded-xl border border-[#e3c794] bg-[#fef7e6] p-4 text-xs text-[#7c4d0f] space-y-1.5">
              <p className="font-bold">Kunci Google Maps Belum Tersedia</p>
              <p>
                Tambahkan secret <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> agar peta satelit Google Maps dapat dimuat.
              </p>
            </div>
          </div>
        ) : (
          <APIProvider
            apiKey={MAPS_API_KEY}
            language="id"
            region="ID"
            libraries={['places', 'marker', 'routes']}
          >
            <DistrictMapInner
              {...props}
              selectedJenjang="ALL"
              pendingSlotId={pendingSlotId}
              onClearPendingSlot={() => {
                setPendingSlotId(null);
                setViewMode('diorama');
              }}
            />
          </APIProvider>
        )}
      </div>
    </div>
  );
}
