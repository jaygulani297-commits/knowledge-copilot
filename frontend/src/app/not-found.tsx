import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/states";

export default function NotFound() {
  return (
    <main className="pt-24">
      <Empty title="This page does not exist">
        <p className="mb-4">The link may be old, or the item may have been removed.</p>
        <ButtonLink href="/chat">Go to chat</ButtonLink>
      </Empty>
    </main>
  );
}
