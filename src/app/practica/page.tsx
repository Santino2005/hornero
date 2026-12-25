import type { Metadata } from "next";
import { Practice } from "@/components/Practice";

export const metadata: Metadata = { title: "Práctica de hoy | Hornero" };

export default async function Page({ searchParams }: PageProps<"/practica">) {
  const { repaso, otra } = await searchParams;
  return <Practice review={typeof repaso === "string" ? repaso : undefined} another={otra === "1"} />;
}
