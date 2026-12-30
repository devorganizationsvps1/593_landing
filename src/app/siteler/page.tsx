import type { Metadata } from "next";
import SitesPage from "@/components/SitesPage";

export const metadata: Metadata = {
  title: "Yaptığımız Siteler | 593 E-Marketing",
  description:
    "593 E-Marketing'in yayındaki web siteleri: e-ticaret mağazaları, klinik siteleri, davet salonları ve kurumsal siteler.",
};

export default function SitelerPage() {
  return <SitesPage />;
}
