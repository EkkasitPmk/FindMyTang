"use client";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import DashboardAssetList from "@/features/assets/components/DashboardAssetList";
import DashboardAssetHeader from "./DashboardAssetHeader";

export default function DashboardGuestAssetSection() {
  const { currentLanguage } = useTranslation();

  return (
    <section className="space-y-4">
      <DashboardAssetHeader language={currentLanguage} />
      <DashboardAssetList language={currentLanguage} />
    </section>
  );
}
