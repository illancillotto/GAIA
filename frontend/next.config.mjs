import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  webpack(config, { webpack }) {
    config.module.rules.push({
      test: /maplibre-gl-(?:worker|shared)\.mjs$/,
      resourceQuery: /maplibre-worker-asset/,
      type: "asset/resource",
      generator: {
        filename: "static/media/[name][ext]",
      },
    });
    config.plugins.push(new webpack.NormalModuleReplacementPlugin(
      /^@\/components\/catasto\/gis\/MapContainer$/,
      path.join(rootDir, "src/components/catasto/gis/TerritorioMapExperience.tsx"),
    ));
    return config;
  },
  async headers() {
    return [
      {
        source: "/",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // Catasto: Dashboard, Distretti, Colture e Indici sono schede di /catasto/statistiche.
      // Non permanenti, cosi la destinazione puo cambiare senza cache dei browser.
      // La home del Catasto e il GIS; la vecchia Dashboard e la scheda Panoramica di Statistiche.
      { source: "/catasto", destination: "/catasto/gis", permanent: false },
      { source: "/catasto/distretti", destination: "/catasto/statistiche?tab=distretti", permanent: false },
      { source: "/catasto/colture", destination: "/catasto/statistiche?tab=colture", permanent: false },
      { source: "/catasto/indici", destination: "/catasto/statistiche?tab=indici", permanent: false },
      {
        source: "/accessi",
        destination: "/nas-control",
        permanent: true,
      },
      {
        source: "/accessi/:path*",
        destination: "/nas-control/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
