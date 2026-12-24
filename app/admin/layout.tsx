import AdminNav from "@/components/AdminNav";
import AutoRefresh from "@/components/AutoRefresh";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <AdminNav />
      <AutoRefresh />
      {children}
    </div>
  );
}
