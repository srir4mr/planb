import { RequireAccount } from "@/components/garage/require-account";
import { DashboardScreen } from "@/components/garage/screens/dashboard";

export default function GarageHomePage() {
  return (
    <RequireAccount>
      <DashboardScreen />
    </RequireAccount>
  );
}
