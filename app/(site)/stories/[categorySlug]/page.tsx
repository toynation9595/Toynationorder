import { notFound, redirect } from "next/navigation";
import StoryViewer from "@/components/StoryViewer";
import { getActiveCategories, storyProducts } from "@/lib/catalog";

// Stock and price change with every order/import: always render fresh.
export const dynamic = "force-dynamic";

export const metadata = { title: "Stories – Toy Nation" };

export default async function StoryPage({ params }: PageProps<"/stories/[categorySlug]">) {
  const slug = decodeURIComponent((await params).categorySlug);
  const cat = (await getActiveCategories()).find((c) => c.slug === slug);
  if (!cat) notFound();
  const products = await storyProducts(cat.id);
  const gridHref = `/products?category=${encodeURIComponent(cat.slug)}`;
  if (products.length === 0) redirect(gridHref);
  return <StoryViewer categoryName={cat.name} gridHref={gridHref} products={products} />;
}
