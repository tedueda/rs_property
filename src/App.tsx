import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { MainLayout } from '@/components/layout/MainLayout'
import { LoginPage } from '@/app/login/LoginPage'
import { ResetPasswordPage } from '@/app/login/ResetPasswordPage'
import { UpdatePasswordPage } from '@/app/login/UpdatePasswordPage'
import { PropertiesPage } from '@/app/rs/PropertiesPage'
import { PropertyDetailPage } from '@/app/rs/PropertyDetailPage'
import { RoomsPage } from '@/app/rs/RoomsPage'
import { RoomDetailPage } from '@/app/rs/RoomDetailPage'
import { TenantsPage } from '@/app/rs/TenantsPage'
import { TenantDetailPage } from '@/app/rs/TenantDetailPage'
import { ChargesPage } from '@/app/rs/ChargesPage'
import { PaymentsPage } from '@/app/rs/PaymentsPage'
import { ArrearsPage } from '@/app/rs/ArrearsPage'
import { BankAccountsPage } from '@/app/rs/BankAccountsPage'
import { BankTransactionsPage } from '@/app/rs/BankTransactionsPage'
import { ExpensesPage } from '@/app/rs/ExpensesPage'
import { DocumentCategoriesPage } from '@/app/rs/DocumentCategoriesPage'
import { DocumentsPage } from '@/app/rs/DocumentsPage'
import { AiOcrPage } from '@/app/rs/AiOcrPage'
import { ReportsPage } from '@/app/rs/ReportsPage'
import { UsersPage } from '@/app/rs/UsersPage'
import { NotFoundPage } from '@/app/NotFoundPage'
import { useAuthInitializer } from '@/hooks/useAuth'

const LEGACY_REDIRECTS: Record<string, string> = {
  dashboard: '/properties', 'properties-mgmt': '/properties', 'property-ledger': '/properties', 'tenants-mgmt': '/tenants',
  'arrears-mgmt': '/arrears', 'monthly-income-expense': '/reports', 'document-alerts': '/documents',
}

export default function App() {
  useAuthInitializer()

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/update-password" element={<UpdatePasswordPage />} />
        <Route path="/" element={<MainLayout />}>
          <Route index element={<Navigate to="/properties" replace />} />
          <Route path="properties" element={<PropertiesPage />} />
          <Route path="properties/:id" element={<PropertyDetailPage />} />
          <Route path="rooms" element={<RoomsPage />} />
          <Route path="rooms/:id" element={<RoomDetailPage />} />
          <Route path="tenants" element={<TenantsPage />} />
          <Route path="tenants/:id" element={<TenantDetailPage />} />
          <Route path="charges" element={<ChargesPage />} />
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="arrears" element={<ArrearsPage />} />
          <Route path="bank-accounts" element={<BankAccountsPage />} />
          <Route path="bank-transactions" element={<BankTransactionsPage />} />
          <Route path="expenses" element={<ExpensesPage />} />
          <Route path="document-categories" element={<DocumentCategoriesPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="ai-ocr" element={<AiOcrPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings/users" element={<UsersPage />} />
          {Object.entries(LEGACY_REDIRECTS).map(([from, to]) => <Route key={from} path={from} element={<Navigate to={to} replace />} />)}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
