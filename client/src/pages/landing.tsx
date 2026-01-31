import { Button } from "@/components/ui/button";
import monetixLogo from "@assets/monetix-logo.png";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center space-y-8 p-8">
        <div className="flex flex-col items-center gap-4">
          <img src={monetixLogo} alt="Monetix" className="h-20 w-20" />
          <h1 className="text-3xl font-bold">Monetix Payment Tracker</h1>
          <p className="text-muted-foreground max-w-md">
            Internal payment management system for tracking client revenues and payments.
          </p>
        </div>
        <Button size="lg" asChild data-testid="button-login">
          <a href="/api/login">Sign In</a>
        </Button>
      </div>
    </div>
  );
}
