import { notFound } from "next/navigation";
import { Studio } from "../../../design/studio";
import { directions, type Direction } from "../../../design/directions";

export const dynamicParams = false;
export function generateStaticParams() {
  return directions.map((direction) => ({ direction }));
}

export default async function StudioPage({ params }: { params: Promise<{ direction: string }> }) {
  const { direction } = await params;
  if (!directions.includes(direction as Direction)) notFound();
  return <Studio direction={direction as Direction} />;
}
