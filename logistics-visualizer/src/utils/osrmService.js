// osrmService.js
// Thin wrapper around the public OSRM demo API.
// Kept isolated so it's a single file to swap out if you later
// self-host OSRM or move to a paid routing provider (Mapbox, HERE, etc.)

const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving";

/**
 * Fetches road geometry between two lat/lng points for map rendering.
 * @param {{lat: number, lng: number}} from
 * @param {{lat: number, lng: number}} to
 * @returns {Promise<{geometry: [number, number][]} | null>}
 *          geometry is an array of [lat, lng] pairs for the actual road path.
 */
export async function fetchRoadRoute(from, to) {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const url = `${OSRM_BASE_URL}/${coords}?overview=full&geometries=geojson`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.error("OSRM request failed:", response.status);
      return null;
    }

    const data = await response.json();
    if (data.code !== "Ok" || !data.routes?.length) {
      console.error("OSRM returned no route:", data.code);
      return null;
    }

    const route = data.routes[0];

    // GeoJSON coords are [lng, lat] — flip to [lat, lng] for Leaflet
    const geometry = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);

    return { geometry };
  } catch (err) {
    console.error("OSRM fetch error:", err);
    return null;
  }
}

/**
 * Fetches road geometry for every edge in the graph, in parallel.
 * Falls back to a straight line if a particular OSRM call fails,
 * so the map never breaks. Distances and ETAs come from the server.
 */
export async function enrichEdgesWithRoadData(edges, warehouseMap) {
  const results = await Promise.all(
    edges.map(async (edge) => {
      const source = warehouseMap[edge.source];
      const target = warehouseMap[edge.target];
      const road = await fetchRoadRoute(source, target);

      if (!road) {
        return {
          ...edge,
          geometry: [[source.lat, source.lng], [target.lat, target.lng]],
          isFallback: true,
        };
      }

      return {
        ...edge,
        geometry: road.geometry,
        isFallback: false,
      };
    })
  );

  return results;
}