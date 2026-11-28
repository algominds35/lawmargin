import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPrimaryMembership } from "@/lib/org";
import { OnboardingForm } from "./onboarding-form";

export default async function AppHomePage() {
  let membership;
  try {
    ({ membership } = await getPrimaryMembership());
  } catch {
    redirect("/login");
  }

  if (!membership) {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardHeader>
            <CardTitle>Create your firm</CardTitle>
            <CardDescription>
              Phase 1 vertical slice: one organization, one Clio connection, one
              collected-fees policy.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OnboardingForm />
          </CardContent>
        </Card>
      </div>
    );
  }

  const org = membership.organizations;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-slate-900">
          {org?.name}
        </h1>
        <p className="mt-2 text-slate-600">
          Connect Clio → sync → configure policy → calculate → review.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>1. Connect Clio</CardTitle>
            <CardDescription>Read-only OAuth (US region).</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/app/settings/clio">
              <Button>Clio settings</Button>
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>2. Sync</CardTitle>
            <CardDescription>
              Users → matters → bills → line items → allocations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/app/sync">
              <Button variant="secondary">Run sync</Button>
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>3. Policy</CardTitle>
            <CardDescription>
              % of collected legal fees with flag_unless_resolved.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/app/policy">
              <Button variant="secondary">Configure policy</Button>
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>4. Review report</CardTitle>
            <CardDescription>
              Per-attorney credits and partial-payment flags.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/app/reports">
              <Button variant="secondary">Open reports</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
