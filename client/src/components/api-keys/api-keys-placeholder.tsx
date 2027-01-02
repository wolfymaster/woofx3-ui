import { Key } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** The Advanced section for viewers without the `admin.apiKeys` flag: a card whose button does nothing yet. */
export function ApiKeysPlaceholder() {
  return (
    <details className="mt-6" data-testid="section-advanced">
      <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Advanced</summary>
      <Card className="mt-3">
        <CardHeader>
          <CardTitle className="text-lg">API keys</CardTitle>
          <CardDescription>Keys for tools outside woofx3.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">You haven't created any API keys yet.</p>
            </div>
            <Button variant="outline" data-testid="button-create-api-key">
              <Key className="h-4 w-4 mr-2" />
              Create API Key
            </Button>
          </div>
        </CardContent>
      </Card>
    </details>
  );
}
