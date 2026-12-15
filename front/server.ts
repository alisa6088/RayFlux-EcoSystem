import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  // In-memory cache of city bounding boxes keyed by rounded lat/lng
  const cityBoxCache = new Map<
    string,
    { cityName: string; viewbox: string; expiresAt: number }
  >();

  const STREET_PREFIX_REGEX =
    /^(?:خیابان|خ|بلوار|کوچه|بزرگراه|اتوبان|میدان|چهارراه|شهرک|محله|جاده|پاساژ|street|st\.?|avenue|ave\.?|boulevard|blvd\.?|road|rd\.?)\s+/i;

  async function resolveCityContext(
    lat: number,
    lng: number,
    lang: "fa" | "en"
  ): Promise<{ cityName: string; viewbox: string }> {
    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)},${lang}`;
    const cached = cityBoxCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { cityName: cached.cityName, viewbox: cached.viewbox };
    }

    // Fallback city-sized box (~25km radius) if reverse geocoding fails
    const delta = 0.22;
    let cityName = "";
    let viewbox = `${(lng - delta).toFixed(6)},${(lat + delta).toFixed(6)},${(lng + delta).toFixed(6)},${(lat - delta).toFixed(6)}`;

    try {
      const revParams = new URLSearchParams({
        format: "jsonv2",
        lat: lat.toFixed(6),
        lon: lng.toFixed(6),
        zoom: "10",
      });
      const revRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?${revParams.toString()}`,
        {
          headers: {
            "User-Agent": "SolarRoof-MVP/1.0",
            "Accept-Language": lang === "fa" ? "fa,en" : "en,fa",
          },
          signal: AbortSignal.timeout(6000),
        }
      );

      if (revRes.ok) {
        const revData = await revRes.json();
        const addr = revData?.address || {};
        cityName =
          addr.city ||
          addr.town ||
          addr.municipality ||
          addr.county ||
          revData?.name ||
          "";

        if (Array.isArray(revData?.boundingbox) && revData.boundingbox.length === 4) {
          const [south, north, west, east] = revData.boundingbox.map(Number);
          if ([south, north, west, east].every((n) => Number.isFinite(n))) {
            // Slight padding (~0.02 deg) so edge streets of the city are included
            const pad = 0.02;
            viewbox = `${(west - pad).toFixed(6)},${(north + pad).toFixed(6)},${(east + pad).toFixed(6)},${(south - pad).toFixed(6)}`;
          }
        }
      }
    } catch {
      // Keep fallback box around current map center
    }

    if (cityBoxCache.size > 200) {
      cityBoxCache.clear();
    }
    cityBoxCache.set(cacheKey, {
      cityName,
      viewbox,
      expiresAt: Date.now() + 30 * 60 * 1000,
    });

    return { cityName, viewbox };
  }

  async function queryNominatim(
    query: string,
    lang: "fa" | "en",
    viewbox?: string,
    bounded?: boolean
  ) {
    const params = new URLSearchParams({
      q: query,
      format: "jsonv2",
      limit: "6",
      addressdetails: "1",
    });
    if (viewbox) {
      params.set("viewbox", viewbox);
      if (bounded) {
        params.set("bounded", "1");
      }
    }

    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: {
          "User-Agent": "SolarRoof-MVP/1.0",
          "Accept-Language": lang === "fa" ? "fa,en" : "en,fa",
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      throw new Error("Location search service unavailable.");
    }

    const items = await response.json();
    if (!Array.isArray(items)) return [];

    return items
      .map((item: Record<string, unknown>) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const displayName = typeof item.display_name === "string" ? item.display_name : "";
        const name =
          typeof item.name === "string" && item.name ? item.name : displayName.split(",")[0];
        return { name, displayName, lat, lng };
      })
      .filter(
        (r) =>
          r.displayName &&
          Number.isFinite(r.lat) &&
          Number.isFinite(r.lng) &&
          r.lat >= -90 &&
          r.lat <= 90 &&
          r.lng >= -180 &&
          r.lng <= 180
      );
  }

  // Place & address search proxy (Nominatim, city-bounded when zoomed into a city)
  app.get("/api/geocode", async (req, res) => {
    try {
      const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const lang = req.query.lang === "fa" ? "fa" : "en";
      const globalSearch = req.query.global === "1";

      if (rawQuery.length < 2 || rawQuery.length > 120) {
        return res.status(400).json({ error: "Search query must be between 2 and 120 characters." });
      }

      const lat = req.query.lat !== undefined ? Number(req.query.lat) : NaN;
      const lng = req.query.lng !== undefined ? Number(req.query.lng) : NaN;
      const zoom = req.query.zoom !== undefined ? Number(req.query.zoom) : 0;

      const hasValidCenter =
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180;

      // When user is zoomed into a city (zoom >= 11) and hasn't asked for global search,
      // strictly restrict results to the current city's bounding box.
      if (!globalSearch && hasValidCenter && zoom >= 11) {
        const { cityName, viewbox } = await resolveCityContext(lat, lng, lang);

        let results = await queryNominatim(rawQuery, lang, viewbox, true);

        // If exact query has a street prefix (e.g. "خیابان وصال شیرازی") that OSM tags without the prefix ("وصال شیرازی"),
        // retry strictly inside the same city with the prefix stripped.
        if (results.length === 0) {
          const stripped = rawQuery.replace(STREET_PREFIX_REGEX, "").trim();
          if (stripped.length >= 2 && stripped !== rawQuery) {
            results = await queryNominatim(stripped, lang, viewbox, true);
          }
        }

        // Deduplicate identical displayNames
        const seen = new Set<string>();
        const uniqueResults = results.filter((r) => {
          const key = `${r.displayName}|${r.lat.toFixed(4)}|${r.lng.toFixed(4)}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });

        return res.json({
          results: uniqueResults,
          cityScope: cityName || null,
        });
      }

      const results = await queryNominatim(rawQuery, lang);
      return res.json({ results, cityScope: null });
    } catch (error) {
      console.error("Geocode API Error:", error);
      return res.status(500).json({ error: "Failed to search locations." });
    }
  });

  // Real Open-Meteo climate & solar endpoint (annual archive + live current conditions)
  app.get("/api/climate", async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return res.status(400).json({ error: "Invalid latitude or longitude coordinates." });
      }

      const forecastParams = new URLSearchParams({
        latitude: lat.toFixed(6),
        longitude: lng.toFixed(6),
        current: "relative_humidity_2m,temperature_2m",
        timezone: "auto",
      });

      const forecastRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?${forecastParams.toString()}`,
        { signal: AbortSignal.timeout(10000) }
      );

      if (!forecastRes.ok) {
        return res.status(502).json({ error: "Failed to retrieve live weather data from Open-Meteo." });
      }

      const forecastData = await forecastRes.json();

      // Anchor 365-day historical archive window to Open-Meteo's server date minus 7 days
      // to account for archive processing lag and guarantee a full 12-month seasonal cycle.
      const currentDateStr =
        typeof forecastData?.current?.time === "string"
          ? forecastData.current.time.slice(0, 10)
          : new Date().toISOString().slice(0, 10);
      const refDate = new Date(`${currentDateStr}T00:00:00Z`);
      const endDate = new Date(refDate);
      endDate.setUTCDate(endDate.getUTCDate() - 7);
      const startDate = new Date(endDate);
      startDate.setUTCFullYear(startDate.getUTCFullYear() - 1);
      startDate.setUTCDate(startDate.getUTCDate() + 1);

      const startStr = startDate.toISOString().slice(0, 10);
      const endStr = endDate.toISOString().slice(0, 10);

      const archiveParams = new URLSearchParams({
        latitude: lat.toFixed(6),
        longitude: lng.toFixed(6),
        start_date: startStr,
        end_date: endStr,
        daily: "temperature_2m_max,shortwave_radiation_sum,sunshine_duration",
        timezone: "auto",
      });

      const nominatimParams = new URLSearchParams({
        format: "json",
        lat: lat.toFixed(6),
        lon: lng.toFixed(6),
      });

      const [archiveRes, geoResult] = await Promise.all([
        fetch(`https://archive-api.open-meteo.com/v1/archive?${archiveParams.toString()}`, {
          signal: AbortSignal.timeout(12000),
        }),
        fetch(`https://nominatim.openstreetmap.org/reverse?${nominatimParams.toString()}`, {
          headers: { "User-Agent": "SolarRoof-MVP/1.0" },
          signal: AbortSignal.timeout(6000),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      if (!archiveRes.ok) {
        return res.status(502).json({ error: "Failed to retrieve annual climate archive from Open-Meteo." });
      }

      const archiveData = await archiveRes.json();
      const daily = archiveData?.daily;

      if (
        !daily ||
        !Array.isArray(daily.time) ||
        !Array.isArray(daily.temperature_2m_max) ||
        !Array.isArray(daily.shortwave_radiation_sum) ||
        !Array.isArray(daily.sunshine_duration)
      ) {
        return res.status(502).json({ error: "Incomplete climate archive data returned by Open-Meteo." });
      }

      const validNumbers = (arr: unknown[]): number[] =>
        arr.filter((v): v is number => typeof v === "number" && Number.isFinite(v));

      const mean = (arr: number[]): number =>
        arr.length > 0 ? arr.reduce((sum, v) => sum + v, 0) / arr.length : 0;

      const temps = validNumbers(daily.temperature_2m_max);
      const sunshineSecs = validNumbers(daily.sunshine_duration);
      const radiationsMj = validNumbers(daily.shortwave_radiation_sum);

      const avgMaxTemp = mean(temps);
      const avgSunshineHrs = mean(sunshineSecs) / 3600;
      // Convert MJ/m²/day to kWh/m²/day (1 MJ = 0.277778 kWh)
      const avgRadiation = mean(radiationsMj) * 0.277778;

      // Aggregate true monthly averages from the 365-day Open-Meteo archive
      const monthlyBuckets = Array.from({ length: 12 }, () => ({
        radSum: 0,
        radCount: 0,
        tempSum: 0,
        tempCount: 0,
      }));

      for (let i = 0; i < daily.time.length; i++) {
        const dateStr = daily.time[i];
        if (typeof dateStr !== "string" || dateStr.length < 7) continue;
        const monthIdx = Number(dateStr.slice(5, 7)) - 1;
        if (monthIdx < 0 || monthIdx > 11) continue;

        const radVal = daily.shortwave_radiation_sum[i];
        if (typeof radVal === "number" && Number.isFinite(radVal)) {
          monthlyBuckets[monthIdx].radSum += radVal * 0.277778;
          monthlyBuckets[monthIdx].radCount += 1;
        }

        const tempVal = daily.temperature_2m_max[i];
        if (typeof tempVal === "number" && Number.isFinite(tempVal)) {
          monthlyBuckets[monthIdx].tempSum += tempVal;
          monthlyBuckets[monthIdx].tempCount += 1;
        }
      }

      const monthlyRadiation = MONTH_LABELS.map((month, idx) => {
        const bucket = monthlyBuckets[idx];
        return {
          month,
          avgRadiation: bucket.radCount > 0 ? bucket.radSum / bucket.radCount : avgRadiation,
          avgMaxTemp: bucket.tempCount > 0 ? bucket.tempSum / bucket.tempCount : avgMaxTemp,
          daysInMonth: DAYS_IN_MONTH[idx],
        };
      });

      let cityName = `Lat ${lat.toFixed(4)}, Lng ${lng.toFixed(4)}`;
      if (geoResult?.address) {
        cityName =
          geoResult.address.city ||
          geoResult.address.town ||
          geoResult.address.village ||
          geoResult.address.municipality ||
          geoResult.address.county ||
          geoResult.address.state ||
          cityName;
      }

      const currentHumidity =
        typeof forecastData?.current?.relative_humidity_2m === "number"
          ? forecastData.current.relative_humidity_2m
          : 0;
      const currentTemp =
        typeof forecastData?.current?.temperature_2m === "number"
          ? forecastData.current.temperature_2m
          : null;

      return res.json({
        cityName,
        lat,
        lng,
        avgMaxTemp,
        currentTemp,
        currentHumidity,
        avgSunshineHrs,
        avgRadiation,
        monthlyRadiation,
        period: {
          startDate: startStr,
          endDate: endStr,
        },
      });
    } catch (error) {
      console.error("Climate API Error:", error);
      return res.status(500).json({ error: "Failed to fetch climate data." });
    }
  });

  // API endpoints
  app.post("/api/solar-report", async (req, res) => {
    try {
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      const area = req.body?.area !== undefined && req.body?.area !== null ? Number(req.body.area) : null;
      const city = typeof req.body?.city === "string" ? req.body.city.slice(0, 120) : "";

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ error: "Invalid latitude or longitude coordinates." });
      }
      
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "Solar report service is not configured." });
      }

      const ai = new GoogleGenAI({ apiKey });

      const locationText = city ? `${city} (Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)})` : `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`;
      const areaText = area && Number.isFinite(area) && area > 0
        ? `The roof area is approximately ${area.toFixed(2)} square meters.`
        : "The roof area is not precisely defined yet.";

      const prompt = `You are a Solar Energy Expert AI acting as a consultant for a homeowner looking to install PV panels.
The user is considering a solar installation at this location: ${locationText}.
${areaText}

Please provide a brief, encouraging, and informative report (in Markdown format) covering:
1. General solar potential for this region (weather, sun exposure).
2. If area is provided, a very rough estimate of potential kW capacity (assume 1 kW per 6 sq meters of roof space).
3. Any immediate advice for the next steps.

Be friendly, concise, and helpful. Do not output anything other than the report.`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });

      res.json({ text: response.text });
    } catch (error) {
      console.error("AI Error:", error);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
