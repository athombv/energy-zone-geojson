import { readFile } from 'fs/promises';

import * as turf from '@turf/turf';

type Response = {
  statusCode: number;
  error?: string;
  body?: ResponseBodyJSON;
};

type ResponseBodyJSON = {
  zone?: { zoneName: string; countryKey: string; countryName: string };
};

type Handler<
  TEvent = { latitude: unknown; longitude: unknown },
  TResult = {
    statusCode: number;
    error?: string;
    body?: ResponseBodyJSON;
  }
> = (event: TEvent) => void | Promise<TResult>;

const geoJSONPromise = Promise.resolve()
  .then(async () => {
    return JSON.parse(await readFile(new URL('./world.geojson', import.meta.url), 'utf-8'));
  })
  .catch((err) => {
    console.error('Error reading GeoJSON file:', err);
    throw err;
  });

export const handler: Handler = async (event) => {
  // Validate required fields
  if (typeof event.latitude !== 'number' || typeof event.longitude !== 'number') {
    const response: Response = {
      statusCode: 400,
      error: 'Missing latitude or longitude (should be number).'
    };
    return response;
  }

  let awaitedGeoJSON;
  try {
    awaitedGeoJSON = await geoJSONPromise;
  } catch (err) {
    console.error('Error reading GeoJSON file:', err);
    const response: Response = {
      statusCode: 500,
      error: `Error reading GeoJSON file: ${err}`
    };
    return response;
  }

  // Construct result object
  const result: ResponseBodyJSON = {};

  // Note: longitudes are first, latitudes are second
  const point = turf.point([Number(event.longitude), Number(event.latitude)]);

  for (let i = 0; i < awaitedGeoJSON.features.length; i++) {
    const searchWithin = turf.multiPolygon(awaitedGeoJSON.features[i].geometry.coordinates);
    if (turf.booleanPointInPolygon(point, searchWithin)) {
      result.zone = {
        zoneName: awaitedGeoJSON.features[i].properties.zoneName,
        countryKey: awaitedGeoJSON.features[i].properties.countryKey,
        countryName: awaitedGeoJSON.features[i].properties.countryName
      };
      continue;
    }
  }

  // Return 404 if zone is not found
  if (!result.zone) {
    const response: Response = {
      statusCode: 404,
      error: 'No matching zone found'
    };
    return response;
  }

  // Ensure zone properties are valid
  if (
    typeof result.zone.zoneName !== 'string' ||
    typeof result.zone.countryKey !== 'string' ||
    typeof result.zone.countryName !== 'string'
  ) {
    const response: Response = {
      statusCode: 500,
      error: 'Invalid zone properties:' + JSON.stringify(result.zone)
    };
    return response;
  }

  const response: Response = {
    statusCode: 200,
    body: result
  };
  return response;
};
