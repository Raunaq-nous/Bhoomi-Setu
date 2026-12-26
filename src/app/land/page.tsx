import type { Metadata } from "next";
import "../land.css";
import { LandHome } from "@/components/land/land-home";

export const metadata: Metadata = {
  title: "My land",
  description: "Open a private land file on your own device, see each plot with its papers, and measure it on satellite pictures.",
};

export default function LandPage() {
  return <LandHome />;
}
