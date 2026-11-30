import type { ReactNode } from "react";
import "./globals.css";

import { trialChannel } from "./channel";

export const metadata = { title: `Prove invio ${trialChannel().label} | GAIA` };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="it"><body>{children}</body></html>;
}
