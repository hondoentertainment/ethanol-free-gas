"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "leaflet.markercluster";
import type { StationWithMeta } from "@/lib/types/station";
import { boundsFromPoints } from "@/lib/utils/geo";
import { STATION_COLORS, getPinColor } from "@/lib/map/colors";

interface LeafletMapViewProps {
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

export function LeafletMapView({
  stations,
  selectedId,
  userLocation,
  routePolyline,
  fitToStations,
  flyTo,
  initialViewState,
  onSelectStation,
  onViewportChange,
}: LeafletMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map());
  const highlightedRef = useRef<string | null>(null);
  const onViewportChangeRef = useRef(onViewportChange);
  const suppressMoveEndRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    onViewportChangeRef.current = onViewportChange;
  }, [onViewportChange]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const view = initialViewState;
    const map = L.map(containerRef.current, {
      center: view ? [view.latitude, view.longitude] : [39.5, -98.35],
      zoom: view?.zoom ?? 4,
      zoomControl: false,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: "topright" }).addTo(map);

    const cluster = L.markerClusterGroup({
      maxClusterRadius: 50,
      showCoverageOnHover: false,
    });
    map.addLayer(cluster);

    map.on("moveend", () => {
      if (suppressMoveEndRef.current) return;
      const center = map.getCenter();
      onViewportChangeRef.current?.({
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
      });
    });

    mapRef.current = map;
    clusterRef.current = cluster;
    setMapReady(true);

    requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      setMapReady(false);
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
    };
    // Map is initialized once; viewport restore is handled by the fit/fly effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional single init
  }, []);

  useEffect(() => {
    const cluster = clusterRef.current;
    if (!cluster) return;

    const markers = new Map<string, L.CircleMarker>();
    for (const station of stations) {
      const color = getPinColor(station);
      const marker = L.circleMarker([station.lat, station.lng], {
        radius: 7,
        color,
        fillColor: color,
        fillOpacity: 0.9,
        weight: 2,
      });
      marker.on("click", () => onSelectStation(station));
      markers.set(station.id, marker);
    }
    // Replacing in bulk is far faster than adding thousands of pins singly.
    cluster.clearLayers();
    cluster.addLayers([...markers.values()]);
    markersRef.current = markers;
    highlightedRef.current = null;
  }, [stations, onSelectStation, mapReady]);

  useEffect(() => {
    const restyle = (id: string | null, radius: number, weight: number) => {
      const marker = id ? markersRef.current.get(id) : undefined;
      marker?.setStyle({ weight });
      marker?.setRadius(radius);
    };
    restyle(highlightedRef.current, 7, 2);
    restyle(selectedId, 9, 3);
    highlightedRef.current = selectedId;
  }, [selectedId, stations, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userLocation) return;
    const marker = L.circleMarker([userLocation.lat, userLocation.lng], {
      radius: 8,
      color: STATION_COLORS.userLocation,
      fillColor: "#3b82f6",
      fillOpacity: 1,
      weight: 2,
    }).addTo(map);
    return () => {
      marker.remove();
    };
  }, [userLocation, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (routeRef.current) {
      map.removeLayer(routeRef.current);
      routeRef.current = null;
    }

    if (routePolyline?.length) {
      routeRef.current = L.polyline(
        routePolyline.map((p) => [p.lat, p.lng] as [number, number]),
        { color: STATION_COLORS.route, weight: 4, opacity: 0.85 }
      ).addTo(map);
    }
  }, [routePolyline, mapReady]);

  // Moves made by the app are not remembered as the user's own viewport.
  const moveMap = useCallback((move: (map: L.Map) => void) => {
    const map = mapRef.current;
    if (!map) return;
    suppressMoveEndRef.current = true;
    move(map);
    window.setTimeout(() => {
      suppressMoveEndRef.current = false;
    }, 1200);
  }, []);

  useEffect(() => {
    if (!mapReady || !flyTo) return;
    moveMap((map) => map.flyTo([flyTo.lat, flyTo.lng], 10, { duration: 0.8 }));
  }, [flyTo, mapReady, moveMap]);

  useEffect(() => {
    if (!mapReady || !fitToStations) return;
    const bounds = boundsFromPoints(
      routePolyline?.length ? routePolyline : stations
    );
    if (!bounds) return;
    moveMap((map) =>
      map.fitBounds(
        [
          [bounds.minLat, bounds.minLng],
          [bounds.maxLat, bounds.maxLng],
        ],
        { padding: [40, 40], maxZoom: 12 }
      )
    );
  }, [fitToStations, stations, routePolyline, mapReady, moveMap]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
