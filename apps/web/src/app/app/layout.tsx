import { redirect } from "next/navigation";
import { AppNav } from "@/components/app-nav";
import { getPrimaryMembership } from "@/lib/org";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let orgName: string | null = null;
  try {
    const { membership } = await getPrimaryMembership();
    orgName = membership?.organizations?.name ?? null;
  } catch {
    redirect("/login");
  }

  return (
    <div className="min-h-screen">
      <AppNav orgName={orgName} />
      <div className="mx-auto max-w-6xl px-6 py-8">{children}</div>
    </div>
  );
}
