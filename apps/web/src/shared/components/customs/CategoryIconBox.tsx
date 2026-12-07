import React from "react";
import { getCategoryIcon } from "@/shared/lib/configs/category-icons.config";

interface CategoryIconBoxProps {
  iconName?: string | null;
  color?: string | null;
}

export default function CategoryIconBox({
  iconName,
  color,
}: Readonly<CategoryIconBoxProps>) {
  const icon = getCategoryIcon(iconName ?? undefined);
  const resolvedColor = color || "var(--primary-text)";

  return (
    <span
      className="rounded-lg p-2 relative inline-flex items-center justify-center overflow-hidden shrink-0"
      style={{ color: resolvedColor }}
    >
      <span
        className="absolute inset-0 opacity-[0.15]"
        style={{ backgroundColor: resolvedColor }}
      />
      <span className="relative flex items-center justify-center">
        {React.createElement(icon, { size: 18 })}
      </span>
    </span>
  );
}
