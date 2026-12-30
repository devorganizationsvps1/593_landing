import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SiteDetailPage from "@/components/SiteDetailPage";
import { builtSites, getSiteBySlug } from "@/data/builtSites";

type Props = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return builtSites.map((site) => ({ slug: site.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const site = getSiteBySlug(slug);
  if (!site) return {};

  return {
    title: `${site.brand} web sitesi | 593 E-Marketing`,
    description: site.lead,
  };
}

export default async function SiteSlugPage({ params }: Props) {
  const { slug } = await params;
  const site = getSiteBySlug(slug);
  if (!site) notFound();

  return <SiteDetailPage site={site} />;
}
