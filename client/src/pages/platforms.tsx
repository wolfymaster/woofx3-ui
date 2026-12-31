import { Plug } from "lucide-react";
import { NewStorePage } from "@/components/marketplace/new-store-page";

export default function Platforms() {
  return (
    <NewStorePage
      title="Platforms"
      icon={Plug}
      emptyTitle="Your platforms will show up here"
      emptyDescription="The accounts you already connected keep working as usual."
    />
  );
}
