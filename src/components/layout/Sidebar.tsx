import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/app'
import {
  Building2, DoorOpen, Users, Banknote, CreditCard, AlertTriangle, Settings, Menu, X,
  FolderOpen, Receipt, Landmark, ArrowLeftRight, FileText, TrendingUp, ScanLine
} from 'lucide-react'
import { Button } from '@/components/ui/button'

interface NavSection {
  title?: string
  items: { path: string; label: string; icon: React.ComponentType<{ className?: string }> }[]
}

const navSections: NavSection[] = [
  {
    items: [
      { path: '/ai-ocr', label: 'AI画像取込（OCR）', icon: ScanLine },
    ],
  },
  {
    title: 'マスタ管理',
    items: [
      { path: '/properties', label: '物件管理', icon: Building2 },
      { path: '/rooms', label: '部屋管理', icon: DoorOpen },
      { path: '/tenants', label: '入居者管理', icon: Users },
    ],
  },
  {
    title: '家賃管理',
    items: [
      { path: '/charges', label: '家賃請求管理', icon: Banknote },
      { path: '/payments', label: '入金管理', icon: CreditCard },
      { path: '/arrears', label: '未収・滞納管理', icon: AlertTriangle },
    ],
  },
  {
    title: '銀行・資金管理',
    items: [
      { path: '/bank-accounts', label: '銀行口座管理', icon: Landmark },
      { path: '/bank-transactions', label: '取引管理', icon: ArrowLeftRight },
      { path: '/expenses', label: '費用管理', icon: Receipt },
    ],
  },
  {
    title: '書類管理',
    items: [
      { path: '/document-categories', label: '書類カテゴリ', icon: FolderOpen },
      { path: '/documents', label: '書類管理', icon: FileText },
    ],
  },
  {
    items: [
      { path: '/reports', label: 'レポート', icon: TrendingUp },
      { path: '/settings/users', label: 'ユーザー設定', icon: Settings },
    ],
  },
]

export function Sidebar() {
  const location = useLocation()
  const { sidebarCollapsed, toggleSidebar, mobileMenuOpen, setMobileMenuOpen } = useAppStore()

  return (
    <>
      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className={cn(
        "fixed left-0 top-0 z-50 h-screen border-r bg-white transition-all duration-300",
        // Desktop
        "hidden lg:block",
        sidebarCollapsed ? "lg:w-16" : "lg:w-60"
      )}>
        <div className="flex h-14 items-center justify-between border-b px-3">
          {!sidebarCollapsed && (
            <Link to="/properties" className="flex items-center gap-2">
              <Building2 className="h-6 w-6 text-blue-600" />
              <span className="font-bold text-sm">RS Property 管理</span>
            </Link>
          )}
          <Button variant="ghost" size="icon" onClick={toggleSidebar} className="h-8 w-8">
            <Menu className="h-4 w-4" />
          </Button>
        </div>
        <nav className="flex flex-col gap-1 p-2 overflow-y-auto h-[calc(100vh-3.5rem)]">
          {navSections.map((section, si) => (
            <div key={si}>
              {section.title && !sidebarCollapsed && (
                <p className="px-3 pt-3 pb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{section.title}</p>
              )}
              {section.title && sidebarCollapsed && <div className="border-t my-1" />}
              {section.items.map((item) => {
                const isActive = location.pathname.startsWith(item.path)
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-blue-50 text-blue-700"
                        : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
                      sidebarCollapsed && "justify-center px-2"
                    )}
                    title={sidebarCollapsed ? item.label : undefined}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span>{item.label}</span>}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* Mobile sidebar */}
      <aside className={cn(
        "fixed left-0 top-0 z-50 h-screen w-64 border-r bg-white transition-transform duration-300 lg:hidden",
        mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex h-14 items-center justify-between border-b px-3">
          <Link to="/properties" className="flex items-center gap-2" onClick={() => setMobileMenuOpen(false)}>
            <Building2 className="h-6 w-6 text-blue-600" />
            <span className="font-bold text-sm">RS Property 管理</span>
          </Link>
          <Button variant="ghost" size="icon" onClick={() => setMobileMenuOpen(false)} className="h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <nav className="flex flex-col gap-1 p-2 overflow-y-auto h-[calc(100vh-3.5rem)]">
          {navSections.map((section, si) => (
            <div key={si}>
              {section.title && (
                <p className="px-3 pt-3 pb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{section.title}</p>
              )}
              {section.items.map((item) => {
                const isActive = location.pathname.startsWith(item.path)
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-blue-50 text-blue-700"
                        : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}
