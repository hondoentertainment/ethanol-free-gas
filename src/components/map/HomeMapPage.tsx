"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MapView } from "@/components/map/MapView";
import { MapLegend } from "@/components/map/MapLegend";
import { StationListDrawer } from "@/components/map/StationListDrawer";
import { ClassificationFilterChips } from "@/components/search/ClassificationFilterChips";
import { FuelPlanPanel } from "@/components/route/FuelPlanPanel";
import { RouteSearchPanel } from "@/components/search/RouteSearchPanel";
import {
  SearchBar,
  type GeocodeSuggestion,
  type SearchFilters,
} from "@/components/search/SearchBar";
import { StationBottomSheet } from "@/components/station/StationBottomSheet";
import { VerifyStationNudge } from "@/components/map/VerifyStationNudge";
import { useProfile } from "@/hooks/useProfile";
import { useSavedStations } from "@/hooks/useSavedStations";
import { decodeStations } from "@/lib/data/compact-stations";
import {
  filterStations,
  NEARBY_RADIUS_MILES,
  type SearchPlace,
} from "@/lib/map/filter-stations";
import { cacheStations, getCachedStations } from "@/lib/offline/station-cache";
import {
  cacheMapViewport,
  getCachedMapViewport,
  type MapViewport,
} from "@/lib/offline/map-viewport-cache";
import { saveRoute } from "@/lib/offline/saved-routes";
import { savedStationMatcher } from "@/lib/offline/saved-stations";
import { planFuelStops, routeMiles } from "@/lib/route/plan-stops";
import type { StationWithMeta } from "@/lib/types/station";
import {
  buildRouteShareUrl,
  parseRouteParams,
  type RouteEndpoints,
} from "@/lib/utils/route-share";
import { hasOctane } from "@/lib/utils/octane";
import { relativeTime } from "@/lib/utils/relative-time";

const EMPTY_FILTERS: SearchFilters = {
  q: "",
  city: "",
  state: "",
  classification: "",
  minOctane: 0,
};

const DEFAULT_RANGE_MILES = 200;

type LatLng = { lat: number; lng: number };
type DataSource = "supabase" | "pure-gas" | "demo" | "cache";

const sameRoute = (a: RouteEndpoints | null, b: RouteEndpoints) =>
  a?.origin.lat === b.origin.lat &&
  a?.origin.lng === b.origin.lng &&
  a?.dest.lat === b.dest.lat &&
  a?.dest.lng === b.dest.lng;

export function HomeMapPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { verificationCount } = useProfile();
  const [allStations, setAllStations] = useState<StationWithMeta[]>([]);
  const [filters, setFilters] = useState<SearchFilters>(EMPTY_FILTERS);
  const [place, setPlace] = useState<SearchPlace | null>(null);
  const [selectedStation, setSelectedStation] = useState<StationWithMeta | null>(
    null
  );
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [flyTo, setFlyTo] = useState<LatLng | null>(null);
  const [routePolyline, setRoutePolyline] = useState<LatLng[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<DataSource | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [routeMode, setRouteMode] = useState(false);
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const savedStations = useSavedStations();
  const [savedOnly, setSavedOnly] = useState(false);
  const [rangeMiles, setRangeMiles] = useState(DEFAULT_RANGE_MILES);
  const [onlyStops, setOnlyStops] = useState(false);
  const [hideInactive, setHideInactive] = useState(true);
  const [listOpen, setListOpen] = useState(false);
  const [cachedViewport] = useState<MapViewport | null>(() =>
    getCachedMapViewport()
  );
  const [fitMap, setFitMap] = useState(!cachedViewport);
  const [routeEndpoints, setRouteEndpoints] = useState<RouteEndpoints | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [routeSaved, setRouteSaved] = useState(false);
  // Monotonic token so only the most recent load may update the map.
  const loadSeqRef = useRef(0);
  const initialLoadDoneRef = useRef(false);
  const loadedRouteRef = useRef<RouteEndpoints | null>(null);

  /** Frames whatever is now shown, replacing any earlier jump to a place. */
  const fitToResults = useCallback(() => {
    setFlyTo(null);
    setFitMap(true);
  }, []);

  const handleViewportChange = useCallback((view: MapViewport) => {
    cacheMapViewport(view);
  }, []);

  const handleMapSelect = useCallback((station: StationWithMeta) => {
    setSelectedStation(station);
    setListOpen(false);
  }, []);

  const mapInitialView = cachedViewport
    ? {
        latitude: cachedViewport.lat,
        longitude: cachedViewport.lng,
        zoom: cachedViewport.zoom,
      }
    : undefined;

  const syncRouteUrl = useCallback(
    (endpoints: RouteEndpoints) => {
      const url = new URL(buildRouteShareUrl(endpoints, window.location.origin));
      if (filters.classification) {
        url.searchParams.set("classification", filters.classification);
      }
      router.replace(`/${url.search}`, { scroll: false });
    },
    [filters.classification, router]
  );

  const routeStations = useMemo(
    () =>
      filters.minOctane
        ? allStations.filter((s) => hasOctane(s.fuel_type, filters.minOctane))
        : allStations,
    [allStations, filters.minOctane]
  );

  const fuelPlan = useMemo(
    () =>
      routeMode && routePolyline
        ? planFuelStops(routeStations, routeMiles(routePolyline), rangeMiles)
        : null,
    [routeMode, routePolyline, routeStations, rangeMiles]
  );

  const displayStations = useMemo(() => {
    if (routeMode) {
      return onlyStops && fuelPlan?.stops.length
        ? fuelPlan.stops.map((stop) => stop.station)
        : routeStations;
    }
    const pool = savedOnly
      ? allStations.filter(savedStationMatcher(savedStations))
      : allStations;
    return filterStations(pool, {
      filters,
      place,
      userLocation,
      nearbyOnly,
      hideInactive,
    });
  }, [
    allStations,
    filters,
    place,
    nearbyOnly,
    hideInactive,
    userLocation,
    routeMode,
    routeStations,
    fuelPlan,
    onlyStops,
    savedOnly,
    savedStations,
  ]);

  /** Loads the full station list, showing the saved copy until it arrives. */
  const loadStations = useCallback(async (options?: { fit?: boolean }) => {
    const seq = ++loadSeqRef.current;
    const isStale = () => seq !== loadSeqRef.current;
    let settled = false;

    setLoading(true);
    setError(null);

    const cachedPromise = getCachedStations().then((cached) => {
      if (cached && !settled && !isStale()) {
        setAllStations(cached.stations);
        setDataSource("cache");
      }
      return cached;
    });

    try {
      const response = await fetch("/api/stations?all=true&format=compact");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to load stations");
      const stations = decodeStations(data.compact);
      settled = true;
      if (isStale()) return;

      setAllStations(stations);
      setDataSource(data.source);
      setUpdatedAt(data.updated_at ?? null);
      void cacheStations(stations);
    } catch {
      const cached = await cachedPromise;
      if (isStale()) return;
      const reason = navigator.onLine
        ? "Couldn't reach the station service."
        : "You're offline.";
      setError(
        cached
          ? `${reason} Showing stations saved ${relativeTime(
              new Date(cached.savedAt).toISOString()
            )}.`
          : `${reason} No stations are saved on this device yet.`
      );
    } finally {
      if (!isStale()) {
        setLoading(false);
        if (options?.fit) fitToResults();
      }
    }
  }, [fitToResults]);

  useEffect(() => {
    if (!fitMap || allStations.length === 0) return;
    const timer = window.setTimeout(() => setFitMap(false), 2500);
    return () => window.clearTimeout(timer);
  }, [fitMap, allStations]);

  useEffect(() => {
    const state = searchParams.get("state");
    const city = searchParams.get("city");
    const classification = searchParams.get("classification");
    if (!state && !city && !classification) return;
    setFilters((prev) => ({
      ...prev,
      state: state?.toUpperCase() ?? prev.state,
      city: city ?? prev.city,
      classification:
        classification === "car" || classification === "boat" || classification === "dual"
          ? classification
          : prev.classification,
    }));
    setNearbyOnly(false);
    fitToResults();
  }, [searchParams, fitToResults]);

  const showRoute = useCallback(
    (
      stations: StationWithMeta[],
      route: LatLng[],
      endpoints: RouteEndpoints,
      source: DataSource
    ) => {
      ++loadSeqRef.current; // a list still loading must not replace the route
      loadedRouteRef.current = endpoints;
      setAllStations(stations);
      setRoutePolyline(route);
      setRouteMode(true);
      setRouteEndpoints(endpoints);
      setNearbyOnly(false);
      setSavedOnly(false);
      setOnlyStops(false);
      setDataSource(source);
      setError(null);
      setLoading(false);
      setListOpen(false);
      setPlace(null);
      setFilters((prev) => ({ ...prev, q: "", city: "", state: "" }));
      fitToResults();
    },
    [fitToResults]
  );

  // A shared route link: load that route instead of the full list.
  useEffect(() => {
    const endpoints = parseRouteParams(searchParams);
    if (!endpoints || sameRoute(loadedRouteRef.current, endpoints)) return;

    let cancelled = false;
    async function loadSharedRoute(endpoints: RouteEndpoints) {
      setLoading(true);
      const params = new URLSearchParams({
        origin_lat: String(endpoints.origin.lat),
        origin_lng: String(endpoints.origin.lng),
        dest_lat: String(endpoints.dest.lat),
        dest_lng: String(endpoints.dest.lng),
        corridor: "5",
      });
      const classification = searchParams.get("classification");
      if (classification) params.set("classification", classification);

      try {
        const response = await fetch(`/api/route/stations?${params.toString()}`);
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok) throw new Error(data.error);
        showRoute(data.stations, data.route, endpoints, data.source);
      } catch {
        if (cancelled) return;
        initialLoadDoneRef.current = true;
        await loadStations({ fit: true });
        if (!cancelled) {
          setError("That shared route couldn't be loaded. Showing all stations.");
        }
      }
    }

    void loadSharedRoute(endpoints);
    return () => {
      cancelled = true;
    };
  }, [searchParams, loadStations, showRoute]);

  useEffect(() => {
    if (parseRouteParams(searchParams)) return;
    if (initialLoadDoneRef.current) return;
    initialLoadDoneRef.current = true;
    void loadStations();

    // Locate the user for distance sorting and the blue dot.
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) =>
        setUserLocation({ lat: coords.latitude, lng: coords.longitude }),
      () => {},
      { timeout: 8000, maximumAge: 120000 }
    );
  }, [loadStations, searchParams]);

  function handleUseLocation() {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported in this browser");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const loc = { lat: coords.latitude, lng: coords.longitude };
        setUserLocation(loc);
        setPlace(null);
        setFilters((prev) => ({ ...prev, q: "", city: "", state: "" }));
        setFlyTo(loc);
        setNearbyOnly(true);
        setFitMap(false);
        setError(null);
      },
      () => setError("Unable to access your location")
    );
  }

  function handleSelectLocation(suggestion: GeocodeSuggestion) {
    const { lat, lng, label } = suggestion;
    setPlace({ lat, lng, label });
    // The place decides the area, so text filters would only hide its results.
    setFilters({ ...filters, q: label, city: "", state: "" });
    setNearbyOnly(false);
    setFlyTo({ lat, lng });
    setFitMap(false);
  }

  function handleFiltersChange(next: SearchFilters) {
    if (next.q !== filters.q) setPlace(null);
    setFilters(next);
    fitToResults();
  }

  function clearRoute() {
    if (!routeMode) return;
    initialLoadDoneRef.current = true;
    loadedRouteRef.current = null;
    setRoutePolyline(null);
    setRouteMode(false);
    setRouteEndpoints(null);
    router.replace("/", { scroll: false });
    void loadStations({ fit: true });
  }

  function clearFilters() {
    setFilters(EMPTY_FILTERS);
    setPlace(null);
    setNearbyOnly(false);
    setSavedOnly(false);
    fitToResults();
  }

  const hasActiveFilters =
    Boolean(
      filters.q ||
        filters.city ||
        filters.state ||
        filters.classification ||
        filters.minOctane
    ) ||
    nearbyOnly ||
    savedOnly;

  async function copyRouteLink() {
    if (!routeEndpoints) return;
    const url = buildRouteShareUrl(routeEndpoints, window.location.origin);
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setError("Could not copy link");
    }
  }

  function saveCurrentRoute() {
    if (!routeEndpoints) return;
    saveRoute(routeEndpoints, routeEndpoints.label ?? "Saved route");
    setRouteSaved(true);
    setTimeout(() => setRouteSaved(false), 2000);
  }

  const listTitle = routeMode
    ? "Stations along route"
    : savedOnly
      ? "Saved stations"
    : place
      ? `Within ${NEARBY_RADIUS_MILES} miles of ${place.label.split(",")[0]}`
      : nearbyOnly
        ? `Within ${NEARBY_RADIUS_MILES} miles`
        : "All E0 stations";

  return (
    <div className="relative h-[calc(100dvh-3.5rem)] min-h-0 w-full">
      {/* isolate: keeps Leaflet's z-index 1000 controls below the panels */}
      <div className="absolute inset-0 isolate">
        <MapView
          stations={displayStations}
          selectedId={selectedStation?.id ?? null}
          userLocation={userLocation}
          routePolyline={routePolyline}
          fitToStations={fitMap}
          flyTo={flyTo}
          initialViewState={mapInitialView}
          onSelectStation={handleMapSelect}
          onViewportChange={handleViewportChange}
        />
      </div>

      <div className="absolute inset-x-0 top-0 z-20 mx-auto max-w-lg px-3 pt-3 pointer-events-none">
        <div className="pointer-events-auto space-y-2">
          <SearchBar
            filters={filters}
            onChange={handleFiltersChange}
            onSearch={fitToResults}
            onUseLocation={handleUseLocation}
            onSelectLocation={handleSelectLocation}
            matchCount={displayStations.length}
            stations={allStations}
            loading={loading}
            classificationChips={
              <ClassificationFilterChips
                value={filters.classification}
                onChange={(classification) =>
                  handleFiltersChange({ ...filters, classification })
                }
              />
            }
            routeSearch={
              <RouteSearchPanel
                classification={filters.classification}
                loading={loading}
                onResults={(stations, route, endpoints, source) => {
                  showRoute(stations, route, endpoints, source as DataSource);
                  syncRouteUrl(endpoints);
                }}
                onClear={clearRoute}
              />
            }
          />
          <VerifyStationNudge
            stations={allStations}
            userLocation={userLocation}
            verificationCount={verificationCount}
          />
        </div>
      </div>

      {loading && (
        <div className="pointer-events-none absolute inset-x-0 top-[6.5rem] z-20 flex justify-center">
          <span
            className="inline-flex items-center gap-2 rounded-full bg-zinc-900/85 px-3 py-1.5 text-xs font-medium text-white shadow-lg animate-fade-in"
            role="status"
            aria-live="polite"
          >
            <span
              className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
            Updating stations…
          </span>
        </div>
      )}

      <div className="absolute bottom-4 left-3 z-20">
        <MapLegend />
      </div>

      <div className="absolute bottom-4 right-3 z-20 flex flex-col items-end gap-2 safe-bottom">
        {fuelPlan && (
          <button
            type="button"
            onClick={() => {
              setSelectedStation(null);
              setListOpen(true);
            }}
            className="rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-sky-800 shadow-lg ring-1 ring-sky-200 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            Plan fill-ups
          </button>
        )}
        {!routeMode && (
          <div className="flex flex-col gap-1.5 rounded-2xl bg-white/95 p-1.5 shadow-lg ring-1 ring-zinc-200 backdrop-blur-sm">
            <button
              type="button"
              aria-pressed={nearbyOnly}
              onClick={() => {
                if (!nearbyOnly && !userLocation) {
                  handleUseLocation();
                  return;
                }
                setNearbyOnly((v) => !v);
                if (place) {
                  // Its label is not text to match stations against.
                  setPlace(null);
                  setFilters((prev) => ({ ...prev, q: "" }));
                }
                fitToResults();
              }}
              className={`rounded-xl px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                nearbyOnly
                  ? "bg-sky-600 text-white hover:bg-sky-700"
                  : "text-zinc-800 hover:bg-zinc-100"
              }`}
            >
              {nearbyOnly ? "Nearby only" : "Filter nearby"}
            </button>
            <button
              type="button"
              aria-pressed={!hideInactive}
              onClick={() => {
                setHideInactive((v) => !v);
                fitToResults();
              }}
              className={`rounded-xl px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                hideInactive
                  ? "text-zinc-800 hover:bg-zinc-100"
                  : "bg-zinc-700 text-white hover:bg-zinc-800"
              }`}
            >
              {hideInactive ? "Show out of business" : "Hide out of business"}
            </button>
            <button
              type="button"
              onClick={fitToResults}
              className="rounded-xl px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              Fit all pins
            </button>
            {(savedStations.length > 0 || savedOnly) && (
              <button
                type="button"
                aria-pressed={savedOnly}
                onClick={() => {
                  setSavedOnly((v) => !v);
                  fitToResults();
                }}
                className={`rounded-xl px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                  savedOnly
                    ? "bg-amber-500 text-zinc-950 hover:bg-amber-400"
                    : "text-zinc-800 hover:bg-zinc-100"
                }`}
              >
                <span aria-hidden="true">★</span> Saved ({savedStations.length})
              </button>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={() => setListOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          <span aria-hidden="true">☰</span>
          List ({displayStations.length.toLocaleString()})
        </button>
      </div>

      {dataSource === "demo" && (
        <div className="absolute left-3 top-[11.5rem] z-10 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900 shadow-sm">
          Sample data: {allStations.length} stations
        </div>
      )}

      {dataSource === "supabase" && !routeMode && (
        <div className="absolute left-3 top-[11.5rem] z-10 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-900 shadow-sm">
          {allStations.length.toLocaleString()} live stations
        </div>
      )}

      {dataSource === "pure-gas" && !routeMode && (
        <div className="absolute left-3 top-[11.5rem] z-10 max-w-xs rounded-xl bg-white/95 px-3 py-1.5 text-xs text-zinc-700 shadow-sm ring-1 ring-zinc-200">
          {allStations.length.toLocaleString()} stations from{" "}
          <a
            href="https://www.pure-gas.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-sky-700 hover:text-sky-800"
          >
            pure-gas.org
          </a>
          {updatedAt &&
            `, updated ${new Date(updatedAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}`}
        </div>
      )}

      {error && (
        <div
          className="absolute left-3 right-14 top-[13.5rem] sm:right-3 z-10 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-sm"
          role="alert"
        >
          {error}
          {!routeMode && (
            <button
              type="button"
              onClick={() => void loadStations()}
              className="ml-2 font-semibold underline"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {routeMode && (
        <div className="absolute inset-x-0 top-[11.5rem] z-10 flex gap-2 whitespace-nowrap pl-3 pr-14 sm:justify-center sm:px-3 pointer-events-none">
          <button
            type="button"
            onClick={clearRoute}
            className="pointer-events-auto rounded-full bg-sky-600 px-3 py-2 text-sm font-medium text-white shadow-lg hover:bg-sky-700"
          >
            Clear route
          </button>
          {routeEndpoints && (
            <>
              <button
                type="button"
                onClick={copyRouteLink}
                className="pointer-events-auto rounded-full bg-white px-3 py-2 text-sm font-medium text-zinc-800 shadow-lg ring-1 ring-zinc-200 hover:bg-zinc-50"
              >
                {shareCopied ? "Link copied!" : "Share route"}
              </button>
              <button
                type="button"
                onClick={saveCurrentRoute}
                className="pointer-events-auto rounded-full bg-white px-3 py-2 text-sm font-medium text-zinc-800 shadow-lg ring-1 ring-zinc-200 hover:bg-zinc-50"
              >
                {routeSaved ? "Route saved!" : "Save route"}
              </button>
            </>
          )}
        </div>
      )}

      <StationListDrawer
        open={listOpen && !selectedStation}
        onClose={() => setListOpen(false)}
        stations={displayStations}
        selectedId={selectedStation?.id ?? null}
        onSelectStation={setSelectedStation}
        title={listTitle}
        onClearFilters={clearFilters}
        hasActiveFilters={hasActiveFilters}
        header={
          fuelPlan &&
          routeEndpoints && (
            <FuelPlanPanel
              plan={fuelPlan}
              rangeMiles={rangeMiles}
              onRangeChange={setRangeMiles}
              onlyStops={onlyStops}
              onOnlyStopsChange={(only) => {
                setOnlyStops(only);
                fitToResults();
              }}
              endpoints={routeEndpoints}
              onSelectStation={setSelectedStation}
            />
          )
        }
      />

      <StationBottomSheet
        station={selectedStation}
        onClose={() => setSelectedStation(null)}
        onVerified={() => {
          if (!routeMode) void loadStations();
        }}
      />
    </div>
  );
}
