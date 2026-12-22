import type { Metadata } from "next";
import { FileScreen } from "@/features/files/components/file-screen";

export const metadata: Metadata = { title: "Source file" };

export default async function FilePage({ params, searchParams }: PageProps<"/files/[id]">) {
  const { id } = await params;
  const { page, row } = await searchParams;
  return <FileScreen fileId={id} page={Math.max(Number(page) || 1, 1)} row={Number(row) || null} />;
}
