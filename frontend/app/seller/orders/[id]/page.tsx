import { redirect } from "next/navigation";

export default async function SellerOrderCompatibilityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/seller/orders?orderId=${encodeURIComponent(id)}`);
}
