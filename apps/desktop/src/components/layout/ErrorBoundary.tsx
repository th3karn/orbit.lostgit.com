import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class OrbitErrorBoundary extends React.Component<
  { children: React.ReactNode; scope?: string },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; scope?: string }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || "Unexpected rendering error." };
  }

  override componentDidCatch(_error: Error): void {
    // Local-only: never uploads crash telemetry.
  }

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <Card className="border-[var(--orbit-error)]/50">
        <CardHeader>
          <div className="flex items-center gap-2 text-[var(--orbit-error)]">
            <AlertTriangle className="h-4 w-4" />
            <CardTitle>
              {this.props.scope
                ? `${this.props.scope} encountered an error`
                : "Something went wrong"}
            </CardTitle>
          </div>
          <CardDescription>{this.state.message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => this.setState({ hasError: false, message: "" })}>
            <RefreshCw className="h-4 w-4" />
            <span>Retry View</span>
          </Button>
        </CardContent>
      </Card>
    );
  }
}
