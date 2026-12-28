"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import type { MapRef } from "react-map-gl/mapbox";
import type { GeoJSONSource, MapLayerMouseEvent } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import Map, { Layer, Marker, NavigationControl, Source } from "react-map-gl/mapbox";
import type { StationWithMeta } from "@/lib/types/station";
import { boundsFromPoints } from "@/lib/utils/geo";
import { STATION_COLORS } from "@/lib/map/colors";

const LeafletMapView = dynamic(
  () => import("./LeafletMapView").then((m) => m.LeafletMapView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-zinc-100 text-sm text-zinc-500">
        Loading map…
      </div>
    ),
  }
);

interface MapViewProps {
  stations: StationWithMeta[];
  selectedId: string | null;
  userLocation?: { lat: number; lng: number } | null;
  routePolyline?: { lat: number; lng: number }[] | null;
  fitToStations?: boolean;
  flyTo?: { lat: number; lng: number } | null;
  initialViewState?: { latitude: number; longitude: number; zoom: number };
  onSelectStation: (station: StationWithMeta) => void;
  onViewportChange?: (view: { lat: number; lng: number; zoom: number }) => void;
}

function stationsToGeoJson(stations: StationWithMeta[]) {
  return {
    type: "FeatureCollection" as const,
    features: stations.map((station) => ({
      type: "Feature" as const,
      properties: {
        id: station.id,
        classification: station.classification,
        is_premium: station.is_premium,
        is_sponsored: station.is_sponsored,
        verification_stale: station.verification_stale ?? false,
        listing_status: station.listing_status ?? "unknown",
      },
      geometry: {
        type: "Point" as const,
        coordinates: [station.lng, station.lat],
      },
    })),
  };
}

export function MapView({
  stations,
  selectedId,
  userLocation,
  routePolyline,
  fitToStations,
  flyTo,
  initialViewState,
  onSelectStation,
  onViewportChange,
}: MapViewProps) {
  const mapRef = useRef<MapRef>(null);
  const suppressMoveEndRef = useRef(false);
  const pendingFitRef = useRef(false);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

  const geojson = useMemo(() => stationsToGeoJson(stations), [stations]);

  const routeGeoJson =
    routePolyline && routePolyline.length > 1
      ? {
          type: "Feature" as const,
          properties: {},
          geometry: {
            type: "LineString" as const,
            coordinates: routePolyline.map((p) => [p.lng, p.lat]),
          },
        }
      : null;

  const fitMapToStations = useCallback(() => {
    const map = mapRef.current?.getMap();
    // A route is framed even when no stations are along it.
    const bounds = boundsFromPoints(
      routePolyline?.length ? routePolyline : stations
    );
    if (!map || !bounds) {
      pendingFitRef.current = true;
      return;
    }

    pendingFitRef.current = false;

    suppressMoveEndRef.current = true;
    map.fitBounds(
      [
        [bounds.minLng, bounds.minLat],
        [bounds.maxLng, bounds.maxLat],
      ],
      { padding: { top: 100, bottom: 80, left: 40, right: 40 }, duration: 800 }
    );
    window.setTimeout(() => {
      suppressMoveEndRef.current = false;
    }, 1200);
  }, [stations, routePolyline]);

  const handleMapLoad = useCallback(() => {
    if (pendingFitRef.current || fitToStations) {
      fitMapToStations();
    }
  }, [fitToStations, fitMapToStations]);

  useEffect(() => {
    if (fitToStations) {
      fitMapToStations();
    }
  }, [fitToStations, fitMapToStations, stations]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !flyTo) return;
    suppressMoveEndRef.current = true;
    map.flyTo({ center: [flyTo.lng, flyTo.lat], zoom: 10, duration: 1200 });
    window.setTimeout(() => {
      suppressMoveEndRef.current = false;
    }, 1500);
  }, [flyTo]);

  const handleMapClick = useCallback(
    (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature) return;

      const map = mapRef.current?.getMap();
      if (!map) return;

      if (feature.properties?.cluster_id) {
        const clusterId = feature.properties.cluster_id as number;
        const source = map.getSource("stations") as GeoJSONSource;
        source.getClusterExpansionZoom(clusterId, (err, zoom) => {
          if (err || zoom == null) return;
          const coordinates = (feature.geometry as GeoJSON.Point).coordinates;
          map.easeTo({
            center: [coordinates[0], coordinates[1]],
            zoom,
            duration: 500,
          });
        });
        return;
      }

      const stationId = feature.properties?.id as string | undefined;
      if (!stationId) return;
      const station = stations.find((s) => s.id === stationId);
      if (station) onSelectStation(station);
    },
    [stations, onSelectStation]
  );

  if (!token) {
    return (
      <LeafletMapView
        stations={stations}
        selectedId={selectedId}
        userLocation={userLocation}
        routePolyline={routePolyline}
        fitToStations={fitToStations}
        flyTo={flyTo}
        initialViewState={initialViewState}
        onSelectStation={onSelectStation}
        onViewportChange={onViewportChange}
      />
    );
  }

  return (
    <Map
      ref={mapRef}
      mapboxAccessToken={token}
      initialViewState={
        initialViewState ?? {
          longitude: -95,
          latitude: 38,
          zoom: 3.5,
        }
      }
      onMoveEnd={(event) => {
        if (suppressMoveEndRef.current) return;
        onViewportChange?.({
          lat: event.viewState.latitude,
          lng: event.viewState.longitude,
          zoom: event.viewState.zoom,
        });
      }}
      interactiveLayerIds={[
        "station-clusters",
        "station-unclustered",
      ]}
      onClick={handleMapClick}
      onLoad={handleMapLoad}
      style={{ width: "100%", height: "100%" }}
      mapStyle="mapbox://styles/mapbox/streets-v12"
      attributionControl={false}
    >
      <NavigationControl position="top-right" />

      {userLocation && (
        <Marker latitude={userLocation.lat} longitude={userLocation.lng}>
          <span
            role="img"
            aria-label="Your location"
            className="block h-4 w-4 rounded-full border-2 border-white bg-blue-500 shadow"
          />
        </Marker>
      )}

      {routeGeoJson && (
        <Source id="route" type="geojson" data={routeGeoJson}>
          <Layer
            id="route-line"
            type="line"
            paint={{
              "line-color": STATION_COLORS.route,
              "line-width": 4,
              "line-opacity": 0.8,
            }}
          />
        </Source>
      )}

      <Source
        id="stations"
        type="geojson"
        data={geojson}
        cluster
        clusterMaxZoom={12}
        clusterRadius={45}
      >
        <Layer
          id="station-clusters"
          type="circle"
          filter={["has", "point_count"]}
          paint={{
            "circle-color": "#0284c7",
            "circle-radius": [
              "step",
              ["get", "point_count"],
              18,
              5,
              22,
              15,
              28,
            ],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
          }}
        />
        <Layer
          id="station-cluster-count"
          type="symbol"
          filter={["has", "point_count"]}
          layout={{
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["DIN Offc Pro Medium", "Arial Unicode MS Bold"],
            "text-size": 12,
          }}
          paint={{ "text-color": "#ffffff" }}
        />
        <Layer
          id="station-unclustered"
          type="circle"
          filter={["!", ["has", "point_count"]]}
          paint={{
            "circle-color": [
              "case",
              ["get", "is_premium"],
              STATION_COLORS.premium,
              ["get", "is_sponsored"],
              STATION_COLORS.premium,
              ["==", ["get", "listing_status"], "closed"],
              STATION_COLORS.closed,
              ["==", ["get", "listing_status"], "no_e0"],
              STATION_COLORS.noE0,
              ["==", ["get", "listing_status"], "needs_review"],
              STATION_COLORS.needsReview,
              ["==", ["get", "verification_stale"], true],
              STATION_COLORS.stale,
              [
                "match",
                ["get", "classification"],
                "car",
                STATION_COLORS.car,
                "boat",
                STATION_COLORS.boat,
                "dual",
                STATION_COLORS.dual,
                STATION_COLORS.car,
              ],
            ],
            "circle-radius": [
              "case",
              ["==", ["get", "id"], selectedId ?? ""],
              12,
              8,
            ],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
          }}
        />
      </Source>
    </Map>
  );
}
