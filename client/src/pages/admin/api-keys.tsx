import { ApiKeysSection } from "@/components/api-keys/api-keys-section";
import { PageHeader } from "@/components/layout/page-header";

export default function AdminApiKeys() {
  return (
    <div className="container mx-auto p-6">
      <PageHeader title="API keys" description="Let tools outside woofx3 use your engine." />
      <ApiKeysSection />
    </div>
  );
}
